\set ON_ERROR_STOP 1
-- second tenant to check isolation
insert into tenants (name, slug, max_promoters) values ('Outra', 'outra', 1);
insert into auth.users values ('a0000000-0000-0000-0000-000000000001'),('b0000000-0000-0000-0000-000000000001'),('b0000000-0000-0000-0000-000000000002'),('c0000000-0000-0000-0000-000000000001'),('c0000000-0000-0000-0000-000000000002');
insert into profiles (id, tenant_id, role, full_name) select 'a0000000-0000-0000-0000-000000000001', id, 'admin', 'Admin' from tenants where slug='segurgal';
insert into profiles (id, tenant_id, role, full_name) select 'b0000000-0000-0000-0000-000000000001', id, 'promoter', 'P1' from tenants where slug='segurgal';
insert into profiles (id, tenant_id, role, full_name) select 'b0000000-0000-0000-0000-000000000002', id, 'promoter', 'P2' from tenants where slug='segurgal';
insert into profiles (id, tenant_id, role, full_name) select 'c0000000-0000-0000-0000-000000000001', id, 'promoter', 'Outro P' from tenants where slug='outra';
-- limit check (outra has max 1)
do $$ begin
  insert into profiles (id, tenant_id, role, full_name) select 'c0000000-0000-0000-0000-000000000002', id, 'promoter', 'Excesso' from tenants where slug='outra';
  raise exception 'FAIL: limit not enforced';
exception when raise_exception then
  if sqlerrm like 'FAIL%' then raise; end if; raise notice 'OK limite promotores: %', sqlerrm;
end $$;

insert into clients (id, tenant_id, promoter_id, name, requires_timesheet) select '10000000-0000-0000-0000-000000000001', id, 'b0000000-0000-0000-0000-000000000001', 'Cliente P1', true from tenants where slug='segurgal';
insert into clients (id, tenant_id, promoter_id, name) select '10000000-0000-0000-0000-000000000002', id, 'b0000000-0000-0000-0000-000000000002', 'Cliente P2' from tenants where slug='segurgal';
insert into clients (id, tenant_id, promoter_id, name) select '10000000-0000-0000-0000-000000000003', id, 'c0000000-0000-0000-0000-000000000001', 'Cliente Outra' from tenants where slug='outra';
insert into policies (tenant_id, client_id, policy_number, line, renewal_month, annual_premium) select tenant_id, id, 'AP-'||name, 'Auto', 1, 100 from clients;
insert into leads (tenant_id, promoter_id, name, stage, follow_up_date) select tenant_id, promoter_id, 'Lead '||name, 'novo', current_date from clients;

insert into claims (id, tenant_id, client_id, process_number, opened_at) select '20000000-0000-0000-0000-000000000001', tenant_id, id, 'SIN-001', current_date - 1 from clients where name='Cliente P1';
insert into claims (id, tenant_id, client_id, process_number) select '20000000-0000-0000-0000-000000000002', tenant_id, id, 'SIN-002' from clients where name='Cliente P2';
do $$ begin assert (select next_check_date from claims where process_number='SIN-001') = current_date + 2, 'aviso 3 dias apos abertura'; raise notice 'OK aviso inicial do sinistro'; end $$;

set role authenticated;
-- Promotor 1
set request.jwt.claim.sub = 'b0000000-0000-0000-0000-000000000001';
do $$ begin
  assert (select count(*) from clients) = 1, 'P1 deve ver 1 cliente';
  assert (select count(*) from policies) = 1, 'P1 deve ver 1 apolice';
  assert (select count(*) from leads) = 1, 'P1 deve ver 1 lead';
  assert (select count(*) from profiles) = 3, 'P1 ve a equipa da mediadora (3)';
  assert (select count(*) from tenants) = 1;
  raise notice 'OK isolamento promotor';
