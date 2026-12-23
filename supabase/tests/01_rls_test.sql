\set ON_ERROR_STOP 1
-- mediadoras de teste
insert into tenants (name, slug, max_promoters) values ('More Segurgal', 'segurgal', 30);
insert into insurers (tenant_id, name) select id, 'Fidelidade' from tenants where slug='segurgal';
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
  assert (select count(*) from profiles) = 1, 'P1 só lê o próprio perfil';
  assert (select count(*) from team_names()) = 3, 'P1 ve os nomes da equipa da mediadora (3)';
  assert (select count(*) from tenants) = 1;
  raise notice 'OK isolamento promotor';
end $$;
-- P1 não apaga clientes nem apólices, mesmo os seus (só a Direção)
delete from policies;
delete from clients;
do $$ begin
  assert (select count(*) from clients) = 1 and (select count(*) from policies) = 1 and (select count(*) from claims) = 1, 'promotor apagou carteira';
  raise notice 'OK promotor não apaga clientes nem apólices';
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
-- P1 não abre nem edita sinistros (só a Direção); acompanha em leitura
do $$ begin
  insert into claims (client_id, process_number) values ('10000000-0000-0000-0000-000000000001', 'SIN-003');
  raise exception 'FAIL promotor abriu sinistro';
exception when insufficient_privilege then raise notice 'OK promotor não abre sinistros'; end $$;
update claims set description = 'alterado pelo promotor' where process_number = 'SIN-001';
do $$ begin assert (select description from claims where process_number='SIN-001') is distinct from 'alterado pelo promotor', 'promotor editou sinistro'; raise notice 'OK promotor não edita sinistros'; end $$;
-- P1 não muda a sua própria % de comissão
do $$ begin
  update profiles set commission_rate = 0.9 where id = 'b0000000-0000-0000-0000-000000000001';
  raise exception 'FAIL promotor mudou comissão';
exception when raise_exception then
  if sqlerrm like 'FAIL%' then raise; end if; raise notice 'OK promotor não muda comissão'; end $$;
-- lead final stage clears follow-up
update leads set stage='confirmado';
do $$ begin assert (select follow_up_date from leads limit 1) is null and (select confirmed_at from leads limit 1) is not null; raise notice 'OK etapa final'; end $$;

-- Admin
set request.jwt.claim.sub = 'a0000000-0000-0000-0000-000000000001';
-- Direção abre sinistro sem nº de processo
insert into claims (client_id) values ('10000000-0000-0000-0000-000000000001');
insert into claims (client_id, process_number) values ('10000000-0000-0000-0000-000000000001', 'SIN-003');
update profiles set commission_rate = 0.4 where id = 'b0000000-0000-0000-0000-000000000001';
do $$ begin assert (select commission_rate from profiles where id='b0000000-0000-0000-0000-000000000001') = 0.4; raise notice 'OK Direção define comissão'; end $$;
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

-- ===================== Ativação por código e convites =====================
insert into auth.users (id, email) values
  ('d0000000-0000-0000-0000-000000000001', 'dono@nova.pt'),
  ('d0000000-0000-0000-0000-000000000002', 'luiz@nova.pt'),
  ('d0000000-0000-0000-0000-000000000003', 'intruso@x.pt');
select set_config('test.code', public.generate_activation_code('{"tenant_name":"Nova Mediadora","slug":"nova","max_promoters":2,"members":[{"full_name":"Luiz","email":"Luiz@Nova.pt","role":"promoter"}]}'::jsonb), false);
do $$ begin assert current_setting('test.code') ~ '^LSG-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$'; raise notice 'OK código gerado %', current_setting('test.code'); end $$;

set role authenticated;
-- sem acesso direto à tabela de códigos
set request.jwt.claim.sub = 'd0000000-0000-0000-0000-000000000003';
do $$ begin
  perform count(*) from activation_codes;
  raise exception 'FAIL códigos legíveis';
exception when insufficient_privilege then raise notice 'OK códigos inacessíveis'; end $$;
do $$ begin
  perform public.generate_activation_code('{"tenant_name":"x","slug":"x"}'::jsonb);
  raise exception 'FAIL authenticated gerou código';
exception when insufficient_privilege then raise notice 'OK só a Impact Force gera códigos'; end $$;
do $$ begin
  perform public.redeem_activation_code('LSG-AAAA-BBBB-CCCC', 'X');
  raise exception 'FAIL código inválido aceite';
exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'OK código inválido: %', sqlerrm; end $$;
-- Luiz não consegue aceitar antes da ativação
set request.jwt.claim.sub = 'd0000000-0000-0000-0000-000000000002';
do $$ begin
  perform public.accept_invite();
  raise exception 'FAIL convite inexistente aceite';
exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'OK sem convite ainda'; end $$;
-- Luiz não pode ativar como Direção com o email reservado para o convite dele
do $$ begin
  perform public.redeem_activation_code(current_setting('test.code'), 'Luiz');
  raise exception 'FAIL Direção com email de membro';
exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'OK email do membro reservado: %', sqlerrm; end $$;
-- Dono ativa
set request.jwt.claim.sub = 'd0000000-0000-0000-0000-000000000001';
select public.redeem_activation_code(lower(current_setting('test.code')), 'Ana Dona');
do $$ begin
  assert public.is_admin(), 'dono é Direção';
  assert (select name from tenants) = 'Nova Mediadora';
  assert (select max_promoters from tenants) = 2;
  assert (select count(*) from insurers) = 10;
  assert (select count(*) from pending_members) = 1 and (select email from pending_members) = 'luiz@nova.pt';
  assert (select count(*) from clients) = 0, 'mediadora nova sem dados de outras';
  raise notice 'OK ativação cria mediadora, Direção, seguradoras e convite do Luiz';
end $$;
-- código não reutilizável
set request.jwt.claim.sub = 'd0000000-0000-0000-0000-000000000003';
do $$ begin
  perform public.redeem_activation_code(current_setting('test.code'), 'Intruso');
  raise exception 'FAIL código reutilizado';
exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'OK código usado uma vez: %', sqlerrm; end $$;
-- intruso não aceita convite do Luiz
do $$ begin
  perform public.accept_invite();
  raise exception 'FAIL intruso aceitou';
exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'OK convite só para o email certo'; end $$;
-- Luiz aceita
set request.jwt.claim.sub = 'd0000000-0000-0000-0000-000000000002';
select public.accept_invite();
do $$ begin
  assert (select role from profiles where id = 'd0000000-0000-0000-0000-000000000002') = 'promoter';
  assert (select count(*) from pending_members) = 0;
  raise notice 'OK Luiz entrou como promotor';
end $$;
-- Dono convida mais um (limite 2: Luiz + 1)
set request.jwt.claim.sub = 'd0000000-0000-0000-0000-000000000001';
insert into pending_members (email, full_name) values ('rui@nova.pt', 'Rui');
do $$ begin
  insert into pending_members (email, full_name) values ('sara@nova.pt', 'Sara');
  raise exception 'FAIL limite do plano';
exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'OK limite inclui convites: %', sqlerrm; end $$;
do $$ begin assert (select tenant_id from pending_members where email='rui@nova.pt') = public.current_tenant_id(); end $$;
-- promotor não vê nem cria convites
set request.jwt.claim.sub = 'd0000000-0000-0000-0000-000000000002';
do $$ begin assert (select count(*) from pending_members) = 0; raise notice 'OK promotor não vê convites'; end $$;
do $$ begin
  insert into pending_members (email, full_name) values ('x@nova.pt', 'X');
  raise exception 'FAIL promotor convidou';
exception when insufficient_privilege then raise notice 'OK promotor não convida'; end $$;
-- Direção da Segurgal não vê convites da Nova
set request.jwt.claim.sub = 'a0000000-0000-0000-0000-000000000001';
do $$ begin assert (select count(*) from pending_members) = 0; raise notice 'OK convites isolados por mediadora'; end $$;
reset role;

-- ===================== Batimento de listas =====================
insert into leads (tenant_id, promoter_id, name, stage, proposal_number, follow_up_date)
select tenant_id, promoter_id, 'Lead aguardando', 'fechado_aguardando', 'AP-NOVA-1', current_date + 5 from clients where name = 'Cliente P1';
set role authenticated;
set request.jwt.claim.sub = 'a0000000-0000-0000-0000-000000000001';
insert into insurer_column_maps (insurer_id, mapping)
select id, '{"policy_number":"Apólice","premium":"Prémio"}'::jsonb from insurers where name = 'Fidelidade' and tenant_id = public.current_tenant_id();
select public.validate_insurer_upload(
  jsonb_build_object('insurer_id', (select id from insurers where name='Fidelidade' and tenant_id = public.current_tenant_id()), 'period', '2026-12', 'file_name', 'fid.csv', 'total_premium', 220, 'previous_total', 100, 'summary', '{"coincide":1,"nova":1}'::jsonb),
  jsonb_build_array(
    jsonb_build_object('policy_number', 'AP-Cliente P1', 'premium', 120, 'status', 'coincide', 'policy_id', (select id from policies where policy_number = 'AP-Cliente P1')),
    jsonb_build_object('policy_number', 'AP-NOVA-1', 'premium', 100, 'status', 'nova')),
  jsonb_build_array(jsonb_build_object('policy_id', (select id from policies where policy_number = 'AP-Cliente P1'), 'annual_premium', 120)),
  array(select id from leads where name = 'Lead aguardando'));
do $$ begin
  assert (select count(*) from insurer_uploads) = 1, 'upload gravado';
  assert (select count(*) from insurer_upload_rows) = 2, 'linhas gravadas';
  assert (select annual_premium from policies where policy_number = 'AP-Cliente P1') = 120, 'prémio atualizado';
  assert (select stage from leads where name = 'Lead aguardando') = 'confirmado', 'lead confirmada';
  assert (select follow_up_date from leads where name = 'Lead aguardando') is null, 'follow-up limpo';
  assert (select tenant_id from insurer_uploads) = public.current_tenant_id(), 'tenant do upload';
  raise notice 'OK batimento validado: prémios, lead confirmada e carga gravada';
end $$;
-- recarregar o mesmo mês substitui
select public.validate_insurer_upload(
  jsonb_build_object('insurer_id', (select id from insurers where name='Fidelidade' and tenant_id = public.current_tenant_id()), 'period', '2026-12', 'file_name', 'fid2.csv', 'total_premium', 120),
  jsonb_build_array(jsonb_build_object('policy_number', 'AP-Cliente P1', 'premium', 120, 'status', 'coincide')), '[]'::jsonb, '{}'::uuid[]);
