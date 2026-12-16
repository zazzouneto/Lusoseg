-- Executar no SQL Editor se já correu o schema.sql antes de 16/12/2026 19:45.
-- -----------------------------------------------------------------------------
-- 5d. Acesso da app (Data API). Os projetos Supabase novos já não expõem as
--     tabelas automaticamente: é preciso dar privilégios ao papel authenticated.
--     O RLS continua a decidir que linhas cada pessoa vê. anon não tem acesso.
--     activation_codes fica de fora (só através das funções).
-- -----------------------------------------------------------------------------
grant usage on schema public to authenticated;
grant select, insert, update, delete on
  public.tenants, public.profiles, public.insurers, public.clients, public.policies,
  public.leads, public.timesheet_confirmations, public.claims, public.claim_notes,
  public.pending_members, public.insurer_column_maps, public.insurer_uploads, public.insurer_upload_rows
  to authenticated;
revoke all on public.activation_codes from anon, authenticated;

