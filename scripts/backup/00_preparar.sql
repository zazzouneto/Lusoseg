-- Corre antes de restaurar: recusa uma base que já tenha o Lusoseg e evita que as tabelas
-- restauradas herdem permissões por omissão do projeto novo (as certas vêm na cópia).
do $$ begin
  if to_regclass('public.tenants') is not null then
    raise exception 'Esta base já tem o Lusoseg. Restaure sempre num projeto novo.' using errcode = 'LS001';
  end if;
end $$;
alter default privileges in schema public revoke all on tables from anon, authenticated, service_role;
alter default privileges in schema public revoke all on sequences from anon, authenticated, service_role;
alter default privileges in schema public revoke all on functions from anon, authenticated, service_role;