do $$ begin
  assert (select count(*) from insurer_uploads) = 1 and (select file_name from insurer_uploads) = 'fid2.csv', 'substituído';
  assert (select count(*) from insurer_upload_rows) = 1, 'linhas antigas apagadas';
  raise notice 'OK mesmo mês substitui a carga anterior';
end $$;
-- clientes e apólices novas: cria cliente (agrupado por NIF), apólice, liga a lead e completa a coincidente
insert into leads (tenant_id, promoter_id, name, stage, proposal_number, nif)
select tenant_id, 'b0000000-0000-0000-0000-000000000001', 'Lead nova empresa', 'fechado_aguardando', 'NV-2', '509999990' from clients where name = 'Cliente P1';
select public.validate_insurer_upload(
  jsonb_build_object('insurer_id', (select id from insurers where name='Fidelidade' and tenant_id = public.current_tenant_id()), 'period', '2027-03', 'file_name', 'fid3.csv', 'total_premium', 700),
  jsonb_build_array(
    jsonb_build_object('policy_number', 'AP-Cliente P1', 'premium', 120, 'status', 'coincide', 'insured_object', 'AA-00-BB', 'renewal_month', 5, 'phone', '912000000',
                       'policy_id', (select id from policies where policy_number = 'AP-Cliente P1')),
    jsonb_build_object('policy_number', 'NV-1', 'premium', 300, 'status', 'nova', 'holder_name', 'Nova Empresa, Lda', 'nif', 'PT509999990', 'line', 'Automóvel', 'insured_object', 'ZZ-11-ZZ', 'phone', '934000000',
                       'lead_id', (select id from leads where name = 'Lead nova empresa')),
    jsonb_build_object('policy_number', 'NV-2', 'premium', 200, 'status', 'nova', 'holder_name', 'Nova Empresa Lda', 'nif', '509999990', 'renewal_month', 7),
    jsonb_build_object('policy_number', 'NV-3', 'premium', 80, 'status', 'nova', 'holder_name', 'Sem Nif', 'nif', '12'),
    jsonb_build_object('policy_number', 'NV-4', 'premium', 0, 'status', 'nova', 'holder_name', 'sem nif'),
    jsonb_build_object('policy_number', 'NV-5', 'premium', 100, 'status', 'nova', 'client_id', '10000000-0000-0000-0000-000000000002'),
    jsonb_build_object('policy_number', 'NV-6', 'premium', 100, 'status', 'nova', 'holder_name', 'Intruso', 'client_id', '10000000-0000-0000-0000-000000000003')),
  '[]'::jsonb, array(select id from leads where name = 'Lead nova empresa'));
do $$ declare v_client uuid; begin
  v_client := (select id from clients where nif = '509999990');
  assert (select count(*) from clients where nif = '509999990') = 1, 'um só cliente por NIF';
  assert (select name from clients where id = v_client) = 'Nova Empresa, Lda', 'nome do tomador';
  assert (select promoter_id from clients where id = v_client) = 'b0000000-0000-0000-0000-000000000001', 'promotor da lead';
  assert (select phone from clients where id = v_client) = '934000000', 'telemóvel';
  assert (select phone from clients where name = 'Intruso') is null, 'sem contacto';
  assert (select count(*) from policies where client_id = v_client) = 2, 'duas apólices novas no cliente';
  assert (select insured_object from policies where policy_number = 'NV-1') = 'ZZ-11-ZZ', 'matrícula';
  assert (select renewal_month from policies where policy_number = 'NV-1') = 3, 'mês da lista por omissão';
  assert (select renewal_month from policies where policy_number = 'NV-2') = 7, 'mês de renovação da lista';
  assert (select line from policies where policy_number = 'NV-2') = 'Não indicado', 'ramo por omissão';
  assert (select annual_premium from policies where policy_number = 'NV-1') = 300, 'prémio';
  assert (select client_id from leads where name = 'Lead nova empresa') = v_client, 'lead ligada ao cliente';
  assert (select count(*) from clients where lower(name) = 'sem nif') = 1, 'sem NIF agrupa pelo nome';
  assert (select nif from clients where name = 'Sem Nif') is null, 'NIF inválido fica vazio';
  assert (select client_id from policies where policy_number = 'NV-5') = '10000000-0000-0000-0000-000000000002', 'cliente existente';
  assert (select tenant_id from policies where policy_number = 'NV-6') = public.current_tenant_id(), 'apólice na própria mediadora';
  assert (select client_id from policies where policy_number = 'NV-6') <> '10000000-0000-0000-0000-000000000003', 'não usa cliente de outra mediadora';
  assert (select insured_object from policies where policy_number = 'AP-Cliente P1') = 'AA-00-BB', 'coincidente completada';
  assert (select renewal_month from policies where policy_number = 'AP-Cliente P1') = 5, 'renovação atualizada';
  assert (select phone from clients where id = '10000000-0000-0000-0000-000000000001') = '912000000', 'contacto completado';
  assert (select count(*) from insurer_upload_rows where status = 'nova' and policy_id is null) = 0, 'linhas novas ligadas à apólice';
  assert (select (summary->>'clientes_criados')::int from insurer_uploads where period = '2027-03') = 3, 'resumo clientes';
  assert (select (summary->>'apolices_criadas')::int from insurer_uploads where period = '2027-03') = 6, 'resumo apólices';
  raise notice 'OK batimento cria clientes e apólices novas';
