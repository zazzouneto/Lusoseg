-- =============================================================================
-- Lusoseg · patch 2026-12-21 · regras novas (folhas de férias, sinistros, seguradoras,
-- relatórios de comissão e comissões dos promotores).
-- Para bases já criadas com o schema.sql anterior. Pode correr mais de uma vez.
-- =============================================================================

-- 1. Funil de leads: "Em Cotação" e "Proposta Enviada" deixam de existir → Novo.
--    (Os valores ficam no enum por compatibilidade; a app já não os usa.)
update public.leads set stage = 'novo' where stage in ('em_cotacao', 'proposta_enviada');

-- 2. Folhas de Férias: data de entrega por cliente (repete todos os meses).
alter table public.clients add column if not exists timesheet_date date;

-- 3. Seguradoras novas em todas as mediadoras.
insert into public.insurers (tenant_id, name)
select t.id, s.name
  from public.tenants t
 cross join (values ('Lusitania'), ('Victoria'), ('MGEN')) as s(name)
on conflict (tenant_id, name) do nothing;

-- 4. Sinistros: nº do processo opcional; só a Direção abre e edita (o promotor acompanha).
alter table public.claims alter column process_number drop not null;
drop policy if exists claims_insert on public.claims;
create policy claims_insert on public.claims for insert to authenticated
  with check (public.is_admin() and public.can_access_client(client_id));
drop policy if exists claims_update on public.claims;
create policy claims_update on public.claims for update to authenticated
  using (public.is_admin() and public.can_access_client(client_id))
  with check (public.is_admin() and public.can_access_client(client_id));

-- 5. Comissões: % do promotor (só a Direção altera) e comissão por linha das listas.
alter table public.profiles add column if not exists commission_rate numeric(5,4) not null default 0.5
  check (commission_rate between 0 and 1);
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

alter table public.insurer_upload_rows add column if not exists commission numeric(12,2);
alter table public.insurer_upload_rows drop constraint if exists insurer_upload_rows_status_check;
alter table public.insurer_upload_rows add constraint insurer_upload_rows_status_check check (status in ('coincide', 'nova', 'em_falta'));

create or replace view public.insurer_upload_lines with (security_invoker = true) as
select r.upload_id,
       coalesce(p.line, nullif(btrim(r.line), ''), 'Não indicado') as line,
       sum(r.premium)::numeric(14,2) as total
  from public.insurer_upload_rows r
  left join public.policies p on p.id = r.policy_id
 where r.status <> 'em_falta'
 group by r.upload_id, 2;

-- 6. Validar relatório: comissão por linha, apólices em falta registadas e promotor indicado pela Direção.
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
      v_promoter := coalesce((select id from public.profiles where id = (r->>'promoter_id')::uuid and role = 'promoter'),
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
               email = coalesce(email, v_email),
               promoter_id = coalesce((select id from public.profiles where id = (r->>'promoter_id')::uuid and role = 'promoter'), promoter_id)
         where id = v_client;
      end if;

      -- Apólice: reativa a que já exista com o mesmo número nesta seguradora; senão cria.
      v_line := coalesce(nullif(btrim(r->>'line'), ''), 'Não indicado');
      update public.policies
         set client_id = v_client, active = true,
             line = coalesce(nullif(btrim(r->>'line'), ''), line),
             insured_object = coalesce(v_obj, insured_object),
             renewal_month = coalesce(v_renewal, renewal_month),
             annual_premium = greatest(coalesce((r->>'premium')::numeric, 0), 0)
       where tenant_id = public.current_tenant_id() and insurer_id = v_insurer and policy_number = r->>'policy_number'
      returning id into v_policy;
      if v_policy is null then
        insert into public.policies (client_id, policy_number, insurer_id, line, insured_object, renewal_month, annual_premium)
        values (v_client, r->>'policy_number', v_insurer, v_line, v_obj, coalesce(v_renewal, v_month),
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

-- 7. Mediadoras novas já nascem com as seguradoras novas.
create or replace function public.redeem_activation_code(p_code text, p_full_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_row public.activation_codes;
  v_tenant uuid;
  m jsonb;
begin
  if auth.uid() is null then raise exception 'Inicie sessão primeiro.'; end if;
  if exists (select 1 from public.profiles where id = auth.uid()) then
    raise exception 'Esta conta já pertence a uma mediadora.';
  end if;
  select * into v_row from public.activation_codes where code = upper(trim(p_code)) for update;
  if not found then raise exception 'Código de ativação inválido.'; end if;
  if v_row.redeemed_at is not null then raise exception 'Este código já foi usado.'; end if;
  if v_row.expires_at is not null and v_row.expires_at < now() then raise exception 'Este código expirou.'; end if;
  -- A Direção não pode usar o email de um membro do plano (esse email fica para o convite dele).
  select m2 into m from jsonb_array_elements(coalesce(v_row.plan->'members', '[]'::jsonb)) m2
   where lower(m2->>'email') = (select lower(email) from auth.users where id = auth.uid()) limit 1;
  if m is not null then
    raise exception 'Este email está reservado para % (equipa inicial deste código). Crie a conta da Direção com outro email.', m->>'full_name';
  end if;

  perform set_config('lusoseg.system', 'on', true);

  insert into public.tenants (name, slug, max_promoters)
  values (v_row.plan->>'tenant_name', v_row.plan->>'slug', coalesce((v_row.plan->>'max_promoters')::int, 30))
  returning id into v_tenant;

  insert into public.profiles (id, tenant_id, role, full_name)
  values (auth.uid(), v_tenant, 'admin', coalesce(nullif(trim(p_full_name), ''), 'Direção Geral'));

  insert into public.insurers (tenant_id, name)
  select v_tenant, s.name from (values ('Fidelidade'), ('Zurich'), ('Tranquilidade'), ('Allianz'),
                                       ('Ageas'), ('Mapfre'), ('Prévoir'), ('Lusitania'),
                                       ('Victoria'), ('MGEN')) as s(name);

  for m in select * from jsonb_array_elements(coalesce(v_row.plan->'members', '[]'::jsonb)) loop
    insert into public.pending_members (tenant_id, email, full_name, phone, role, created_by)
    values (v_tenant, m->>'email', m->>'full_name', m->>'phone', coalesce(m->>'role', 'promoter')::public.user_role, auth.uid());
  end loop;

  update public.activation_codes set redeemed_at = now(), redeemed_by = auth.uid(), tenant_id = v_tenant
   where code = v_row.code;

  perform set_config('lusoseg.system', 'off', true);
  return v_tenant;
end $$;
