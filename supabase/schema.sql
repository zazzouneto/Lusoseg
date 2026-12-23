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

-- Equipa da mediadora. Com acesso à app (app_access), o id é o da conta em auth.users;
-- sem acesso, é um comissionista: tem carteira e comissões, mas não tem conta.
create table if not exists public.profiles (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references public.tenants (id) on delete restrict,
  role        public.user_role not null default 'promoter',
  full_name   text not null,
  phone       text,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);
-- Parte do promotor na comissão das suas apólices (0.5 = 50%; há promotores a 40%).
alter table public.profiles add column if not exists commission_rate numeric(5,4) not null default 0.5
  check (commission_rate between 0 and 1);
alter table public.profiles add column if not exists app_access boolean not null default true
  constraint profiles_no_access_is_promoter check (app_access or role = 'promoter');
-- Quem tem acesso à app continua obrigado a ter conta (e o perfil sai com ela).
alter table public.profiles alter column id set default gen_random_uuid();
alter table public.profiles add column if not exists account_id uuid
  generated always as (case when app_access then id end) stored
  constraint profiles_account_fkey references auth.users (id) on delete cascade;
alter table public.profiles drop constraint if exists profiles_id_fkey;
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
  requires_timesheet  boolean not null default false, -- entrega mensal de folha de férias
  notes               text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
-- Folhas de Férias: data de entrega (repete-se todos os meses nesse dia; os alertas seguem-na).
alter table public.clients add column if not exists timesheet_date date;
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
-- Quem recebe a comissão desta apólice, quando não é o promotor do cliente (clientes partilhados).
-- Não dá acesso à apólice: o acesso continua a ser o do cliente.
alter table public.policies add column if not exists promoter_id uuid references public.profiles (id) on delete set null;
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
  process_number   text,                             -- Nº do processo de sinistro (opcional: pode chegar depois)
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
alter table public.claims alter column process_number drop not null;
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
-- Administradores do sistema (Impact Force). Não têm perfil em nenhuma mediadora.
-- active_tenant_id = mediadora que o administrador tem aberta neste momento (secção 5e):
-- enquanto estiver preenchido, vê e faz nela o mesmo que a Direção; a null, só vê o painel.
create table if not exists public.platform_admins (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  created_at  timestamptz not null default now()
);
alter table public.platform_admins enable row level security;
revoke all on public.platform_admins from anon, authenticated;
alter table public.platform_admins add column if not exists active_tenant_id uuid references public.tenants (id) on delete set null;

-- Mediadora do utilizador: a do perfil ou, para um administrador do sistema sem perfil, a que abriu.
create or replace function public.current_tenant_id()
returns uuid language sql stable security definer set search_path = public as $$
  select tenant_id from public.profiles where id = auth.uid() and active
  union all
  select a.active_tenant_id from public.platform_admins a
   where a.user_id = auth.uid() and a.active_tenant_id is not null
     and not exists (select 1 from public.profiles where id = auth.uid())
$$;

-- Direção da mediadora atual (ou administrador do sistema com uma mediadora aberta).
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

-- Autor a gravar nos registos: null quando é o administrador do sistema (não tem perfil).
create or replace function public.current_profile_id()
returns uuid language sql stable security definer set search_path = public as $$
  select id from public.profiles where id = auth.uid()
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

revoke all on function public.current_tenant_id(), public.is_admin(), public.current_profile_id(), public.can_access_client(uuid) from public;
grant execute on function public.current_tenant_id(), public.is_admin(), public.current_profile_id(), public.can_access_client(uuid) to authenticated;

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
    new.confirmed_by := public.current_profile_id();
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

drop trigger if exists claims_schedule on public.claims;
create trigger claims_schedule before insert or update on public.claims
  for each row execute function public.schedule_claim();

-- Nova nota → regista a atualização e volta a avisar daqui a 3 dias.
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

drop trigger if exists profiles_guard on public.profiles;
create trigger profiles_guard before insert or update on public.profiles
  for each row execute function public.guard_profiles();

-- Clientes reservados para um promotor convidado (reserved_email): passam para ele quando
-- aceita o convite. Um promotor já atribuído pela Direção nunca é substituído.
alter table public.clients add column if not exists reserved_email text;

create or replace function public.assign_reserved_clients()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.role = 'promoter' then
    update public.clients
       set promoter_id = new.id, reserved_email = null
     where tenant_id = new.tenant_id
       and promoter_id is null  -- o trigger clients_owner poria aqui o novo promotor
       and lower(reserved_email) = (select lower(email) from auth.users where id = new.id);
  end if;
  return null;
end $$;
revoke all on function public.assign_reserved_clients() from public, anon, authenticated;

drop trigger if exists profiles_reserved_clients on public.profiles;
create trigger profiles_reserved_clients after insert on public.profiles
  for each row execute function public.assign_reserved_clients();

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

