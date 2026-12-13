-- Reviewed candidate only. Apply before enabling any OAuth Server clients.
-- The portal has no product APIs. Reject delegated access before RPC dispatch,
-- including invoker wrappers over security-definer functions.
begin;
do $guard$
begin
 if exists (select 1 from pg_db_role_setting s, lateral unnest(s.setconfig) c
   where s.setrole in (0,'authenticator'::regrole) and c like 'pgrst.db_pre_request=%'
   and c <> 'pgrst.db_pre_request=account_guard.require_direct_session') then
  raise exception 'Review existing PostgREST hook before composing guards';
 end if;
end $guard$;
-- Keep the private operations schema private. PostgREST invokes the hook in
-- the request role, so expose just this no-data function through a dedicated schema.
create schema if not exists account_guard;
revoke all on schema account_guard from public;
grant usage on schema account_guard to anon,authenticated,service_role;
create or replace function account_guard.require_direct_session()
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
  execute format('drop policy if exists account_first_party_only on %s',relation);
  execute format('create policy account_first_party_only on %s as restrictive for all to authenticated
    using (not (coalesce((select auth.jwt()),''{}''::jsonb) ? ''client_id''))
    with check (not (coalesce((select auth.jwt()),''{}''::jsonb) ? ''client_id''))',relation);
 end loop;
end $guard$;
notify pgrst,'reload config';
notify pgrst,'reload schema';
commit;
