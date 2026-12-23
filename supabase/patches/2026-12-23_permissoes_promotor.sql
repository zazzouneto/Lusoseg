-- =============================================================================
-- Lusoseg · patch 2026-12-23 · permissões do promotor.
--  1. Só a Direção apaga clientes e apólices.
--  2. Um promotor deixa de ler a comissão e o telefone dos colegas (continua a ver os nomes).
-- Não altera dados. Pode correr mais de uma vez.
-- =============================================================================
begin;

-- Só a Direção apaga clientes e apólices (apagar um cliente leva as apólices e os sinistros).
-- restrictive: soma-se às políticas acima em vez de as alargar.
drop policy if exists clients_delete_admin on public.clients;
create policy clients_delete_admin on public.clients as restrictive for delete to authenticated
  using (public.is_admin());
drop policy if exists policies_delete_admin on public.policies;
create policy policies_delete_admin on public.policies as restrictive for delete to authenticated
  using (public.is_admin());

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

commit;
