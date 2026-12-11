-- Candidate only: do not apply to a deployed database before migration-history and compatibility review.
-- Restrict future public objects created by the postgres migration role.
-- PostgreSQL grants EXECUTE on new functions to PUBLIC by default. A
-- per-schema REVOKE cannot remove that global default, so remove PUBLIC
-- EXECUTE globally for postgres-created functions. Existing schema-specific
-- grants (for example storage) remain additive and are preserved.
-- Existing objects are not changed; public API functions must receive explicit,
-- reviewed GRANT EXECUTE statements in the migration that creates them.
begin;

alter default privileges for role postgres
  revoke execute on functions from public;

alter default privileges for role postgres in schema public
  revoke all on sequences from anon, authenticated;

alter default privileges for role postgres in schema public
  revoke execute on functions from anon, authenticated;

commit;
