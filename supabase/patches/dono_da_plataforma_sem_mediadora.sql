-- Lusoseg · A conta da Impact Force fica só como dona da plataforma (sem mediadora)
-- e liberta "More Segurgal" / "segurgal" para a ativação real com código.
-- Pode ser executado mais de uma vez.
do $$
declare
  v_email text := 'zazzouneto@gmail.com';
  v_user  uuid;
begin
  select id into v_user from auth.users where lower(email) = lower(v_email);
  if v_user is null then raise exception 'Não existe conta para %.', v_email; end if;

  -- Continua dona da plataforma (separador Impact Force)
  insert into public.platform_admins (user_id) values (v_user) on conflict do nothing;

  -- Deixa de pertencer a qualquer mediadora
  delete from public.profiles where id = v_user;

  -- Apaga a mediadora de teste "segurgal" só se estiver vazia: sem equipa, sem convites e
  -- sem clientes. Uma mediadora ativada pelo administrador ainda não tem equipa, mas já tem
  -- convites e carteira, e não pode ser apagada.
  delete from public.tenants t
   where t.slug = 'segurgal'
     and not exists (select 1 from public.profiles p where p.tenant_id = t.id)
     and not exists (select 1 from public.pending_members m where m.tenant_id = t.id)
     and not exists (select 1 from public.clients c where c.tenant_id = t.id);

  -- Códigos por usar de tentativas anteriores
  delete from public.activation_codes where redeemed_at is null;
end $$;

-- Verificação: dono = true, mediadora vazia, segurgal_livre = true
select u.email,
       exists (select 1 from public.platform_admins a where a.user_id = u.id) as dono,
       (select t.name from public.profiles p join public.tenants t on t.id = p.tenant_id where p.id = u.id) as mediadora,
       not exists (select 1 from public.tenants where slug = 'segurgal') as segurgal_livre
from auth.users u where lower(u.email) = 'zazzouneto@gmail.com';
