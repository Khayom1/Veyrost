-- Restrict future public objects created by the postgres migration role.
-- Existing objects are not changed; existing API functions must receive explicit,
-- reviewed GRANT EXECUTE statements in the migration that creates them.
begin;

alter default privileges for role postgres in schema public
  revoke all on sequences from anon, authenticated;

alter default privileges for role postgres in schema public
  revoke execute on functions from anon, authenticated;

commit;
