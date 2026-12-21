-- =============================================================================
-- Lusoseg · patch 2026-12-21 · clientes reservados para um promotor convidado.
-- clients.reserved_email = email do promotor que ainda não criou conta. Quando ele
-- aceita o convite, os clientes reservados passam para ele. Pode correr mais de uma vez.
-- =============================================================================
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
