-- =============================================================================
-- Lusoseg · patch 2026-12-23 · anular e reativar clientes e apólices.
-- Correr no SQL Editor do Supabase. Pode correr mais de uma vez e não altera dados existentes.
-- Requer 2026-12-21_administrador_sistema.sql.
-- =============================================================================
begin;

-- Anulado = sai da carteira e dos totais, mas fica o histórico (e pode ser reativado).
alter table public.clients  add column if not exists active        boolean not null default true;
alter table public.clients  add column if not exists cancelled_at  timestamptz;
alter table public.clients  add column if not exists cancel_reason text;
alter table public.policies add column if not exists cancelled_at  timestamptz;
alter table public.policies add column if not exists cancel_reason text;

-- Só a Direção anula e reativa. A data é gravada pela base de dados.
create or replace function public.guard_cancellation()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and coalesce(current_setting('lusoseg.system', true), '') <> 'on' and not public.is_admin()
     and (case when tg_op = 'INSERT' then not new.active else new.active is distinct from old.active end) then
    raise exception 'Só a Direção pode anular ou reativar.' using errcode = 'insufficient_privilege';
  end if;
  if new.active then
    new.cancelled_at := null;
    new.cancel_reason := null;
  elsif tg_op = 'INSERT' or old.active then
    new.cancelled_at := now();
  else
    new.cancelled_at := old.cancelled_at;
  end if;
  return new;
end $$;

drop trigger if exists clients_cancel on public.clients;
create trigger clients_cancel before insert or update on public.clients
  for each row execute function public.guard_cancellation();
drop trigger if exists policies_cancel on public.policies;
create trigger policies_cancel before insert or update on public.policies
  for each row execute function public.guard_cancellation();

-- Anular um cliente anula as apólices ativas dele.
create or replace function public.cancel_client_policies()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.policies set active = false, cancel_reason = coalesce(new.cancel_reason, 'Cliente anulado')
   where client_id = new.id and active;
  return null;
end $$;
drop trigger if exists clients_cancel_policies on public.clients;
create trigger clients_cancel_policies after update of active on public.clients
  for each row when (old.active and not new.active) execute function public.cancel_client_policies();

-- Uma apólice ativa (nova, reativada ou que voltou numa lista) reativa o cliente.
create or replace function public.reactivate_policy_client()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.clients set active = true where id = new.client_id and not active;
  return null;
end $$;
drop trigger if exists policies_reactivate_client on public.policies;
create trigger policies_reactivate_client after insert or update of active, client_id on public.policies
  for each row when (new.active) execute function public.reactivate_policy_client();

revoke all on function public.guard_cancellation(), public.cancel_client_policies(), public.reactivate_policy_client() from public, anon, authenticated;

-- Uma versão anterior deste ficheiro criava também os documentos anexados, que saíram da app.
-- Se chegou a correr, retira-os (só com a tabela vazia; o bucket 'documentos' fica vazio e sem acesso).
do $$
declare v_used boolean;
begin
  if to_regclass('public.documents') is null then return; end if;
  execute 'select exists (select 1 from public.documents)' into v_used;
  if v_used then
    raise notice 'Há documentos guardados: a tabela documents não foi retirada.';
    return;
  end if;
  drop policy if exists lusoseg_documentos_select on storage.objects;
  drop policy if exists lusoseg_documentos_insert on storage.objects;
  drop policy if exists lusoseg_documentos_delete on storage.objects;
  drop table public.documents;
  drop function if exists public.guard_document();
  drop function if exists public.can_access_document_path(text);
end $$;

commit;
