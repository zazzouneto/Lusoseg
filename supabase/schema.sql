-- =============================================================================
-- Lusoseg — Schema Supabase (PostgreSQL) — Fase 1 (MVP)
-- Impact Force · Multi-tenant · RBAC (admin / promoter) · Row Level Security
--
-- Como aplicar: Supabase Dashboard → SQL Editor → colar e executar
-- (ou `supabase db push` depois de mover para supabase/migrations/).
-- O script é idempotente nas funções/políticas, mas pensado para base vazia.
-- =============================================================================

create extension if not exists "pgcrypto";

-- -----------------------------------------------------------------------------
-- 1. Tipos
-- -----------------------------------------------------------------------------
do $$ begin
  create type public.user_role as enum ('admin', 'promoter');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.lead_stage as enum (
    'novo',                -- Novo
    'em_cotacao',          -- Em Cotação
    'proposta_enviada',    -- Proposta Enviada
    'fechado_aguardando',  -- Fechado (Aguardando Lista)
    'confirmado',          -- Confirmado na Seguradora
    'perdido'              -- Perdido
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.timesheet_status as enum ('pendente', 'em_andamento', 'realizada');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.claim_status as enum ('aberto', 'em_curso', 'encerrado');
exception when duplicate_object then null; end $$;

-- -----------------------------------------------------------------------------
-- 2. Tabelas
-- -----------------------------------------------------------------------------

-- Mediadoras (tenants). Cada mediadora é um cliente white-label da Impact Force.
create table if not exists public.tenants (
  id             uuid primary key default gen_random_uuid(),
  name           text not null,                       -- ex.: More Segurgal — Sociedade Mediação de Seguros
  slug           text not null unique,                -- ex.: segurgal
  max_promoters  int  not null default 30 check (max_promoters between 0 and 500),
  branding       jsonb not null default '{}'::jsonb,  -- cores/logo white-label
  created_at     timestamptz not null default now()
);

-- Perfil de cada utilizador autenticado (1:1 com auth.users).
create table if not exists public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  tenant_id   uuid not null references public.tenants (id) on delete restrict,
  role        public.user_role not null default 'promoter',
  full_name   text not null,
  phone       text,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);
create index if not exists profiles_tenant_idx on public.profiles (tenant_id);

-- Seguradoras (por tenant, para permitir listas diferentes por mediadora).
create table if not exists public.insurers (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null references public.tenants (id) on delete cascade,
  name       text not null,
  created_at timestamptz not null default now(),
  unique (tenant_id, name)
);

