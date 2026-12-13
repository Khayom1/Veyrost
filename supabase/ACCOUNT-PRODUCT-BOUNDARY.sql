-- Reviewed candidate only. Apply before enabling any OAuth Server clients.
-- The portal has no product APIs. Reject delegated access before RPC dispatch,
-- including invoker wrappers over security-definer functions.
begin;
set local lock_timeout='2s';
set local statement_timeout='15s';
-- First installation only. Serialize with client registration until commit.
lock table auth.oauth_clients in share mode;
do $guard$
begin
 if exists (select 1 from auth.oauth_clients) then
  raise exception 'Expected no registered OAuth clients';
 end if;
 if to_regclass('storage.objects') is null or not exists (
  select from pg_class where relnamespace='public'::regnamespace and relkind in ('r','p')
 ) or exists (
  select from pg_class where (relnamespace='public'::regnamespace or oid='storage.objects'::regclass)
   and relkind in ('r','p') and not relrowsecurity
 ) then
  raise exception 'Expected complete RLS coverage before SSO';
 end if;
 if exists (select 1 from pg_db_role_setting s, lateral unnest(s.setconfig) c
   where s.setrole in (0,'authenticator'::regrole) and c like 'pgrst.db_pre_request=%') then
  raise exception 'Review existing PostgREST hook before composing guards';
 end if;
end $guard$;
-- Keep the private operations schema private. PostgREST invokes the hook in
-- the request role, so expose just this no-data function through a dedicated schema.
create schema account_guard;
revoke all on schema account_guard from public;
grant usage on schema account_guard to anon,authenticated,service_role;
create function account_guard.require_direct_session()
returns void language plpgsql security invoker set search_path='' as $$
begin
 if coalesce(auth.jwt(),'{}'::jsonb) ? 'client_id' then
  raise exception 'direct_session_required' using errcode='42501';
 end if;
end $$;
revoke all on function account_guard.require_direct_session() from public;
grant execute on function account_guard.require_direct_session() to anon,authenticated,service_role;
alter role authenticator set pgrst.db_pre_request='account_guard.require_direct_session';
do $guard$
declare relation regclass;
begin
 for relation in select c.oid::regclass from pg_class c join pg_namespace n on n.oid=c.relnamespace
   where n.nspname in ('public','storage') and c.relkind in ('r','p') and c.relrowsecurity
   and (n.nspname='public' or c.relname='objects')
 loop
  execute format('create policy account_first_party_only on %s as restrictive for all to authenticated
    using (not (coalesce((select auth.jwt()),''{}''::jsonb) ? ''client_id''))
    with check (not (coalesce((select auth.jwt()),''{}''::jsonb) ? ''client_id''))',relation);
 end loop;
end $guard$;
notify pgrst,'reload config';
notify pgrst,'reload schema';
commit;