-- profiles: a Direção vê a equipa; cada promotor só a sua linha (a comissão e o telefone
-- dos colegas são privados). Os nomes da equipa vêm de team_names().
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or (public.is_admin() and tenant_id = public.current_tenant_id()));

create or replace function public.team_names()
returns table (id uuid, tenant_id uuid, role public.user_role, full_name text, active boolean, app_access boolean)
language sql stable security definer set search_path = public as $$
  select p.id, p.tenant_id, p.role, p.full_name, p.active, p.app_access
    from public.profiles p where p.tenant_id = public.current_tenant_id()
$$;
revoke all on function public.team_names() from public, anon;
grant execute on function public.team_names() to authenticated;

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

-- Só a Direção apaga clientes e apólices (apagar um cliente leva as apólices e os sinistros).
-- restrictive: soma-se às políticas acima em vez de as alargar.
drop policy if exists clients_delete_admin on public.clients;
create policy clients_delete_admin on public.clients as restrictive for delete to authenticated
  using (public.is_admin());
drop policy if exists policies_delete_admin on public.policies;
create policy policies_delete_admin on public.policies as restrictive for delete to authenticated
  using (public.is_admin());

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

-- sinistros: só a Direção abre, edita e apaga; o promotor do cliente acompanha (só leitura).
drop policy if exists claims_select on public.claims;
create policy claims_select on public.claims for select to authenticated
  using (public.can_access_client(client_id));
drop policy if exists claims_insert on public.claims;
create policy claims_insert on public.claims for insert to authenticated
  with check (public.is_admin() and public.can_access_client(client_id));
drop policy if exists claims_update on public.claims;
create policy claims_update on public.claims for update to authenticated
  using (public.is_admin() and public.can_access_client(client_id))
  with check (public.is_admin() and public.can_access_client(client_id));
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
-- 5b. Ativação por código único (compra) + convites pendentes
--
--  Fluxo:
--   1. A Impact Force gera um código com o plano comprado (service role):
--        select public.generate_activation_code('{
--          "tenant_name": "More Segurgal — Sociedade Mediação de Seguros",
--          "slug": "segurgal", "max_promoters": 30,
--          "members": [{"full_name": "Luiz", "email": "luiz@exemplo.pt", "role": "promoter"}]
--        }'::jsonb);
--   2. O cliente cria a conta (email + palavra-passe) e chama
--        rpc('redeem_activation_code', { p_code, p_full_name })
--      → cria a mediadora, torna-o Direção, carrega as seguradoras e
--        deixa os membros do plano como convites pendentes.
--   3. Cada membro convidado cria a conta com o email do convite e chama
--        rpc('accept_invite') → fica com o perfil na mediadora certa.
--  A Direção também cria convites pendentes no ecrã Equipa.
-- -----------------------------------------------------------------------------
create table if not exists public.activation_codes (
  code         text primary key check (code ~ '^LSG-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$'),
  plan         jsonb not null,                 -- tenant_name, slug, max_promoters, members[]
  expires_at   timestamptz,
  redeemed_at  timestamptz,
  redeemed_by  uuid references auth.users (id) on delete set null,
  tenant_id    uuid references public.tenants (id) on delete set null,
  created_at   timestamptz not null default now()
);
-- Sem políticas: ninguém lê códigos diretamente, só através das funções abaixo.
alter table public.activation_codes enable row level security;

