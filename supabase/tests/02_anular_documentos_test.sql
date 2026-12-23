\set ON_ERROR_STOP 1
-- Anular/reativar e documentos. Corre depois de 00 (stub) e schema.sql, numa base vazia (independente de 01).
insert into tenants (id, name, slug) values
  ('71000000-0000-0000-0000-000000000001', 'Mediadora A', 'med-a'), ('71000000-0000-0000-0000-000000000002', 'Mediadora B', 'med-b');
insert into auth.users (id, email) values
  ('72000000-0000-0000-0000-00000000000a', 'dir-a@x.pt'), ('72000000-0000-0000-0000-000000000001', 'p1@x.pt'),
  ('72000000-0000-0000-0000-000000000002', 'p2@x.pt'), ('72000000-0000-0000-0000-00000000000b', 'dir-b@x.pt');
insert into profiles (id, tenant_id, role, full_name) values
  ('72000000-0000-0000-0000-00000000000a', '71000000-0000-0000-0000-000000000001', 'admin', 'Dir A'),
  ('72000000-0000-0000-0000-000000000001', '71000000-0000-0000-0000-000000000001', 'promoter', 'P1'),
  ('72000000-0000-0000-0000-000000000002', '71000000-0000-0000-0000-000000000001', 'promoter', 'P2'),
  ('72000000-0000-0000-0000-00000000000b', '71000000-0000-0000-0000-000000000002', 'admin', 'Dir B');
insert into clients (id, tenant_id, promoter_id, name) values
  ('73000000-0000-0000-0000-000000000001', '71000000-0000-0000-0000-000000000001', '72000000-0000-0000-0000-000000000001', 'C1'),
  ('73000000-0000-0000-0000-000000000002', '71000000-0000-0000-0000-000000000001', '72000000-0000-0000-0000-000000000002', 'C2');
insert into policies (id, tenant_id, client_id, policy_number, line, renewal_month, annual_premium) values
  ('74000000-0000-0000-0000-000000000001', '71000000-0000-0000-0000-000000000001', '73000000-0000-0000-0000-000000000001', 'A1', 'Auto', 1, 100),
  ('74000000-0000-0000-0000-000000000002', '71000000-0000-0000-0000-000000000001', '73000000-0000-0000-0000-000000000001', 'A2', 'Auto', 1, 100),
  ('74000000-0000-0000-0000-000000000003', '71000000-0000-0000-0000-000000000001', '73000000-0000-0000-0000-000000000002', 'A3', 'Auto', 1, 100);
insert into claims (id, tenant_id, client_id) values
  ('75000000-0000-0000-0000-000000000001', '71000000-0000-0000-0000-000000000001', '73000000-0000-0000-0000-000000000001');

-- Espera que o comando falhe com uma mensagem que contenha p_like.
create function pg_temp.must_fail(p_sql text, p_like text) returns void language plpgsql as $$
begin
  begin execute p_sql;
  exception when others then
    if sqlerrm not ilike '%' || p_like || '%' then raise exception 'erro inesperado: % (%)', sqlerrm, p_sql; end if;
    return;
  end;
  raise exception 'FAIL: devia ter sido recusado: %', p_sql;
end $$;

set role authenticated;
-- ---------- Promotor: edita, mas não anula ----------
set request.jwt.claim.sub = '72000000-0000-0000-0000-000000000001';
update policies set annual_premium = 150, insured_object = 'AA-00-AA' where policy_number = 'A1';
update clients set phone = '912345678' where name = 'C1';
select pg_temp.must_fail($q$update policies set active = false where policy_number = 'A1'$q$, 'Só a Direção');
select pg_temp.must_fail($q$update clients set active = false where name = 'C1'$q$, 'Só a Direção');
do $$ begin
  assert (select annual_premium = 150 and active from policies where policy_number = 'A1'), 'promotor edita a apólice';
  raise notice 'OK promotor edita mas não anula';
end $$;

-- ---------- Direção: anula e reativa ----------
set request.jwt.claim.sub = '72000000-0000-0000-0000-00000000000a';
update policies set active = false, cancel_reason = 'Vendeu o carro' where policy_number = 'A1';
do $$ begin
  assert (select not active and cancelled_at is not null and cancel_reason = 'Vendeu o carro' from policies where policy_number = 'A1');
  assert (select active from clients where name = 'C1'), 'anular uma apólice não anula o cliente';
end $$;
update clients set active = false where name = 'C1';
do $$ begin
  assert (select count(*) from policies where client_id = '73000000-0000-0000-0000-000000000001' and active) = 0, 'apólices do cliente anuladas';
  assert (select cancel_reason from policies where policy_number = 'A1') = 'Vendeu o carro', 'mantém o motivo da já anulada';
  assert (select active from policies where policy_number = 'A3'), 'outros clientes intactos';
end $$;
update policies set active = true where policy_number = 'A2';
do $$ begin
  assert (select active and cancelled_at is null from clients where name = 'C1'), 'apólice reativada reativa o cliente';
  assert (select not active from policies where policy_number = 'A1');
  raise notice 'OK Direção anula e reativa';
end $$;