end $$;
-- repetir a carga não duplica (as apólices já existem) e create_new=false não cria nada
select public.validate_insurer_upload(
  jsonb_build_object('insurer_id', (select id from insurers where name='Fidelidade' and tenant_id = public.current_tenant_id()), 'period', '2027-03', 'file_name', 'fid3.csv'),
  jsonb_build_array(jsonb_build_object('policy_number', 'NV-1', 'premium', 310, 'status', 'nova', 'holder_name', 'Nova Empresa, Lda', 'nif', '509999990')), '[]'::jsonb, '{}'::uuid[]);
select public.validate_insurer_upload(
  jsonb_build_object('insurer_id', (select id from insurers where name='Fidelidade' and tenant_id = public.current_tenant_id()), 'period', '2027-04', 'create_new', false),
  jsonb_build_array(jsonb_build_object('policy_number', 'NV-99', 'premium', 10, 'status', 'nova', 'holder_name', 'Não criar')), '[]'::jsonb, '{}'::uuid[]);
do $$ begin
  assert (select count(*) from policies where policy_number = 'NV-1') = 1 and (select annual_premium from policies where policy_number = 'NV-1') = 310, 'sem duplicar';
  assert (select line from policies where policy_number = 'NV-1') = 'Automóvel', 'ramo mantido sem coluna de ramo';
  assert (select count(*) from clients where nif = '509999990') = 1, 'cliente não duplicado';
  assert not exists (select 1 from clients where name = 'Não criar') and not exists (select 1 from policies where policy_number = 'NV-99'), 'create_new=false';
  raise notice 'OK batimento repetido não duplica';
end $$;
-- o promotor da lead vê o cliente novo; outra mediadora não
set request.jwt.claim.sub = 'b0000000-0000-0000-0000-000000000001';
do $$ begin
  assert (select count(*) from clients where nif = '509999990') = 1 and (select count(*) from policies where policy_number in ('NV-1','NV-2')) = 2;
  raise notice 'OK promotor da lead vê o cliente criado pelo batimento';
end $$;
set request.jwt.claim.sub = 'd0000000-0000-0000-0000-000000000001';
do $$ begin assert (select count(*) from clients where nif = '509999990') = 0; raise notice 'OK outra mediadora não vê'; end $$;
-- promotor não vê nem valida
set request.jwt.claim.sub = 'b0000000-0000-0000-0000-000000000001';
do $$ begin
  assert (select count(*) from insurer_uploads) = 0 and (select count(*) from insurer_upload_rows) = 0 and (select count(*) from insurer_column_maps) = 0;
  raise notice 'OK promotor não vê o batimento';
end $$;
do $$ begin
  perform public.validate_insurer_upload('{"period":"2026-11"}'::jsonb, '[]'::jsonb, '[]'::jsonb, '{}'::uuid[]);
  raise exception 'FAIL promotor validou';
exception when insufficient_privilege then raise notice 'OK promotor não valida batimento'; end $$;
-- outra mediadora não vê
set request.jwt.claim.sub = 'd0000000-0000-0000-0000-000000000001';
do $$ begin assert (select count(*) from insurer_uploads) = 0; raise notice 'OK batimento isolado por mediadora'; end $$;
reset role;

-- ===================== Painel Impact Force (dono da plataforma) =====================
insert into auth.users values ('e0000000-0000-0000-0000-000000000001', 'dono@impactforce.pt');
insert into platform_admins (user_id) values ('e0000000-0000-0000-0000-000000000001');
select set_config('test.segurgal', (select id::text from tenants where slug = 'segurgal'), false);
select set_config('test.nova', (select tenant_id::text from pending_members where email = 'rui@nova.pt'), false);
set role authenticated;
-- Direção de uma mediadora não entra no painel
set request.jwt.claim.sub = 'a0000000-0000-0000-0000-000000000001';
do $$ begin assert not public.is_platform_admin(); raise notice 'OK Direção não é dona da plataforma'; end $$;
do $$ begin
  perform public.platform_overview();
  raise exception 'FAIL Direção viu o painel';
exception when insufficient_privilege then raise notice 'OK Direção não vê o painel'; end $$;
do $$ begin
  perform public.platform_generate_code('{"tenant_name":"X","slug":"xx"}'::jsonb);
  raise exception 'FAIL Direção gerou código';
exception when insufficient_privilege then raise notice 'OK Direção não gera códigos'; end $$;
do $$ begin
  perform count(*) from platform_admins;
  raise exception 'FAIL platform_admins legível';
exception when insufficient_privilege then raise notice 'OK lista de donos inacessível'; end $$;
do $$ begin
  insert into platform_admins (user_id) values ('a0000000-0000-0000-0000-000000000001');
  raise exception 'FAIL auto-promoção a dono';
