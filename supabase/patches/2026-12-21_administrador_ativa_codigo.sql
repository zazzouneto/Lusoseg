-- Lusoseg · O administrador do sistema ativa códigos no painel, sem ficar na equipa.
-- Correr uma vez no SQL Editor, depois de 2026-12-21_administrador_sistema.sql (pode repetir-se).
-- Não altera clientes, apólices nem equipas. Gerado a partir de supabase/schema.sql.
begin;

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

commit;

select 'Pronto: já pode usar "Ativar" no painel.' as resultado;