-- ---------- Documentos ----------
-- P1 junta um ficheiro ao seu cliente
set request.jwt.claim.sub = '72000000-0000-0000-0000-000000000001';
\set c1 '71000000-0000-0000-0000-000000000001/73000000-0000-0000-0000-000000000001/'
insert into storage.objects (bucket_id, name) values ('documentos', :'c1' || '76000000-0000-0000-0000-000000000001.pdf');
insert into documents (client_id, policy_id, name, path) values ('73000000-0000-0000-0000-000000000001', '74000000-0000-0000-0000-000000000001', 'Apólice.pdf', :'c1' || '76000000-0000-0000-0000-000000000001.pdf');
do $$ begin
  assert (select uploaded_by = auth.uid() and tenant_id = '71000000-0000-0000-0000-000000000001' from documents);
  raise notice 'OK promotor junta documento ao seu cliente';
end $$;
-- ... mas não a um cliente de outro, a outra mediadora, com caminho trocado, a um sinistro ou a apólice alheia
select pg_temp.must_fail($q$insert into storage.objects (bucket_id, name) values ('documentos', '71000000-0000-0000-0000-000000000001/73000000-0000-0000-0000-000000000002/76000000-0000-0000-0000-000000000002.pdf')$q$, 'row-level security');
select pg_temp.must_fail($q$insert into storage.objects (bucket_id, name) values ('documentos', '71000000-0000-0000-0000-000000000002/73000000-0000-0000-0000-000000000001/76000000-0000-0000-0000-000000000002.pdf')$q$, 'row-level security');
select pg_temp.must_fail($q$insert into storage.objects (bucket_id, name) values ('documentos', 'solto.pdf')$q$, 'row-level security');
select pg_temp.must_fail($q$insert into documents (client_id, name, path) values ('73000000-0000-0000-0000-000000000002', 'x', '71000000-0000-0000-0000-000000000001/73000000-0000-0000-0000-000000000002/76000000-0000-0000-0000-000000000002.pdf')$q$, 'row-level security');
select pg_temp.must_fail($q$insert into documents (client_id, name, path) values ('73000000-0000-0000-0000-000000000001', 'x', '71000000-0000-0000-0000-000000000001/73000000-0000-0000-0000-000000000002/76000000-0000-0000-0000-000000000002.pdf')$q$, 'não pertence');
select pg_temp.must_fail($q$insert into documents (client_id, claim_id, name, path) values ('73000000-0000-0000-0000-000000000001', '75000000-0000-0000-0000-000000000001', 'x', '71000000-0000-0000-0000-000000000001/73000000-0000-0000-0000-000000000001/76000000-0000-0000-0000-000000000003.pdf')$q$, 'row-level security');
select pg_temp.must_fail($q$insert into documents (client_id, policy_id, name, path) values ('73000000-0000-0000-0000-000000000001', '74000000-0000-0000-0000-000000000003', 'x', '71000000-0000-0000-0000-000000000001/73000000-0000-0000-0000-000000000001/76000000-0000-0000-0000-000000000003.pdf')$q$, 'não é deste cliente');
select pg_temp.must_fail($q$update documents set name = 'outro'$q$, 'permission denied');

-- P2 (mesma mediadora) e a Direção de outra mediadora não veem nem apagam
set request.jwt.claim.sub = '72000000-0000-0000-0000-000000000002';
delete from documents; delete from storage.objects;
do $$ begin assert (select count(*) from documents) = 0 and (select count(*) from storage.objects) = 0, 'P2 não vê'; end $$;
set request.jwt.claim.sub = '72000000-0000-0000-0000-00000000000b';
delete from documents; delete from storage.objects;
do $$ begin assert (select count(*) from documents) = 0 and (select count(*) from storage.objects) = 0, 'outra mediadora não vê'; end $$;

-- A Direção vê, junta a um sinistro e o promotor do cliente lê mas não apaga
set request.jwt.claim.sub = '72000000-0000-0000-0000-00000000000a';
do $$ begin assert (select count(*) from documents) = 1 and (select count(*) from storage.objects) = 1, 'Direção vê e nada foi apagado'; end $$;
insert into storage.objects (bucket_id, name) values ('documentos', :'c1' || '76000000-0000-0000-0000-000000000004.jpg');
insert into documents (client_id, claim_id, name, path) values ('73000000-0000-0000-0000-000000000001', '75000000-0000-0000-0000-000000000001', 'Foto.jpg', :'c1' || '76000000-0000-0000-0000-000000000004.jpg');
set request.jwt.claim.sub = '72000000-0000-0000-0000-000000000001';
delete from documents; delete from storage.objects;
do $$ begin
  assert (select array_agg(name) from documents) = array['Foto.jpg'], 'promotor só apaga o que juntou';
  assert (select count(*) from storage.objects) = 1;
  raise notice 'OK documentos isolados por promotor e mediadora';
end $$;
-- O cliente muda de promotor: o acesso aos documentos muda com ele
set request.jwt.claim.sub = '72000000-0000-0000-0000-00000000000a';
update clients set promoter_id = '72000000-0000-0000-0000-000000000002' where name = 'C1';
set request.jwt.claim.sub = '72000000-0000-0000-0000-000000000001';
do $$ begin assert (select count(*) from documents) = 0 and (select count(*) from storage.objects) = 0; end $$;
set request.jwt.claim.sub = '72000000-0000-0000-0000-000000000002';
do $$ begin assert (select count(*) from documents) = 1 and (select count(*) from storage.objects) = 1; raise notice 'OK documentos seguem o cliente'; end $$;
reset role;
reset request.jwt.claim.sub;
-- Sem sessão não há acesso
set role anon;
select pg_temp.must_fail('select * from public.documents', 'permission denied');
reset role;