exception when insufficient_privilege then raise notice 'OK ninguém se torna dono pela app'; end $$;
-- Dono
set request.jwt.claim.sub = 'e0000000-0000-0000-0000-000000000001';
do $$ declare c text; begin
  assert public.is_platform_admin();
  c := public.platform_generate_code('{"tenant_name":"Mediadora Beira, Lda","slug":"Beira-Seguros","max_promoters":5,"members":[{"full_name":"Ana","email":"ana@beira.pt"}]}'::jsonb);
  assert c ~ '^LSG-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$';
  perform set_config('test.code2', c, false);
  raise notice 'OK dono gera código %', c;
end $$;
do $$ begin
  perform public.platform_generate_code('{"tenant_name":"Outra","slug":"beira-seguros"}'::jsonb);
  raise exception 'FAIL slug duplicado';
exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'OK identificador único: %', sqlerrm; end $$;
do $$ begin
  perform public.platform_generate_code('{"tenant_name":"Outra","slug":"segurgal"}'::jsonb);
  raise exception 'FAIL slug de mediadora existente';
exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'OK não repete mediadora existente'; end $$;
do $$ begin
  perform public.platform_generate_code('{"tenant_name":"Outra","slug":"ok-slug","members":[{"full_name":"Z","email":"mau"}]}'::jsonb);
  raise exception 'FAIL email inválido';
exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'OK valida emails dos membros'; end $$;
do $$ declare o jsonb; begin
  o := public.platform_overview();
  assert jsonb_array_length(o->'codes') >= 2, 'códigos';
  assert jsonb_array_length(o->'tenants') >= 3, 'mediadoras';
  assert (select (t->>'promoters')::int from jsonb_array_elements(o->'tenants') t where t->>'slug' = 'segurgal') >= 1, 'contagem de promotores';
  assert (select c->'plan'->>'slug' from jsonb_array_elements(o->'codes') c where c->>'code' = current_setting('test.code2')) = 'beira-seguros';
  raise notice 'OK visão geral de códigos e mediadoras';
end $$;
-- sem mediadora aberta, o dono não lê dados de nenhuma
do $$ begin assert (select count(*) from clients) = 0 and (select count(*) from policies) = 0; raise notice 'OK dono não vê carteiras'; end $$;

-- ---------- Administrador do sistema abre uma mediadora ----------
select public.platform_open_tenant(current_setting('test.segurgal')::uuid);
do $$ declare v_up uuid; v_claim uuid; begin
  assert public.current_tenant_id() = current_setting('test.segurgal')::uuid and public.is_admin();
  assert (select count(*) from clients) > 1 and (select count(*) from tenants) = 1, 'vê a carteira da mediadora aberta';
  assert not exists (select 1 from clients where name = 'Cliente Outra'), 'não vê outra mediadora';
  assert not exists (select 1 from profiles where id = auth.uid()), 'não ocupa lugar na equipa';
  raise notice 'OK administrador vê só a mediadora aberta';

  insert into clients (id, name, promoter_id) values ('10000000-0000-0000-0000-0000000000e1', 'Cliente do administrador', 'b0000000-0000-0000-0000-000000000001');
  assert (select tenant_id from clients where id = '10000000-0000-0000-0000-0000000000e1') = current_setting('test.segurgal')::uuid;
  insert into policies (client_id, policy_number, line, renewal_month) values ('10000000-0000-0000-0000-0000000000e1', 'ADM-1', 'Auto', 1);
  insert into leads (name) values ('Lead do administrador');
  insert into timesheet_confirmations (client_id, period, status) values ('10000000-0000-0000-0000-0000000000e1', '2026-12', 'realizada');
  assert (select confirmed_at is not null and confirmed_by is null from timesheet_confirmations where client_id = '10000000-0000-0000-0000-0000000000e1');
  insert into claims (client_id) values ('10000000-0000-0000-0000-0000000000e1') returning id into v_claim;
  insert into claim_notes (claim_id, body) values (v_claim, 'nota do administrador');
  insert into pending_members (email, full_name) values ('convite.adm@exemplo.pt', 'Convite');
  delete from pending_members where email = 'convite.adm@exemplo.pt';
  update profiles set commission_rate = commission_rate where id = 'b0000000-0000-0000-0000-000000000001';
  v_up := public.validate_insurer_upload(jsonb_build_object('insurer_id', (select id from insurers where name = 'Fidelidade'), 'period', '2020-01', 'total_premium', 0), '[]'::jsonb, '[]'::jsonb, '{}'::uuid[]);
  assert (select validated_by is null from insurer_uploads where id = v_up);
  delete from insurer_uploads where id = v_up;
  delete from leads where name = 'Lead do administrador';
  delete from clients where id = '10000000-0000-0000-0000-0000000000e1';
  raise notice 'OK administrador faz o mesmo que a Direção';
end $$;
select public.platform_open_tenant(null);
do $$ begin assert (select count(*) from clients) = 0 and not public.is_admin(); raise notice 'OK ao fechar deixa de ver a carteira'; end $$;
do $$ begin
  perform public.platform_open_tenant('00000000-0000-0000-0000-0000000000ff');
  raise exception 'FAIL abriu mediadora inexistente';
exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'OK só abre mediadoras existentes'; end $$;
-- Direção e promotor não conseguem abrir mediadoras
set request.jwt.claim.sub = 'a0000000-0000-0000-0000-000000000001';
do $$ begin
  perform public.platform_open_tenant(current_setting('test.nova')::uuid);
  raise exception 'FAIL Direção abriu outra mediadora';
