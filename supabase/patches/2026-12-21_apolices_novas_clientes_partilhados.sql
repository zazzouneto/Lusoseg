-- =============================================================================
-- Lusoseg · patch 2026-12-21 · Relatórios de Comissão: o promotor indicado numa apólice
-- nova de um cliente que já existe fica só com essa apólice; o cliente não muda de promotor.
-- Pode correr mais de uma vez. Requer 2026-12-21_comissionistas.sql.
-- =============================================================================
do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'policies' and column_name = 'promoter_id') then
    raise exception 'Corra primeiro o script dos comissionistas.';
  end if;
end $$;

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

select 'Correção aplicada' as resultado;
-- FIM
