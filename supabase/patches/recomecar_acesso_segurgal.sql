-- Lusoseg · Recomeçar o acesso da More Segurgal (SQL Editor do Supabase)
-- Liga a conta zazzouneto@gmail.com como Direção da More Segurgal e dona da plataforma.
-- Pode ser executado mais de uma vez. Não precisa de código de ativação.
do $$
declare
  v_email  text := 'zazzouneto@gmail.com';
  v_user   uuid;
  v_tenant uuid;
begin
  select id into v_user from auth.users where lower(email) = lower(v_email);
  if v_user is null then
    raise exception 'Ainda não existe conta para %. Crie-a primeiro na app (Ativar código → email e palavra-passe) e volte a executar.', v_email;
  end if;

  perform set_config('lusoseg.system', 'on', true);

  -- 1. Limpar restos das tentativas anteriores
  delete from public.activation_codes where redeemed_at is null;
  delete from public.pending_members where lower(email) = lower(v_email);

  -- 2. Mediadora More Segurgal (cria se não existir) + seguradoras
  select id into v_tenant from public.tenants where slug = 'segurgal';
  if v_tenant is null then
    insert into public.tenants (name, slug, max_promoters)
    values ('More Segurgal — Sociedade Mediação de Seguros', 'segurgal', 30)
    returning id into v_tenant;
  end if;
  insert into public.insurers (tenant_id, name)
  select v_tenant, n from unnest(array['Fidelidade','Zurich','Tranquilidade','Allianz','Ageas','Mapfre','Prévoir']) n
  where not exists (select 1 from public.insurers i where i.tenant_id = v_tenant and i.name = n);

  -- 3. A conta fica como Direção (ativa) da More Segurgal
  insert into public.profiles (id, tenant_id, role, full_name, active)
  values (v_user, v_tenant, 'admin', 'Irazon Neto', true)
  on conflict (id) do update set tenant_id = excluded.tenant_id, role = 'admin', active = true;

  -- 4. E dona da plataforma (separador Impact Force)
  insert into public.platform_admins (user_id) values (v_user) on conflict do nothing;

  perform set_config('lusoseg.system', 'off', true);
end $$;

-- Verificação: deve mostrar uma linha com papel admin e dono = true
select u.email, t.name as mediadora, p.role as papel, p.active as ativo,
       exists (select 1 from public.platform_admins a where a.user_id = u.id) as dono,
       (select count(*) from public.insurers i where i.tenant_id = t.id) as seguradoras
from auth.users u
join public.profiles p on p.id = u.id
join public.tenants t on t.id = p.tenant_id
where lower(u.email) = 'zazzouneto@gmail.com';