create table if not exists public.pending_members (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references public.tenants (id) on delete cascade,
  email       text not null check (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  full_name   text not null,
  phone       text,
  role        public.user_role not null default 'promoter',
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  unique (tenant_id, email)
);
create unique index if not exists pending_members_email_idx on public.pending_members (lower(email));
alter table public.pending_members enable row level security;

drop policy if exists pending_admin_all on public.pending_members;
create policy pending_admin_all on public.pending_members for all to authenticated
  using (public.is_admin() and tenant_id = public.current_tenant_id())
  with check (public.is_admin() and tenant_id = public.current_tenant_id());

-- Convites contam para o limite de promotores do plano.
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

drop trigger if exists pending_guard on public.pending_members;
create trigger pending_guard before insert or update on public.pending_members
  for each row execute function public.guard_pending_members();

-- Gera um código novo (só service role / Impact Force).
create or replace function public.generate_activation_code(p_plan jsonb, p_expires_at timestamptz default null)
returns text language plpgsql security definer set search_path = public, extensions as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';  -- sem 0/O/1/I
  v_code text;
  i int;
begin
  if coalesce(p_plan->>'tenant_name', '') = '' or coalesce(p_plan->>'slug', '') = '' then
    raise exception 'O plano precisa de tenant_name e slug.';
  end if;
  loop
    v_code := 'LSG';
    for i in 0..11 loop
      if i % 4 = 0 then v_code := v_code || '-'; end if;
      v_code := v_code || substr(alphabet, 1 + (get_byte(gen_random_bytes(1), 0) % length(alphabet)), 1);
    end loop;
    exit when not exists (select 1 from public.activation_codes where code = v_code);
  end loop;
  insert into public.activation_codes (code, plan, expires_at) values (v_code, p_plan, p_expires_at);
  return v_code;
end $$;
revoke all on function public.generate_activation_code(jsonb, timestamptz) from public, authenticated, anon;

-- Uso interno: cria a mediadora de um código por usar (seguradoras e convites do plano) e
-- marca-o como usado. As permissões são verificadas por quem a chama; a app não a consegue chamar.
create or replace function public.provision_tenant(p_code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_row public.activation_codes;
  v_tenant uuid;
  m jsonb;
begin
  select * into v_row from public.activation_codes where code = upper(trim(p_code)) for update;
  if not found then raise exception 'Código de ativação inválido.'; end if;
  if v_row.redeemed_at is not null then raise exception 'Este código já foi usado.'; end if;
  if v_row.expires_at is not null and v_row.expires_at < now() then raise exception 'Este código expirou.'; end if;

  perform set_config('lusoseg.system', 'on', true);

  insert into public.tenants (name, slug, max_promoters)
  values (v_row.plan->>'tenant_name', v_row.plan->>'slug', coalesce((v_row.plan->>'max_promoters')::int, 30))
  returning id into v_tenant;

  insert into public.insurers (tenant_id, name)
  select v_tenant, s.name from (values ('Fidelidade'), ('Zurich'), ('Tranquilidade'), ('Allianz'),
                                       ('Ageas'), ('Mapfre'), ('Prévoir'), ('Lusitania'),
                                       ('Victoria'), ('MGEN')) as s(name);

  for m in select * from jsonb_array_elements(coalesce(v_row.plan->'members', '[]'::jsonb)) loop
    insert into public.pending_members (tenant_id, email, full_name, phone, role)
    values (v_tenant, m->>'email', m->>'full_name', m->>'phone', coalesce(m->>'role', 'promoter')::public.user_role);
  end loop;

  update public.activation_codes set redeemed_at = now(), redeemed_by = auth.uid(), tenant_id = v_tenant
   where code = v_row.code;

  perform set_config('lusoseg.system', 'off', true);
  return v_tenant;
end $$;
revoke all on function public.provision_tenant(text) from public, anon, authenticated;

-- Ativa a mediadora: quem chama torna-se Direção. Devolve o id da mediadora.
create or replace function public.redeem_activation_code(p_code text, p_full_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_tenant uuid;
  m jsonb;
begin
  if auth.uid() is null then raise exception 'Inicie sessão primeiro.'; end if;
  if exists (select 1 from public.profiles where id = auth.uid()) then
    raise exception 'Esta conta já pertence a uma mediadora.';
  end if;
  -- A Direção não pode usar o email de um membro do plano (esse email fica para o convite dele).
  select m2 into m from public.activation_codes c, jsonb_array_elements(coalesce(c.plan->'members', '[]'::jsonb)) m2
   where c.code = upper(trim(p_code)) and c.redeemed_at is null
     and lower(m2->>'email') = (select lower(email) from auth.users where id = auth.uid()) limit 1;
  if m is not null then
    raise exception 'Este email está reservado para % (equipa inicial deste código). Crie a conta da Direção com outro email.', m->>'full_name';
  end if;

  v_tenant := public.provision_tenant(p_code);
  perform set_config('lusoseg.system', 'on', true);
  insert into public.profiles (id, tenant_id, role, full_name)
  values (auth.uid(), v_tenant, 'admin', coalesce(nullif(trim(p_full_name), ''), 'Direção Geral'));
  perform set_config('lusoseg.system', 'off', true);
  return v_tenant;
end $$;
revoke all on function public.redeem_activation_code(text, text) from public, anon;
grant execute on function public.redeem_activation_code(text, text) to authenticated;

-- Membro convidado: aceita o convite que corresponde ao email da sua conta.
create or replace function public.accept_invite()
returns uuid language plpgsql security definer set search_path = public as $$
declare v_inv public.pending_members; v_email text;
begin
  if auth.uid() is null then raise exception 'Inicie sessão primeiro.'; end if;
  if exists (select 1 from public.profiles where id = auth.uid()) then
    return (select tenant_id from public.profiles where id = auth.uid());
  end if;
  select lower(email) into v_email from auth.users where id = auth.uid();
  select * into v_inv from public.pending_members where lower(email) = v_email limit 1;
  if not found then raise exception 'Não há nenhum convite para este email.'; end if;

  perform set_config('lusoseg.system', 'on', true);
  delete from public.pending_members where id = v_inv.id;
  insert into public.profiles (id, tenant_id, role, full_name, phone)
  values (auth.uid(), v_inv.tenant_id, v_inv.role, v_inv.full_name, v_inv.phone);
  perform set_config('lusoseg.system', 'off', true);
  return v_inv.tenant_id;
end $$;
revoke all on function public.accept_invite() from public, anon;
grant execute on function public.accept_invite() to authenticated;

-- -----------------------------------------------------------------------------
-- 5c. Batimento de listas das seguradoras (só Direção)
--  Fluxo: a Direção carrega o CSV/Excel mensal de uma seguradora, mapeia as
--  colunas (guardado por seguradora), a app cruza com a carteira e mostra
--  coincidentes, em falta, novas e agravamentos. Ao validar, a função
--  validate_insurer_upload grava a carga (base do ano seguinte), atualiza os
--  prémios, regista clientes e apólices novas e confirma as leads
--  "Fechado (Aguardando Lista)" — numa transação.
-- -----------------------------------------------------------------------------
create table if not exists public.insurer_column_maps (
  tenant_id   uuid not null references public.tenants (id) on delete cascade,
  insurer_id  uuid not null references public.insurers (id) on delete cascade,
  mapping     jsonb not null,               -- { "policy_number": "Apólice", "premium": "Prémio Total (€)", ... }
  updated_at  timestamptz not null default now(),
  primary key (tenant_id, insurer_id)
);

create table if not exists public.insurer_uploads (
  id              uuid primary key default gen_random_uuid(),
  tenant_id       uuid not null references public.tenants (id) on delete cascade,
  insurer_id      uuid not null references public.insurers (id) on delete cascade,
  period          text not null check (period ~ '^\d{4}-(0[1-9]|1[0-2])$'),   -- YYYY-MM
  file_name       text,
  row_count       integer not null default 0,
  total_premium   numeric(14,2) not null default 0,
  previous_total  numeric(14,2),                                            -- mesmo mês do ano anterior
  summary         jsonb not null default '{}'::jsonb,                       -- contagens por grupo
  validated_by    uuid references public.profiles (id) on delete set null,
  validated_at    timestamptz not null default now(),
  unique (tenant_id, insurer_id, period)
);

create table if not exists public.insurer_upload_rows (
  id             uuid primary key default gen_random_uuid(),
  tenant_id      uuid not null references public.tenants (id) on delete cascade,
  upload_id      uuid not null references public.insurer_uploads (id) on delete cascade,
  policy_number  text not null,
  nif            text,
  holder_name    text,
  line           text,
  premium        numeric(12,2) not null default 0,
  policy_id      uuid references public.policies (id) on delete set null,
  status         text not null
);
-- em_falta = apólice ativa da carteira que não veio na lista (seguimento no mês seguinte).
alter table public.insurer_upload_rows drop constraint if exists insurer_upload_rows_status_check;
alter table public.insurer_upload_rows add constraint insurer_upload_rows_status_check check (status in ('coincide', 'nova', 'em_falta'));
alter table public.insurer_upload_rows add column if not exists commission numeric(12,2);
-- Dados extra da lista (guardados na apólice/cliente ao validar).
alter table public.insurer_upload_rows add column if not exists insured_object text;
alter table public.insurer_upload_rows add column if not exists renewal_month  smallint check (renewal_month between 1 and 12);
alter table public.insurer_upload_rows add column if not exists phone          text;
alter table public.insurer_upload_rows add column if not exists email          text;
create index if not exists insurer_upload_rows_upload_idx on public.insurer_upload_rows (upload_id);

drop trigger if exists column_maps_owner on public.insurer_column_maps;
create trigger column_maps_owner before insert or update on public.insurer_column_maps
  for each row execute function public.enforce_tenant_and_owner();
drop trigger if exists uploads_owner on public.insurer_uploads;
create trigger uploads_owner before insert or update on public.insurer_uploads
  for each row execute function public.enforce_tenant_and_owner();
drop trigger if exists upload_rows_owner on public.insurer_upload_rows;
create trigger upload_rows_owner before insert or update on public.insurer_upload_rows
  for each row execute function public.enforce_tenant_and_owner();

alter table public.insurer_column_maps enable row level security;
alter table public.insurer_uploads     enable row level security;
alter table public.insurer_upload_rows enable row level security;

drop policy if exists column_maps_admin on public.insurer_column_maps;
create policy column_maps_admin on public.insurer_column_maps for all to authenticated
  using (public.is_admin() and tenant_id = public.current_tenant_id())
  with check (public.is_admin() and tenant_id = public.current_tenant_id());
drop policy if exists uploads_admin on public.insurer_uploads;
create policy uploads_admin on public.insurer_uploads for all to authenticated
  using (public.is_admin() and tenant_id = public.current_tenant_id())
  with check (public.is_admin() and tenant_id = public.current_tenant_id());
drop policy if exists upload_rows_admin on public.insurer_upload_rows;
create policy upload_rows_admin on public.insurer_upload_rows for all to authenticated
  using (public.is_admin() and tenant_id = public.current_tenant_id())
  with check (public.is_admin() and tenant_id = public.current_tenant_id());

-- Validação do batimento. security invoker: corre com as permissões (RLS) de quem chama.
--  p_upload   { insurer_id, period, file_name, total_premium, previous_total, summary, create_new }
--  p_rows     [{ policy_number, nif, holder_name, line, premium, policy_id, status,
--                insured_object, renewal_month, phone, email, client_id, lead_id }]
--  p_premiums [{ policy_id, annual_premium }]   prémios a atualizar na carteira
--  p_leads    ids das leads a passar a "Confirmado na Seguradora"
-- Linhas 'coincide': completam a apólice (objeto, mês de renovação) e os contactos do cliente.
-- Linhas 'nova' (se create_new, por omissão sim): registam a apólice na carteira e, quando o
-- tomador ainda não existe, criam o cliente (agrupado por NIF ou, sem NIF, pelo nome). O
-- promotor do cliente novo é o da lead confirmada; sem lead fica por atribuir.
create or replace function public.validate_insurer_upload(p_upload jsonb, p_rows jsonb, p_premiums jsonb, p_leads uuid[])
returns uuid language plpgsql security invoker set search_path = public as $$
declare
  v_id        uuid;
  v_insurer   uuid := (p_upload->>'insurer_id')::uuid;
  v_month     smallint := coalesce(nullif(substr(p_upload->>'period', 6, 2), '')::smallint, extract(month from now())::smallint);
  v_create    boolean := coalesce((p_upload->>'create_new')::boolean, true);
  v_created   uuid[] := '{}';
  v_clients   integer := 0;
  v_policies  integer := 0;
  r           jsonb;
  v_client    uuid;
  v_policy    uuid;
  v_lead      uuid;
  v_promoter  uuid;
  v_given     uuid;     -- promotor indicado pela Direção na linha
  v_current   uuid;     -- promotor do cliente
  v_nif       text;
  v_name      text;
  v_line      text;
  v_obj       text;
  v_renewal   smallint;
  v_phone     text;
  v_email     text;
begin
  if not public.is_admin() then
    raise exception 'Apenas a Direção pode validar o batimento.' using errcode = 'insufficient_privilege';
  end if;

  -- Recarregar o mesmo mês substitui a carga anterior.
  delete from public.insurer_uploads
   where tenant_id = public.current_tenant_id()
     and insurer_id = v_insurer
     and period = p_upload->>'period';

  insert into public.insurer_uploads (insurer_id, period, file_name, row_count, total_premium, previous_total, summary, validated_by)
  values (v_insurer, p_upload->>'period', p_upload->>'file_name',
          (select count(*) from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) x where x->>'status' is distinct from 'em_falta'),
          coalesce((p_upload->>'total_premium')::numeric, 0),
          (p_upload->>'previous_total')::numeric,
          coalesce(p_upload->'summary', '{}'::jsonb), auth.uid())
  returning id into v_id;

  update public.policies p
     set annual_premium = (x->>'annual_premium')::numeric
    from jsonb_array_elements(coalesce(p_premiums, '[]'::jsonb)) x
   where p.id = (x->>'policy_id')::uuid;

  for r in select * from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) loop
    v_nif     := nullif(right(regexp_replace(coalesce(r->>'nif', ''), '\D', '', 'g'), 9), '');
    v_nif     := case when v_nif ~ '^[0-9]{9}$' then v_nif end;
    v_obj     := nullif(btrim(r->>'insured_object'), '');
    v_renewal := case when (r->>'renewal_month') ~ '^\d{1,2}$' and (r->>'renewal_month')::int between 1 and 12 then (r->>'renewal_month')::smallint end;
    v_phone   := nullif(btrim(r->>'phone'), '');
    v_email   := case when r->>'email' like '%@%' then lower(btrim(r->>'email')) end;
    v_policy  := null;
    v_client  := null;

    if r->>'status' = 'coincide' and r->>'policy_id' is not null then
      update public.policies
         set insured_object = coalesce(v_obj, insured_object),
             renewal_month  = coalesce(v_renewal, renewal_month)
       where id = (r->>'policy_id')::uuid
      returning id, client_id into v_policy, v_client;
      if v_client is not null then
        update public.clients
           set nif   = coalesce(nif, v_nif),
               phone = coalesce(phone, v_phone),
               email = coalesce(email, v_email)
         where id = v_client;
      end if;

    elsif r->>'status' = 'nova' and v_create then
      v_lead     := (select id from public.leads where id = (r->>'lead_id')::uuid);
      -- Promotor indicado pela Direção no ecrã das apólices novas; senão o da lead.
      v_given    := (select id from public.profiles where id = (r->>'promoter_id')::uuid and role = 'promoter');
      v_promoter := coalesce(v_given,
                             (select promoter_id from public.leads where id = v_lead));
      v_name     := coalesce(nullif(btrim(r->>'holder_name'), ''), (select name from public.leads where id = v_lead),
                             'Tomador da apólice ' || (r->>'policy_number'));

      -- Cliente: o indicado (se visível nesta mediadora), o do mesmo NIF, ou um criado nesta carga com o mesmo nome.
      v_client := (select id from public.clients where id = (r->>'client_id')::uuid);
      if v_client is null and v_nif is not null then
        v_client := (select id from public.clients where tenant_id = public.current_tenant_id() and nif = v_nif order by created_at limit 1);
      end if;
      if v_client is null and v_nif is null then
        v_client := (select id from public.clients where id = any(v_created) and lower(name) = lower(v_name) limit 1);
      end if;
      if v_client is null then
        insert into public.clients (name, nif, phone, email, promoter_id, notes)
        values (v_name, v_nif, coalesce(v_phone, (select whatsapp from public.leads where id = v_lead)), v_email, v_promoter,
                'Criado pelo batimento da lista ' || (p_upload->>'period') || '.')
        returning id into v_client;
        v_created := v_created || v_client;
        v_clients := v_clients + 1;
      else
        update public.clients
           set nif   = coalesce(nif, v_nif),
               phone = coalesce(phone, v_phone),
               email = coalesce(email, v_email)
         where id = v_client;
        if v_client = any(v_created) then v_given := v_promoter; end if;

        -- Um cliente que já existe continua com quem está: a apólice nova é que fica com o
        -- promotor indicado. Só um cliente sem promotor e sem apólices passa para ele.
        v_current := (select promoter_id from public.clients where id = v_client);
        if v_given is not null and v_current is null
           and not exists (select 1 from public.policies where client_id = v_client) then
          update public.clients set promoter_id = v_given where id = v_client;
        elsif r ? 'promoter_id' and v_given is null and v_current is not null and v_client = any(v_created) then
          -- Cliente criado nesta lista e afinal partilhado com a Direção: fica com a Direção.
          update public.policies set promoter_id = coalesce(promoter_id, v_current) where client_id = v_client;
          update public.clients set promoter_id = null where id = v_client;
        end if;
      end if;
      v_current := (select promoter_id from public.clients where id = v_client);
      if v_current = v_given then
        v_given := null;  -- já é o promotor do cliente: a apólice segue-o
      end if;

      -- Apólice: reativa a que já exista com o mesmo número nesta seguradora; senão cria.
      v_line := coalesce(nullif(btrim(r->>'line'), ''), 'Não indicado');
      update public.policies
         set client_id = v_client, active = true,
             promoter_id = case when r ? 'promoter_id' then v_given else promoter_id end,
             line = coalesce(nullif(btrim(r->>'line'), ''), line),
             insured_object = coalesce(v_obj, insured_object),
             renewal_month = coalesce(v_renewal, renewal_month),
             annual_premium = greatest(coalesce((r->>'premium')::numeric, 0), 0)
       where tenant_id = public.current_tenant_id() and insurer_id = v_insurer and policy_number = r->>'policy_number'
      returning id into v_policy;
      if v_policy is null then
        insert into public.policies (client_id, promoter_id, policy_number, insurer_id, line, insured_object, renewal_month, annual_premium)
        values (v_client, v_given, r->>'policy_number', v_insurer, v_line, v_obj, coalesce(v_renewal, v_month),
                greatest(coalesce((r->>'premium')::numeric, 0), 0))
        returning id into v_policy;
      end if;
      v_policies := v_policies + 1;

      if v_lead is not null then
        update public.leads set client_id = coalesce(client_id, v_client) where id = v_lead;
      end if;
    end if;

    insert into public.insurer_upload_rows (upload_id, policy_number, nif, holder_name, line, premium, policy_id, status,
                                            insured_object, renewal_month, phone, email, commission)
    values (v_id, r->>'policy_number', r->>'nif', r->>'holder_name', r->>'line',
            coalesce((r->>'premium')::numeric, 0),
            coalesce(v_policy, (r->>'policy_id')::uuid), r->>'status',
            v_obj, v_renewal, v_phone, v_email, nullif(r->>'commission', '')::numeric);
  end loop;

  update public.leads
     set stage = 'confirmado'
   where id = any(coalesce(p_leads, '{}'::uuid[])) and stage = 'fechado_aguardando';

  update public.insurer_uploads
     set summary = summary || jsonb_build_object('clientes_criados', v_clients, 'apolices_criadas', v_policies)
   where id = v_id;

  return v_id;
end $$;
-- Faturação de cada lista validada por ramo (Visão geral). O ramo vem da apólice da
-- carteira quando a linha está ligada a uma; senão, o que veio na lista.
-- security_invoker: o RLS de insurer_upload_rows (só Direção) aplica-se a quem consulta.
create or replace view public.insurer_upload_lines with (security_invoker = true) as
select r.upload_id,
       coalesce(p.line, nullif(btrim(r.line), ''), 'Não indicado') as line,
       sum(r.premium)::numeric(14,2) as total
  from public.insurer_upload_rows r
  left join public.policies p on p.id = r.policy_id
 where r.status <> 'em_falta'
 group by r.upload_id, 2;
revoke all on public.insurer_upload_lines from anon;
grant select on public.insurer_upload_lines to authenticated;

revoke all on function public.validate_insurer_upload(jsonb, jsonb, jsonb, uuid[]) from public, anon;
grant execute on function public.validate_insurer_upload(jsonb, jsonb, jsonb, uuid[]) to authenticated;

-- -----------------------------------------------------------------------------
-- 5d. Acesso da app (Data API). Os projetos Supabase novos já não expõem as
--     tabelas automaticamente: é preciso dar privilégios ao papel authenticated.
--     O RLS continua a decidir que linhas cada pessoa vê. anon não tem acesso.
--     activation_codes fica de fora (só através das funções).
-- -----------------------------------------------------------------------------
grant usage on schema public to authenticated;
grant select, insert, update, delete on
  public.tenants, public.profiles, public.insurers, public.clients, public.policies,
  public.leads, public.timesheet_confirmations, public.claims, public.claim_notes,
  public.pending_members, public.insurer_column_maps, public.insurer_uploads, public.insurer_upload_rows
  to authenticated;
revoke all on public.activation_codes from anon, authenticated;

-- -----------------------------------------------------------------------------
-- 5e. Painel Impact Force (dono da plataforma)
--  Só quem estiver em platform_admins entra no painel: gera códigos de ativação,
--  vê as mediadoras e ajusta o limite de promotores. Nenhuma conta de uma
--  mediadora (Direção ou promotor) consegue ler esta tabela nem usar as funções.
--  Para te tornares dono (SQL Editor, uma vez):
--    insert into public.platform_admins (user_id)
--    select id from auth.users where email = 'o-teu-email' on conflict do nothing;
-- -----------------------------------------------------------------------------
-- (tabela criada na secção 3, porque as funções de RLS dependem dela)

create or replace function public.is_platform_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.platform_admins where user_id = auth.uid())
$$;
revoke all on function public.is_platform_admin() from public, anon;
grant execute on function public.is_platform_admin() to authenticated;