end $$;
-- P1 tries to create client for P2 -> forced to self
insert into clients (name, promoter_id) values ('Novo do P1', 'b0000000-0000-0000-0000-000000000002');
do $$ begin assert (select promoter_id from clients where name='Novo do P1') = 'b0000000-0000-0000-0000-000000000001'; raise notice 'OK promoter_id forçado'; end $$;
-- P1 cannot update P2 client (0 rows)
update clients set name='hack' where id='10000000-0000-0000-0000-000000000002';
-- P1 cannot add policy to P2's client
do $$ begin
  insert into policies (client_id, policy_number, line, renewal_month) values ('10000000-0000-0000-0000-000000000002', 'X', 'Auto', 1);
  raise exception 'FAIL policy on foreign client';
exception when insufficient_privilege then raise notice 'OK apólice em cliente alheio bloqueada'; end $$;
-- P1 cannot promote self
do $$ begin
  update profiles set role='admin' where id='b0000000-0000-0000-0000-000000000001';
  raise exception 'FAIL self promote';
exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'OK auto-promoção bloqueada'; end $$;
-- timesheet stamping
insert into timesheet_confirmations (client_id, period, status) values ('10000000-0000-0000-0000-000000000001', '2026-12', 'realizada');
do $$ begin
  assert (select confirmed_by from timesheet_confirmations) = 'b0000000-0000-0000-0000-000000000001';
  assert (select confirmed_at from timesheet_confirmations) is not null;
  raise notice 'OK carimbo folha de ponto'; end $$;
update timesheet_confirmations set status='pendente';
do $$ begin assert (select confirmed_at from timesheet_confirmations) is null; end $$;
-- sinistros: P1 vê só o seu e não pode escrever notas
do $$ begin assert (select count(*) from claims) = 1, 'P1 ve 1 sinistro'; raise notice 'OK isolamento sinistros'; end $$;
do $$ begin
  insert into claim_notes (claim_id, body) values ('20000000-0000-0000-0000-000000000001', 'nota do promotor');
  raise exception 'FAIL promotor escreveu nota';
exception when insufficient_privilege then raise notice 'OK promotor não escreve notas'; end $$;
-- P1 pode abrir sinistro para o seu cliente
insert into claims (client_id, process_number) values ('10000000-0000-0000-0000-000000000001', 'SIN-003');
-- lead final stage clears follow-up
update leads set stage='confirmado';
do $$ begin assert (select follow_up_date from leads limit 1) is null and (select confirmed_at from leads limit 1) is not null; raise notice 'OK etapa final'; end $$;

-- Admin
set request.jwt.claim.sub = 'a0000000-0000-0000-0000-000000000001';
do $$ begin
  assert (select count(*) from clients) = 3, 'admin ve 3 clientes da mediadora';
  assert not exists (select 1 from clients where name='Cliente Outra'), 'admin nao ve outra mediadora';
  assert not exists (select 1 from clients where name='hack');
  raise notice 'OK admin vê toda a mediadora e só ela';
end $$;
-- admin escreve nota → reagenda +3 dias e passa a em_curso
insert into claim_notes (claim_id, body) values ('20000000-0000-0000-0000-000000000001', 'Peritagem marcada');
do $$ begin
  assert (select next_check_date from claims where process_number='SIN-001') = current_date + 3;
  assert (select status from claims where process_number='SIN-001') = 'em_curso';
  assert (select author_id from claim_notes limit 1) = 'a0000000-0000-0000-0000-000000000001';
  raise notice 'OK nota da Direção reagenda aviso'; end $$;
update claims set status='encerrado' where process_number='SIN-001';
do $$ begin assert (select next_check_date from claims where process_number='SIN-001') is null; raise notice 'OK sinistro encerrado sem aviso'; end $$;
update profiles set active=false where id='b0000000-0000-0000-0000-000000000002';
-- deactivated promoter loses access
set request.jwt.claim.sub = 'b0000000-0000-0000-0000-000000000002';
do $$ begin assert (select count(*) from clients) = 0, 'inativo nao ve nada'; raise notice 'OK promotor inativo sem acesso'; end $$;
-- P1 lê a nota da Direção no seu sinistro
set request.jwt.claim.sub = 'b0000000-0000-0000-0000-000000000001';
do $$ begin assert (select count(*) from claim_notes) = 1, 'P1 le a nota da direcao'; raise notice 'OK promotor lê observações'; end $$;
reset role;
