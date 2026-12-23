-- =============================================================================
-- Lusoseg · patch 2026-12-23 · anular/reativar clientes e apólices e anexar documentos.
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

-- Documentos: o ficheiro fica no bucket privado 'documentos' em <mediadora>/<cliente>/<uuid>.<ext>
-- e aqui fica o registo. Sempre ligado a um cliente; opcionalmente a uma apólice ou sinistro dele.
create table if not exists public.documents (
  id           uuid primary key default gen_random_uuid(),
  tenant_id    uuid not null references public.tenants (id) on delete cascade,
  client_id    uuid not null references public.clients (id) on delete cascade,
  policy_id    uuid references public.policies (id) on delete set null,
  claim_id     uuid references public.claims (id) on delete set null,
  name         text not null check (length(btrim(name)) between 1 and 200),
  path         text not null unique,
  mime_type    text,
  size_bytes   bigint not null default 0 check (size_bytes >= 0),
  uploaded_by  uuid references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now()
);
create index if not exists documents_client_idx on public.documents (client_id);
create index if not exists documents_tenant_idx on public.documents (tenant_id);

-- O caminho é desta mediadora e de um cliente que a pessoa pode ver? (usada também no Storage)
create or replace function public.can_access_document_path(p_path text)
returns boolean language plpgsql stable security definer set search_path = public as $$
begin
  if p_path is null or p_path !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.[a-z0-9]{2,5}$' then
    return false;
  end if;
  return split_part(p_path, '/', 1) = public.current_tenant_id()::text
     and exists (select 1 from public.clients c
                  where c.id::text = split_part(p_path, '/', 2)
                    and c.tenant_id = public.current_tenant_id()
                    and (public.is_admin() or c.promoter_id = auth.uid()));
end $$;
revoke all on function public.can_access_document_path(text) from public, anon;
grant execute on function public.can_access_document_path(text) to authenticated;

create or replace function public.guard_document()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then
    new.tenant_id   := public.current_tenant_id();
    new.uploaded_by := public.current_profile_id();
  end if;
  if new.path not like new.tenant_id::text || '/' || new.client_id::text || '/%' then
    raise exception 'O ficheiro não pertence a este cliente.';
  end if;
  if new.policy_id is not null and not exists (select 1 from public.policies where id = new.policy_id and client_id = new.client_id) then
    raise exception 'A apólice não é deste cliente.';
  end if;
  if new.claim_id is not null and not exists (select 1 from public.claims where id = new.claim_id and client_id = new.client_id) then
    raise exception 'O sinistro não é deste cliente.';
  end if;
  return new;
end $$;
revoke all on function public.guard_document() from public, anon, authenticated;
drop trigger if exists documents_guard on public.documents;
create trigger documents_guard before insert on public.documents
  for each row execute function public.guard_document();

-- Ver: quem vê o cliente. Juntar: quem vê o cliente (num sinistro, só a Direção).
-- Apagar: a Direção ou quem o juntou. Não se alteram (sem política nem privilégio de update).
alter table public.documents enable row level security;
drop policy if exists documents_select on public.documents;
create policy documents_select on public.documents for select to authenticated
  using (public.can_access_client(client_id));
drop policy if exists documents_insert on public.documents;
create policy documents_insert on public.documents for insert to authenticated
  with check (public.can_access_document_path(path) and public.can_access_client(client_id)
              and (claim_id is null or public.is_admin()));
drop policy if exists documents_delete on public.documents;
create policy documents_delete on public.documents for delete to authenticated
  using (public.can_access_client(client_id) and (public.is_admin() or uploaded_by = auth.uid()));
revoke all on public.documents from anon, authenticated;
grant select, insert, delete on public.documents to authenticated;

-- Ficheiros (Supabase Storage): bucket privado, até 10 MB, só PDF, imagens, Word e Excel.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documentos', 'documentos', false, 10485760, array[
  'application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif',
  'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists lusoseg_documentos_select on storage.objects;
create policy lusoseg_documentos_select on storage.objects for select to authenticated
  using (bucket_id = 'documentos' and public.can_access_document_path(name));
drop policy if exists lusoseg_documentos_insert on storage.objects;
create policy lusoseg_documentos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'documentos' and public.can_access_document_path(name));
drop policy if exists lusoseg_documentos_delete on storage.objects;
create policy lusoseg_documentos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'documentos' and public.can_access_document_path(name)
         and (public.is_admin() or owner_id = auth.uid()::text));

do $$ begin
  alter publication supabase_realtime add table public.documents;
exception when duplicate_object then null;
          when undefined_object then null;  -- publicação inexistente fora do Supabase
end $$;

commit;