create or replace function public.platform_generate_code(p_plan jsonb, p_expires_at timestamptz default null)
returns text language plpgsql security definer set search_path = public, extensions as $$
declare
  v_slug text := lower(trim(coalesce(p_plan->>'slug', '')));
  v_max  int;
  m      jsonb;
begin
  if not public.is_platform_admin() then
    raise exception 'Apenas a Impact Force pode gerar códigos.' using errcode = 'insufficient_privilege';
  end if;
  if coalesce(trim(p_plan->>'tenant_name'), '') = '' then raise exception 'Indique o nome da mediadora.'; end if;
  if v_slug !~ '^[a-z0-9][a-z0-9-]{1,39}$' then
    raise exception 'Identificador inválido: use 2 a 40 letras minúsculas, números ou hífenes.';
  end if;
  if exists (select 1 from public.tenants where slug = v_slug)
     or exists (select 1 from public.activation_codes where redeemed_at is null and plan->>'slug' = v_slug) then
    raise exception 'Já existe uma mediadora ou um código por usar com o identificador "%".', v_slug;
  end if;
  v_max := coalesce((p_plan->>'max_promoters')::int, 30);
  if v_max < 1 or v_max > 500 then raise exception 'O limite de promotores tem de estar entre 1 e 500.'; end if;
  for m in select * from jsonb_array_elements(coalesce(p_plan->'members', '[]'::jsonb)) loop
    if coalesce(trim(m->>'full_name'), '') = '' then raise exception 'Todos os membros precisam de nome.'; end if;
    if coalesce(m->>'email', '') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Email inválido: %', coalesce(m->>'email', '(vazio)'); end if;
    if coalesce(m->>'role', 'promoter') not in ('promoter', 'admin') then raise exception 'Papel inválido: %', m->>'role'; end if;
  end loop;
  if (select count(*) from jsonb_array_elements(coalesce(p_plan->'members', '[]'::jsonb)) x where coalesce(x->>'role', 'promoter') = 'promoter') > v_max then
    raise exception 'Há mais promotores do que o limite do plano (%).', v_max;
  end if;
  return public.generate_activation_code(
    jsonb_set(jsonb_set(p_plan, '{slug}', to_jsonb(v_slug)), '{max_promoters}', to_jsonb(v_max)), p_expires_at);
