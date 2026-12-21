-- =============================================================================
-- Lusoseg · patch 2026-12-21 · comissionistas sem acesso à app.
-- profiles.app_access = false: tem carteira e comissões, mas não tem conta.
-- policies.promoter_id: quem recebe a comissão da apólice, se não for o promotor do cliente.
-- Pode correr mais de uma vez. Requer 2026-12-21_regras_comissoes_ferias.sql e
-- 2026-12-21_administrador_sistema.sql.
-- =============================================================================
alter table public.profiles add column if not exists app_access boolean not null default true
  constraint profiles_no_access_is_promoter check (app_access or role = 'promoter');
-- Quem tem acesso à app continua obrigado a ter conta (e o perfil sai com ela).
alter table public.profiles alter column id set default gen_random_uuid();
alter table public.profiles add column if not exists account_id uuid
  generated always as (case when app_access then id end) stored
  constraint profiles_account_fkey references auth.users (id) on delete cascade;
alter table public.profiles drop constraint if exists profiles_id_fkey;

-- Quem recebe a comissão desta apólice, quando não é o promotor do cliente (clientes partilhados).
-- Não dá acesso à apólice: o acesso continua a ser o do cliente.
alter table public.policies add column if not exists promoter_id uuid references public.profiles (id) on delete set null;

create or replace function public.enforce_tenant_and_owner()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or coalesce(current_setting('lusoseg.system', true), '') = 'on' then
    return new;  -- service role / seeds / criação de uma mediadora (indicam a mediadora certa)
  end if;
  new.tenant_id := public.current_tenant_id();
  if tg_table_name in ('clients', 'leads') and not public.is_admin() then
    new.promoter_id := auth.uid();
  end if;
  -- Só a Direção decide quem recebe a comissão de uma apólice.
  if tg_table_name = 'policies' and not public.is_admin() then
    if tg_op = 'INSERT' then new.promoter_id := null; else new.promoter_id := old.promoter_id; end if;
  end if;
  if tg_table_name = 'insurer_uploads' then
    if tg_op = 'INSERT' then new.validated_by := public.current_profile_id(); end if;
  end if;
  return new;
end $$;

create or replace function public.guard_profiles()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_limit  int;
  v_active int;
begin
  -- Funções de sistema (ativação / aceitar convite) já validaram as permissões.
  if coalesce(current_setting('lusoseg.system', true), '') = 'on' then
    null;
  -- Um promotor só pode mudar nome/telefone do próprio perfil.
  elsif auth.uid() is not null and not public.is_admin() then
    if tg_op = 'INSERT' then
      raise exception 'Apenas a Direção pode criar perfis.';
    end if;
    if new.role is distinct from old.role
       or new.tenant_id is distinct from old.tenant_id
       or new.active is distinct from old.active
       or new.commission_rate is distinct from old.commission_rate then
      raise exception 'Sem permissão para alterar papel, mediadora, estado ou comissão.';
    end if;
  end if;

  -- Perfis sem acesso à app nunca se ligam a uma conta, nem um perfil com conta a perde.
  if tg_op = 'UPDATE' and (new.id is distinct from old.id or new.app_access is distinct from old.app_access) then
    raise exception 'O acesso à app de um membro não pode ser alterado.';
  end if;
  if tg_op = 'INSERT' and not new.app_access and exists (select 1 from auth.users where id = new.id) then
    raise exception 'Um membro sem acesso à app não pode usar uma conta existente.';
  end if;

  -- Admin nunca pode mover perfis para outra mediadora.
  if coalesce(current_setting('lusoseg.system', true), '') <> 'on' and auth.uid() is not null and public.is_admin() then
    new.tenant_id := public.current_tenant_id();
  end if;

  if new.role = 'promoter' and new.active
     and (tg_op = 'INSERT' or not old.active or old.role <> 'promoter') then
    select max_promoters into v_limit from public.tenants where id = new.tenant_id;
    select count(*) into v_active from public.profiles
      where tenant_id = new.tenant_id and role = 'promoter' and active and id <> new.id;
    if v_active >= v_limit then
      raise exception 'Limite de % promotores ativos atingido para esta mediadora.', v_limit;
    end if;
  end if;
  return new;
end $$;