-- Contas de clientes.
create table if not exists public.clients (
  id                  uuid primary key default gen_random_uuid(),
  tenant_id           uuid not null references public.tenants (id) on delete cascade,
  promoter_id         uuid references public.profiles (id) on delete set null,
  name                text not null,                 -- Nome / Razão Social
  nif                 text check (nif is null or nif ~ '^[0-9]{9}$'),  -- NIF / NIPC
  phone               text,
  email               text,
  requires_timesheet  boolean not null default false, -- exige confirmação mensal de folha de ponto
  notes               text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index if not exists clients_tenant_idx   on public.clients (tenant_id);
create index if not exists clients_promoter_idx on public.clients (promoter_id);
create index if not exists clients_nif_idx      on public.clients (tenant_id, nif);

-- Apólices (sempre ligadas a um cliente; o promotor responsável é o do cliente).
create table if not exists public.policies (
  id              uuid primary key default gen_random_uuid(),
  tenant_id       uuid not null references public.tenants (id) on delete cascade,
  client_id       uuid not null references public.clients (id) on delete cascade,
  policy_number   text not null,                     -- Nº Apólice
  insurer_id      uuid references public.insurers (id) on delete set null,
  line            text not null,                     -- Ramo / Produto (Auto, Saúde, AT, MR Habitação…)
  insured_object  text,                              -- Objeto / Matrícula
  renewal_month   smallint not null check (renewal_month between 1 and 12),
  annual_premium  numeric(12,2) not null default 0 check (annual_premium >= 0),
  active          boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (tenant_id, insurer_id, policy_number)
);
create index if not exists policies_client_idx on public.policies (client_id);
create index if not exists policies_tenant_idx on public.policies (tenant_id);

-- Leads (funil comercial). O follow_up_date alimenta a Central de Lembretes.
create table if not exists public.leads (
  id                 uuid primary key default gen_random_uuid(),
  tenant_id          uuid not null references public.tenants (id) on delete cascade,
  promoter_id        uuid references public.profiles (id) on delete set null,
  client_id          uuid references public.clients (id) on delete set null,
  name               text not null,
  whatsapp           text,
  nif                text check (nif is null or nif ~ '^[0-9]{9}$'),
  line               text,                           -- Ramo
  target_insurer_id  uuid references public.insurers (id) on delete set null,
  estimated_premium  numeric(12,2) not null default 0 check (estimated_premium >= 0),
  proposal_number    text,                           -- Nº Proposta / Apólice
  stage              public.lead_stage not null default 'novo',
  follow_up_date     date,                           -- null = sem lembrete pendente
  notes              text,
  closed_at          timestamptz,
  confirmed_at       timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index if not exists leads_tenant_idx   on public.leads (tenant_id);
create index if not exists leads_promoter_idx on public.leads (promoter_id);
create index if not exists leads_followup_idx on public.leads (tenant_id, follow_up_date) where follow_up_date is not null;

-- Controlo mensal de folha de ponto (1 linha por cliente por mês).
create table if not exists public.timesheet_confirmations (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null references public.tenants (id) on delete cascade,
  client_id     uuid not null references public.clients (id) on delete cascade,
  period        char(7) not null check (period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),  -- YYYY-MM
  status        public.timesheet_status not null default 'pendente',
  confirmed_at  timestamptz,
  confirmed_by  uuid references public.profiles (id) on delete set null,
  updated_at    timestamptz not null default now(),
  unique (client_id, period)
);
create index if not exists timesheets_tenant_period_idx on public.timesheet_confirmations (tenant_id, period);

-- Sinistros: processo aberto na seguradora e acompanhado pela mediadora.
-- next_check_date = aviso de 3 em 3 dias para a Direção verificar novidades (só visível na UI da Direção).
create table if not exists public.claims (
  id               uuid primary key default gen_random_uuid(),
  tenant_id        uuid not null references public.tenants (id) on delete cascade,
  client_id        uuid not null references public.clients (id) on delete cascade,
  policy_id        uuid references public.policies (id) on delete set null,
  insurer_id       uuid references public.insurers (id) on delete set null,
  process_number   text not null,                    -- Nº do processo de sinistro
  description      text,
  status           public.claim_status not null default 'aberto',
  opened_at        date not null default current_date,
  last_update_at   timestamptz not null default now(),
  next_check_date  date,                             -- null quando encerrado
  closed_at        timestamptz,
  created_by       uuid references public.profiles (id) on delete set null,
  created_at       timestamptz not null default now(),
  unique (tenant_id, process_number)
);
create index if not exists claims_client_idx on public.claims (client_id);
create index if not exists claims_check_idx  on public.claims (tenant_id, next_check_date) where next_check_date is not null;

-- Notas / observações da Direção sobre o sinistro (o promotor do cliente lê-as).
create table if not exists public.claim_notes (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references public.tenants (id) on delete cascade,
  claim_id    uuid not null references public.claims (id) on delete cascade,
  author_id   uuid references public.profiles (id) on delete set null,
  body        text not null check (length(trim(body)) > 0),
  created_at  timestamptz not null default now()
);
create index if not exists claim_notes_claim_idx on public.claim_notes (claim_id, created_at);

-- -----------------------------------------------------------------------------
-- 3. Funções auxiliares para RLS (security definer evita recursão nas políticas)
-- -----------------------------------------------------------------------------
create or replace function public.current_tenant_id()
returns uuid language sql stable security definer set search_path = public as $$
  select tenant_id from public.profiles where id = auth.uid() and active
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles where id = auth.uid() and role = 'admin' and active
  )
$$;

-- O utilizador atual pode ver/editar o cliente? (admin do tenant ou promotor responsável)
create or replace function public.can_access_client(p_client_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.clients c
    where c.id = p_client_id
      and c.tenant_id = public.current_tenant_id()
      and (public.is_admin() or c.promoter_id = auth.uid())
  )
$$;

revoke all on function public.current_tenant_id(), public.is_admin(), public.can_access_client(uuid) from public;
grant execute on function public.current_tenant_id(), public.is_admin(), public.can_access_client(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 4. Triggers
-- -----------------------------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists clients_touch on public.clients;
create trigger clients_touch before update on public.clients
  for each row execute function public.touch_updated_at();
drop trigger if exists policies_touch on public.policies;
create trigger policies_touch before update on public.policies
  for each row execute function public.touch_updated_at();
drop trigger if exists leads_touch on public.leads;
create trigger leads_touch before update on public.leads
  for each row execute function public.touch_updated_at();

-- Preenche tenant_id automaticamente e impede um promotor de atribuir registos a outro.
create or replace function public.enforce_tenant_and_owner()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    return new;  -- service role / seeds
  end if;
  new.tenant_id := public.current_tenant_id();
  if tg_table_name in ('clients', 'leads') and not public.is_admin() then
    new.promoter_id := auth.uid();
  end if;
  return new;
end $$;

drop trigger if exists clients_owner on public.clients;
create trigger clients_owner before insert or update on public.clients
  for each row execute function public.enforce_tenant_and_owner();
drop trigger if exists leads_owner on public.leads;
create trigger leads_owner before insert or update on public.leads
  for each row execute function public.enforce_tenant_and_owner();
drop trigger if exists policies_owner on public.policies;
create trigger policies_owner before insert or update on public.policies
  for each row execute function public.enforce_tenant_and_owner();
drop trigger if exists insurers_owner on public.insurers;
create trigger insurers_owner before insert or update on public.insurers
  for each row execute function public.enforce_tenant_and_owner();
drop trigger if exists timesheets_owner on public.timesheet_confirmations;
create trigger timesheets_owner before insert or update on public.timesheet_confirmations
  for each row execute function public.enforce_tenant_and_owner();

-- Folha de ponto: grava confirmed_at / confirmed_by ao passar a 'realizada'.
create or replace function public.stamp_timesheet()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  if new.status = 'realizada' and (tg_op = 'INSERT' or old.status is distinct from 'realizada') then
    new.confirmed_at := now();
    new.confirmed_by := auth.uid();
  elsif new.status <> 'realizada' then
    new.confirmed_at := null;
    new.confirmed_by := null;
  end if;
  return new;
end $$;

drop trigger if exists timesheets_stamp on public.timesheet_confirmations;
create trigger timesheets_stamp before insert or update on public.timesheet_confirmations
  for each row execute function public.stamp_timesheet();

-- Leads: datas de fecho e confirmação automáticas conforme a etapa.
create or replace function public.stamp_lead_stage()
returns trigger language plpgsql as $$
begin
  if new.stage in ('fechado_aguardando', 'confirmado') and new.closed_at is null then
    new.closed_at := now();
  end if;
  if new.stage = 'confirmado' and new.confirmed_at is null then
    new.confirmed_at := now();
  end if;
  if new.stage in ('confirmado', 'perdido') then
    new.follow_up_date := null;  -- etapas finais não geram lembretes
  end if;
  return new;
end $$;

drop trigger if exists leads_stage on public.leads;
create trigger leads_stage before insert or update on public.leads
  for each row execute function public.stamp_lead_stage();

drop trigger if exists claims_owner on public.claims;
create trigger claims_owner before insert or update on public.claims
  for each row execute function public.enforce_tenant_and_owner();
drop trigger if exists claim_notes_owner on public.claim_notes;
create trigger claim_notes_owner before insert or update on public.claim_notes
  for each row execute function public.enforce_tenant_and_owner();

-- Sinistros: aviso a cada 3 dias enquanto não estiver encerrado.
create or replace function public.schedule_claim()
returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce(new.created_by, auth.uid());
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

drop trigger if exists claims_schedule on public.claims;
create trigger claims_schedule before insert or update on public.claims
  for each row execute function public.schedule_claim();

-- Nova nota → regista a atualização e volta a avisar daqui a 3 dias.
create or replace function public.on_claim_note()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.author_id := coalesce(auth.uid(), new.author_id);
  update public.claims
     set last_update_at = now(),
         status = case when status = 'aberto' then 'em_curso' else status end,
         next_check_date = case when status = 'encerrado' then null else current_date + 3 end
   where id = new.claim_id;
  return new;
end $$;

drop trigger if exists claim_notes_touch on public.claim_notes;
create trigger claim_notes_touch before insert on public.claim_notes
  for each row execute function public.on_claim_note();

-- Perfis: limite de promotores ativos por mediadora + proteção de campos sensíveis.
create or replace function public.guard_profiles()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_limit  int;
  v_active int;
begin
  -- Um promotor só pode mudar nome/telefone do próprio perfil.
  if auth.uid() is not null and not public.is_admin() then
    if tg_op = 'INSERT' then
      raise exception 'Apenas a Direção pode criar perfis.';
    end if;
    if new.role is distinct from old.role
       or new.tenant_id is distinct from old.tenant_id
       or new.active is distinct from old.active then
      raise exception 'Sem permissão para alterar papel, mediadora ou estado.';
    end if;
  end if;

  -- Admin nunca pode mover perfis para outra mediadora.
  if auth.uid() is not null and public.is_admin() then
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

drop trigger if exists profiles_guard on public.profiles;
create trigger profiles_guard before insert or update on public.profiles
  for each row execute function public.guard_profiles();

-- -----------------------------------------------------------------------------
-- 5. Row Level Security
--    admin    → tudo dentro da sua mediadora
--    promoter → apenas os seus clientes/apólices/leads/folhas de ponto
-- -----------------------------------------------------------------------------
alter table public.tenants                 enable row level security;
alter table public.profiles                enable row level security;
alter table public.insurers                enable row level security;
alter table public.clients                 enable row level security;
alter table public.policies                enable row level security;
alter table public.leads                   enable row level security;
alter table public.timesheet_confirmations enable row level security;

alter table public.claims                  enable row level security;
alter table public.claim_notes             enable row level security;

-- tenants: cada utilizador vê a própria mediadora; só a Impact Force (service role) altera.
drop policy if exists tenants_select on public.tenants;
create policy tenants_select on public.tenants for select to authenticated
  using (id = public.current_tenant_id());

-- profiles: todos veem a equipa da mediadora (nomes para filtros); admin gere.
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (tenant_id = public.current_tenant_id() or id = auth.uid());
drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
drop policy if exists profiles_admin_all on public.profiles;
create policy profiles_admin_all on public.profiles for all to authenticated
  using (public.is_admin() and tenant_id = public.current_tenant_id())
  with check (public.is_admin() and tenant_id = public.current_tenant_id());

-- insurers: leitura para todos da mediadora; escrita só admin.
drop policy if exists insurers_select on public.insurers;
create policy insurers_select on public.insurers for select to authenticated
  using (tenant_id = public.current_tenant_id());
drop policy if exists insurers_admin_write on public.insurers;
create policy insurers_admin_write on public.insurers for all to authenticated
  using (public.is_admin() and tenant_id = public.current_tenant_id())
  with check (public.is_admin() and tenant_id = public.current_tenant_id());

-- clients
drop policy if exists clients_rw on public.clients;
create policy clients_rw on public.clients for all to authenticated
  using (tenant_id = public.current_tenant_id() and (public.is_admin() or promoter_id = auth.uid()))
  with check (tenant_id = public.current_tenant_id() and (public.is_admin() or promoter_id = auth.uid()));

-- policies (apólices): acesso herdado do cliente.
drop policy if exists policies_rw on public.policies;
create policy policies_rw on public.policies for all to authenticated
  using (public.can_access_client(client_id))
  with check (public.can_access_client(client_id));

-- leads
drop policy if exists leads_rw on public.leads;
create policy leads_rw on public.leads for all to authenticated
  using (tenant_id = public.current_tenant_id() and (public.is_admin() or promoter_id = auth.uid()))
  with check (tenant_id = public.current_tenant_id() and (public.is_admin() or promoter_id = auth.uid()));

-- folhas de ponto: acesso herdado do cliente.
drop policy if exists timesheets_rw on public.timesheet_confirmations;
create policy timesheets_rw on public.timesheet_confirmations for all to authenticated
  using (public.can_access_client(client_id))
  with check (public.can_access_client(client_id));

-- sinistros: Direção e promotor do cliente veem/abrem/editam; só a Direção apaga.
drop policy if exists claims_select on public.claims;
create policy claims_select on public.claims for select to authenticated
  using (public.can_access_client(client_id));
drop policy if exists claims_insert on public.claims;
create policy claims_insert on public.claims for insert to authenticated
  with check (public.can_access_client(client_id));
drop policy if exists claims_update on public.claims;
create policy claims_update on public.claims for update to authenticated
  using (public.can_access_client(client_id))
  with check (public.can_access_client(client_id));
drop policy if exists claims_admin_delete on public.claims;
create policy claims_admin_delete on public.claims for delete to authenticated
  using (public.is_admin() and tenant_id = public.current_tenant_id());

-- notas do sinistro: o promotor lê as do seu cliente; só a Direção escreve/apaga.
drop policy if exists claim_notes_select on public.claim_notes;
create policy claim_notes_select on public.claim_notes for select to authenticated
  using (exists (select 1 from public.claims c where c.id = claim_id and public.can_access_client(c.client_id)));
drop policy if exists claim_notes_admin_write on public.claim_notes;
create policy claim_notes_admin_write on public.claim_notes for all to authenticated
  using (public.is_admin() and tenant_id = public.current_tenant_id())
  with check (public.is_admin() and exists (select 1 from public.claims c where c.id = claim_id and c.tenant_id = public.current_tenant_id()));

-- -----------------------------------------------------------------------------
-- 6. Realtime (sincronização Desktop ↔ App Móvel). RLS aplica-se também aqui.
-- -----------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['clients', 'policies', 'leads', 'timesheet_confirmations', 'profiles', 'claims', 'claim_notes'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null;
             when undefined_object then null;  -- publicação inexistente fora do Supabase
    end;
  end loop;
end $$;

-- -----------------------------------------------------------------------------
-- 7. Seed mínimo (executar uma vez, como service role / SQL Editor)
--    Depois: criar o utilizador da Direção em Authentication → Users e
--    inserir o perfil admin com o id devolvido (ver README).
-- -----------------------------------------------------------------------------
insert into public.tenants (name, slug, max_promoters)
values ('More Segurgal — Sociedade Mediação de Seguros', 'segurgal', 30)
on conflict (slug) do nothing;

insert into public.insurers (tenant_id, name)
select t.id, s.name
from public.tenants t
cross join (values ('Fidelidade'), ('Zurich'), ('Tranquilidade'), ('Allianz'),
                   ('Ageas'), ('Mapfre'), ('Prévoir')) as s(name)
where t.slug = 'segurgal'
on conflict (tenant_id, name) do nothing;

-- Exemplo (substituir o UUID pelo do utilizador criado no Auth):
-- insert into public.profiles (id, tenant_id, role, full_name)
-- select '00000000-0000-0000-0000-000000000000', id, 'admin', 'Direção Geral'
-- from public.tenants where slug = 'segurgal';