exception when insufficient_privilege then raise notice 'OK Direção não abre outras mediadoras'; end $$;
set request.jwt.claim.sub = 'b0000000-0000-0000-0000-000000000001';
do $$ begin
  perform public.platform_open_tenant(current_setting('test.nova')::uuid);
  raise exception 'FAIL promotor abriu mediadora';
exception when insufficient_privilege then raise notice 'OK promotor não abre mediadoras'; end $$;
set request.jwt.claim.sub = 'e0000000-0000-0000-0000-000000000001';
select public.platform_set_max_promoters(current_setting('test.segurgal')::uuid, 40);
do $$ begin
  -- a mediadora "nova" tem o Luiz ativo + o convite do Rui (2 lugares usados)
  perform public.platform_set_max_promoters(current_setting('test.nova')::uuid, 1);
  raise exception 'FAIL limite abaixo do usado';
exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'OK limite não desce abaixo do usado'; end $$;
select public.platform_revoke_code(current_setting('test.code2'));
do $$ begin
  perform public.platform_revoke_code(current_setting('test.code2'));
  raise exception 'FAIL revogou duas vezes';
exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'OK código revogado'; end $$;
reset role;
do $$ begin assert (select max_promoters from tenants where slug = 'segurgal') = 40; raise notice 'OK limite atualizado pelo dono'; end $$;

-- ===================== Administrador ativa um código e entrega depois =====================
insert into auth.users values ('f0000000-0000-0000-0000-000000000001', 'direcao@entrega.pt'), ('f0000000-0000-0000-0000-000000000002', 'promotor@entrega.pt');
set role authenticated;
set request.jwt.claim.sub = 'e0000000-0000-0000-0000-000000000001';
select set_config('test.code3', public.platform_generate_code('{"tenant_name":"Entrega","slug":"entrega","members":[{"full_name":"D","email":"direcao@entrega.pt","role":"admin"},{"full_name":"P","email":"promotor@entrega.pt","role":"promoter"}]}'::jsonb), false);
-- só o administrador do sistema; ninguém chama a função interna
set request.jwt.claim.sub = 'a0000000-0000-0000-0000-000000000001';
do $$ begin
  perform public.platform_activate_code(current_setting('test.code3'));
  raise exception 'FAIL Direção ativou pelo painel';
exception when insufficient_privilege then raise notice 'OK Direção não ativa pelo painel'; end $$;
do $$ begin
  perform public.provision_tenant(current_setting('test.code3'));
  raise exception 'FAIL função interna exposta';
exception when insufficient_privilege then raise notice 'OK função interna fechada'; end $$;
set request.jwt.claim.sub = 'e0000000-0000-0000-0000-000000000001';
do $$ declare v uuid; begin
  v := public.platform_activate_code(current_setting('test.code3'));
  perform set_config('test.entrega', v::text, false);
  assert not exists (select 1 from profiles where id = auth.uid()), 'administrador sem perfil';
  perform public.platform_open_tenant(v);
  assert (select count(*) from pending_members) = 2 and (select count(*) from insurers) = 10 and (select count(*) from profiles) = 0;
  insert into clients (name) values ('Cliente carregado antes da entrega');
  perform public.platform_open_tenant(null);
  raise notice 'OK administrador ativa e prepara sem entrar na equipa';
end $$;
do $$ begin
  perform public.platform_activate_code(current_setting('test.code3'));
  raise exception 'FAIL código usado duas vezes';
exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'OK código do painel é de uso único'; end $$;
set request.jwt.claim.sub = 'f0000000-0000-0000-0000-000000000001';
select public.accept_invite();
do $$ begin assert public.is_admin() and (select count(*) from clients) = 1; raise notice 'OK Direção convidada recebe a carteira preparada'; end $$;
set request.jwt.claim.sub = 'f0000000-0000-0000-0000-000000000002';
select public.accept_invite();
do $$ begin assert not public.is_admin() and (select count(*) from clients) = 0; raise notice 'OK promotor convidado não vê a carteira da Direção'; end $$;
set request.jwt.claim.sub = 'e0000000-0000-0000-0000-000000000001';
do $$ begin assert (select count(*) from clients) = 0; perform public.platform_open_tenant(current_setting('test.entrega')::uuid); assert (select count(*) from clients) = 1; perform public.platform_open_tenant(null); raise notice 'OK administrador continua a poder abrir após a entrega'; end $$;
reset role;

-- ===================== Comissionistas sem acesso à app =====================
reset request.jwt.claim.sub;
insert into auth.users (id, email) values ('d0000000-0000-0000-0000-0000000000c1', 'conta@livre.pt');
do $$ begin
  insert into profiles (id, tenant_id, full_name) select gen_random_uuid(), id, 'Sem conta' from tenants where slug = 'segurgal';
  raise exception 'FAIL perfil com acesso sem conta';
