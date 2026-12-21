-- Lusoseg · Administrador do sistema abre qualquer mediadora com a visão da Direção.
-- Correr uma vez no SQL Editor (pode repetir-se). Não altera clientes, apólices nem equipas.
-- Gerado a partir de supabase/schema.sql.
begin;

alter table public.platform_admins add column if not exists active_tenant_id uuid references public.tenants (id) on delete set null;

create or replace function public.current_tenant_id()
returns uuid language sql stable security definer set search_path = public as $$
  select tenant_id from public.profiles where id = auth.uid() and active
  union all
  select a.active_tenant_id from public.platform_admins a
   where a.user_id = auth.uid() and a.active_tenant_id is not null
     and not exists (select 1 from public.profiles where id = auth.uid())
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles where id = auth.uid() and role = 'admin' and active
  ) or exists (
    select 1 from public.platform_admins a
     where a.user_id = auth.uid() and a.active_tenant_id is not null
       and not exists (select 1 from public.profiles where id = auth.uid())
  )
$$;

create or replace function public.current_profile_id()
returns uuid language sql stable security definer set search_path = public as $$
  select id from public.profiles where id = auth.uid()
$$;
revoke all on function public.current_profile_id() from public;
grant execute on function public.current_profile_id() to authenticated;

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
  if tg_table_name = 'insurer_uploads' then
    if tg_op = 'INSERT' then new.validated_by := public.current_profile_id(); end if;
  end if;
  return new;
end $$;

create or replace function public.stamp_timesheet()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  if new.status = 'realizada' and (tg_op = 'INSERT' or old.status is distinct from 'realizada') then
    new.confirmed_at := now();
    new.confirmed_by := public.current_profile_id();
  elsif new.status <> 'realizada' then
    new.confirmed_at := null;
    new.confirmed_by := null;
  end if;
  return new;
end $$;

create or replace function public.schedule_claim()
returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce(new.created_by, public.current_profile_id());
    new.next_check_date := coalesce(new.next_check_date, new.opened_at + 3);
  end if;
  if new.status = 'encerrado' then
    new.next_check_date := null;
    new.closed_at := coalesce(new.closed_at, now());
  elsif tg_op = 'UPDATE' and old.status = 'encerrado' then
    new.closed_at := null;  -- reaberto
    new.next_check_date := current_date + 3;
  end if;
  return new;
end $$;

create or replace function public.on_claim_note()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then
    new.author_id := public.current_profile_id();
  end if;
  update public.claims
     set last_update_at = now(),
         status = case when status = 'aberto' then 'em_curso' else status end,
         next_check_date = case when status = 'encerrado' then null else current_date + 3 end
   where id = new.claim_id;
  return new;
end $$;

create or replace function public.guard_pending_members()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_limit int; v_used int;
begin
  new.email := lower(trim(new.email));
  if coalesce(current_setting('lusoseg.system', true), '') <> 'on' and auth.uid() is not null then
    if not public.is_admin() then
      raise insufficient_privilege using message = 'Apenas a Direção pode convidar.';
    end if;
    new.tenant_id := public.current_tenant_id();
    new.created_by := public.current_profile_id();
  end if;
  if exists (select 1 from auth.users u join public.profiles p on p.id = u.id where lower(u.email) = new.email) then
    raise exception 'Este email já tem conta no Lusoseg.';
  end if;
  if new.role = 'promoter' then
    select max_promoters into v_limit from public.tenants where id = new.tenant_id;
    select (select count(*) from public.profiles where tenant_id = new.tenant_id and role = 'promoter' and active)
         + (select count(*) from public.pending_members where tenant_id = new.tenant_id and role = 'promoter' and id <> new.id)
      into v_used;
    if v_used >= v_limit then
      raise exception 'Limite de % promotores do plano atingido.', v_limit;
    end if;
  end if;
  return new;
end $$;

create or replace function public.platform_open_tenant(p_tenant uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Apenas a Impact Force.' using errcode = 'insufficient_privilege';
  end if;
  if p_tenant is not null then
    if exists (select 1 from public.profiles where id = auth.uid()) then
      raise exception 'Esta conta já pertence a uma mediadora.';
    end if;
    if not exists (select 1 from public.tenants where id = p_tenant) then
      raise exception 'Mediadora inexistente.';
    end if;
  end if;
  update public.platform_admins set active_tenant_id = p_tenant where user_id = auth.uid();
end $$;
revoke all on function public.platform_open_tenant(uuid) from public, anon;
grant execute on function public.platform_open_tenant(uuid) to authenticated;

commit;

-- Verificação: deve aparecer a conta do administrador, com mediadora vazia.
select u.email as administrador, (select t.name from public.profiles p join public.tenants t on t.id = p.tenant_id where p.id = u.id) as mediadora
  from public.platform_admins a join auth.users u on u.id = a.user_id;