end $$;

create or replace function public.platform_overview()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Apenas a Impact Force.' using errcode = 'insufficient_privilege';
  end if;
  return jsonb_build_object(
    'codes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'code', c.code, 'plan', c.plan, 'created_at', c.created_at, 'expires_at', c.expires_at,
        'redeemed_at', c.redeemed_at, 'tenant_id', c.tenant_id) order by c.created_at desc)
      from public.activation_codes c), '[]'::jsonb),
    'tenants', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id, 'name', t.name, 'slug', t.slug, 'max_promoters', t.max_promoters, 'created_at', t.created_at,
        'admins',    (select count(*) from public.profiles p where p.tenant_id = t.id and p.role = 'admin' and p.active),
        'promoters', (select count(*) from public.profiles p where p.tenant_id = t.id and p.role = 'promoter' and p.active),
        'pending',   (select count(*) from public.pending_members pm where pm.tenant_id = t.id),
        'clients',   (select count(*) from public.clients cl where cl.tenant_id = t.id)) order by t.created_at desc)
      from public.tenants t), '[]'::jsonb));
end $$;

create or replace function public.platform_revoke_code(p_code text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Apenas a Impact Force.' using errcode = 'insufficient_privilege';
  end if;
  delete from public.activation_codes where code = upper(trim(p_code)) and redeemed_at is null;
  if not found then raise exception 'Código inexistente ou já usado.'; end if;
end $$;

create or replace function public.platform_set_max_promoters(p_tenant uuid, p_max int)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Apenas a Impact Force.' using errcode = 'insufficient_privilege';
  end if;
  if p_max < 1 or p_max > 500 then raise exception 'O limite tem de estar entre 1 e 500.'; end if;
  if p_max < (select count(*) from public.profiles where tenant_id = p_tenant and role = 'promoter' and active)
           + (select count(*) from public.pending_members where tenant_id = p_tenant and role = 'promoter') then
    raise exception 'A mediadora já tem mais promotores ativos e convites do que %.', p_max;
  end if;
  update public.tenants set max_promoters = p_max where id = p_tenant;
end $$;

-- Abrir uma mediadora: o administrador do sistema passa a ver e fazer nela o mesmo que a
-- Direção, sem perfil nem lugar na equipa. null = fechar e voltar só ao painel.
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

-- O administrador do sistema ativa ele próprio um código, sem ficar com perfil na mediadora:
-- prepara e confere a carteira antes de a Direção entrar por convite.
create or replace function public.platform_activate_code(p_code text)
returns uuid language plpgsql security definer set search_path = public as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Apenas a Impact Force.' using errcode = 'insufficient_privilege';
  end if;
  return public.provision_tenant(p_code);
end $$;
revoke all on function public.platform_activate_code(text) from public, anon;
grant execute on function public.platform_activate_code(text) to authenticated;

revoke all on function public.platform_generate_code(jsonb, timestamptz) from public, anon;
revoke all on function public.platform_overview() from public, anon;
revoke all on function public.platform_revoke_code(text) from public, anon;
revoke all on function public.platform_set_max_promoters(uuid, int) from public, anon;
grant execute on function public.platform_generate_code(jsonb, timestamptz), public.platform_overview(),
  public.platform_revoke_code(text), public.platform_set_max_promoters(uuid, int) to authenticated;

-- -----------------------------------------------------------------------------
-- 5f. Anular clientes e apólices + documentos anexados
-- -----------------------------------------------------------------------------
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

-- -----------------------------------------------------------------------------
-- 6. Realtime (sincronização Desktop ↔ App Móvel). RLS aplica-se também aqui.
-- -----------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['clients', 'policies', 'leads', 'timesheet_confirmations', 'profiles', 'claims', 'claim_notes', 'pending_members', 'insurer_uploads', 'documents'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null;
             when undefined_object then null;  -- publicação inexistente fora do Supabase
    end;
  end loop;
end $$;

-- -----------------------------------------------------------------------------
-- 7. Arranque de uma mediadora
--    Já não se cria a mediadora à mão: gerar um código de ativação (secção 5b)
--    e entregá-lo ao cliente. Exemplo do piloto (executar no SQL Editor):
--
--    select public.generate_activation_code('{
--      "tenant_name": "More Segurgal — Sociedade Mediação de Seguros",
--      "slug": "segurgal", "max_promoters": 30,
--      "members": [{"full_name": "Luiz", "email": "<email do Luiz>", "role": "promoter"}]
--    }'::jsonb);
-- -----------------------------------------------------------------------------