exception when foreign_key_violation then raise notice 'OK quem tem acesso à app precisa de conta'; end $$;
set role authenticated;
set request.jwt.claim.sub = 'a0000000-0000-0000-0000-000000000001';
insert into profiles (tenant_id, role, full_name, commission_rate, app_access) select id, 'promoter', 'Comissionista', 0.4, false from tenants;
update clients set promoter_id = (select id from profiles where full_name = 'Comissionista') where name = 'Cliente P2';
insert into clients (id, name, promoter_id) values ('10000000-0000-0000-0000-0000000000c1', 'Partilhado', 'b0000000-0000-0000-0000-000000000001');
insert into policies (client_id, policy_number, line, renewal_month, promoter_id) select '10000000-0000-0000-0000-0000000000c1', 'COM-1', 'Auto', 1, id from profiles where full_name = 'Comissionista';
update profiles set commission_rate = 0.45 where full_name = 'Comissionista';
do $$ begin
  assert (select commission_rate = 0.45 and account_id is null from profiles where full_name = 'Comissionista'), 'percentagem editável';
  assert (select promoter_id is not null from policies where policy_number = 'COM-1'), 'Direção indica o comissionista da apólice';
  raise notice 'OK Direção cria comissionista sem conta';
end $$;
do $$ begin
  insert into profiles (id, tenant_id, full_name, app_access) select 'd0000000-0000-0000-0000-0000000000c1', id, 'Conta alheia', false from tenants;
  raise exception 'FAIL comissionista ligado a uma conta';
exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'OK comissionista não usa uma conta existente'; end $$;
do $$ begin
  update profiles set id = 'd0000000-0000-0000-0000-0000000000c1' where full_name = 'Comissionista';
  raise exception 'FAIL comissionista passou a ter conta';
exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'OK acesso à app não se altera'; end $$;
do $$ begin
  insert into profiles (tenant_id, role, full_name, app_access) select id, 'admin', 'Direção sem conta', false from tenants;
  raise exception 'FAIL Direção sem conta';
exception when check_violation then raise notice 'OK só promotores podem não ter acesso'; end $$;
-- o promotor do cliente vê a apólice mas não muda quem recebe a comissão, nem cria comissionistas
set request.jwt.claim.sub = 'b0000000-0000-0000-0000-000000000001';
update policies set promoter_id = 'b0000000-0000-0000-0000-000000000001' where policy_number = 'COM-1';
insert into policies (client_id, policy_number, line, renewal_month, promoter_id) values ('10000000-0000-0000-0000-0000000000c1', 'COM-2', 'Auto', 1, 'b0000000-0000-0000-0000-000000000002');
do $$ begin
  assert (select promoter_id <> auth.uid() from policies where policy_number = 'COM-1'), 'promotor não desvia a comissão';
  assert (select promoter_id is null from policies where policy_number = 'COM-2'), 'promotor não indica comissionista';
  raise notice 'OK comissão da apólice só muda pela Direção';
end $$;
do $$ begin
  insert into profiles (tenant_id, full_name, app_access) select id, 'Criado por promotor', false from tenants;
  raise exception 'FAIL promotor criou comissionista';
exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'OK promotor não cria comissionistas';
  when insufficient_privilege then raise notice 'OK promotor não cria comissionistas'; end $$;
-- receber a comissão de uma apólice não dá acesso a ela
reset role; reset request.jwt.claim.sub;
update policies set promoter_id = 'b0000000-0000-0000-0000-000000000002' where policy_number = 'COM-1';
set role authenticated;
set request.jwt.claim.sub = 'b0000000-0000-0000-0000-000000000002';
do $$ begin assert (select count(*) from policies where policy_number = 'COM-1') = 0; raise notice 'OK comissão da apólice não dá acesso'; end $$;
reset role; reset request.jwt.claim.sub;
delete from auth.users where id = 'b0000000-0000-0000-0000-000000000002';
do $$ begin assert not exists (select 1 from profiles where id = 'b0000000-0000-0000-0000-000000000002'); raise notice 'OK apagar a conta apaga o perfil'; end $$;

-- ===================== Apólices novas em clientes que já existem =====================
insert into profiles (id, tenant_id, role, full_name, app_access) select 'd0000000-0000-0000-0000-0000000000c9', id, 'promoter', 'Comissionista 2', false from tenants where slug = 'segurgal';
set role authenticated;
set request.jwt.claim.sub = 'a0000000-0000-0000-0000-000000000001';
insert into clients (id, name, promoter_id) values
  ('10000000-0000-0000-0000-0000000000d1', 'Da Direção', null),
  ('10000000-0000-0000-0000-0000000000d2', 'Do P1', 'b0000000-0000-0000-0000-000000000001'),
  ('10000000-0000-0000-0000-0000000000d3', 'Sem apólices', null);
insert into policies (client_id, policy_number, line, renewal_month) values
  ('10000000-0000-0000-0000-0000000000d1', 'PT-0', 'Auto', 1), ('10000000-0000-0000-0000-0000000000d2', 'PT-00', 'Auto', 1);
insert into policies (client_id, insurer_id, policy_number, line, renewal_month, active, promoter_id)
select '10000000-0000-0000-0000-0000000000d1', id, 'PT-6', 'Auto', 1, false, 'd0000000-0000-0000-0000-0000000000c9' from insurers where name = 'Fidelidade';
select public.validate_insurer_upload(
  jsonb_build_object('insurer_id', (select id from insurers where name = 'Fidelidade'), 'period', '2027-05', 'total_premium', 90),
  (select jsonb_agg(jsonb_build_object('policy_number', n, 'premium', 10, 'status', 'nova', 'holder_name', h, 'client_id', c, 'promoter_id', p) order by n) from (values
    ('PT-1', 'x', '10000000-0000-0000-0000-0000000000d1', 'd0000000-0000-0000-0000-0000000000c9'),
    ('PT-2', 'x', '10000000-0000-0000-0000-0000000000d1', null),
    ('PT-3', 'x', '10000000-0000-0000-0000-0000000000d2', 'd0000000-0000-0000-0000-0000000000c9'),
    ('PT-4', 'x', '10000000-0000-0000-0000-0000000000d2', 'b0000000-0000-0000-0000-000000000001'),
    ('PT-5', 'x', '10000000-0000-0000-0000-0000000000d3', 'd0000000-0000-0000-0000-0000000000c9'),
    ('PT-7', 'Novo partilhado', null, 'd0000000-0000-0000-0000-0000000000c9'),
    ('PT-8', 'Novo partilhado', null, null),
    ('PT-9', 'Novo inteiro', null, 'd0000000-0000-0000-0000-0000000000c9')) as x(n, h, c, p))
  || jsonb_build_array(jsonb_build_object('policy_number', 'PT-6', 'premium', 10, 'status', 'nova', 'client_id', '10000000-0000-0000-0000-0000000000d1')),
  '[]'::jsonb, '{}'::uuid[]);
do $$ declare com constant uuid := 'd0000000-0000-0000-0000-0000000000c9'; begin
  assert (select promoter_id is null from clients where name = 'Da Direção'), 'cliente da Direção não muda';
  assert (select promoter_id from policies where policy_number = 'PT-1') = com, 'só a apólice nova fica com o comissionista';
  assert (select bool_and(promoter_id is null) from policies where policy_number in ('PT-0', 'PT-2')), 'as outras ficam com a Direção';
  assert (select promoter_id from clients where name = 'Do P1') = 'b0000000-0000-0000-0000-000000000001', 'cliente de um promotor não muda';
  assert (select promoter_id from policies where policy_number = 'PT-3') = com and (select promoter_id is null from policies where policy_number = 'PT-4'), 'apólice segue o cliente quando é o mesmo promotor';
  assert (select promoter_id from clients where name = 'Sem apólices') = com, 'cliente livre e sem apólices passa para o promotor';
  assert (select promoter_id = com and active from policies where policy_number = 'PT-6'), 'apólice que volta mantém o comissionista';
  assert (select promoter_id is null from clients where name = 'Novo partilhado') and (select promoter_id from policies where policy_number = 'PT-7') = com
     and (select promoter_id is null from policies where policy_number = 'PT-8'), 'cliente novo partilhado com a Direção';
  assert (select promoter_id from clients where name = 'Novo inteiro') = com, 'cliente novo de um só promotor';
  raise notice 'OK apólice nova não muda o promotor do cliente';
end $$;
reset role;

-- ===================== Faturação mensal por ramo (vista) =====================
set role authenticated;
set request.jwt.claim.sub = 'a0000000-0000-0000-0000-000000000001';
do $$ begin
  assert (select count(*) from insurer_upload_lines) > 0, 'Direção vê os totais por ramo';
  assert (select total from insurer_upload_lines l join insurer_uploads u on u.id = l.upload_id where u.period = '2027-03' and l.line = 'Automóvel') = 310, 'ramo vem da apólice';
  raise notice 'OK vista de faturação por ramo';
end $$;
set request.jwt.claim.sub = 'b0000000-0000-0000-0000-000000000001';
do $$ begin assert (select count(*) from insurer_upload_lines) = 0; raise notice 'OK promotor não vê a faturação das listas'; end $$;
reset role;

-- ===================== Clientes reservados para um promotor convidado =====================
reset request.jwt.claim.sub;
insert into auth.users (id, email) values ('d0000000-0000-0000-0000-0000000000f1', 'Reserva@Exemplo.pt');
insert into pending_members (tenant_id, email, full_name) select id, 'reserva@exemplo.pt', 'Reserva' from tenants where slug = 'segurgal';
insert into clients (tenant_id, name, reserved_email, promoter_id)
select t.id, x.name, 'reserva@exemplo.pt', x.promoter from tenants t
 cross join (values ('Reservado livre', null::uuid), ('Reservado já atribuído', 'b0000000-0000-0000-0000-000000000001'::uuid)) as x(name, promoter)
 where t.slug = 'segurgal';
insert into clients (tenant_id, name, reserved_email) select id, 'Reservado noutra', 'reserva@exemplo.pt' from tenants where slug = 'outra';
set role authenticated;
set request.jwt.claim.sub = 'd0000000-0000-0000-0000-0000000000f1';
select public.accept_invite();
do $$ begin
  assert (select array_agg(name) from clients) = array['Reservado livre'], 'recebe só os reservados livres da sua mediadora';
end $$;
reset role;
do $$ begin
  assert (select promoter_id from clients where name = 'Reservado já atribuído') = 'b0000000-0000-0000-0000-000000000001', 'não substitui promotor';
  assert (select promoter_id is null and reserved_email is not null from clients where name = 'Reservado noutra'), 'outra mediadora intacta';
  raise notice 'OK clientes reservados passam para o promotor convidado';
end $$;
