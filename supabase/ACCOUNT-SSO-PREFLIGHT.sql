-- Read-only catalog gate BEFORE registering the first production OAuth client.
-- No customer rows, secrets, grants, policy changes or Auth mutations.
-- A catalog pass is necessary, never sufficient: prove real REST/RPC/Storage,
-- Edge, OIDC, provider configuration and rollback separately before enabling SSO.
with
roles as (
  select to_regrole('authenticated') as authenticated, to_regrole('authenticator') as authenticator
),
applicable_hooks as (
  select s.setrole, cfg
  from pg_db_role_setting s
  cross join lateral unnest(s.setconfig) as c(cfg)
  where s.setrole in (0, (select authenticator::oid from roles))
    and s.setdatabase in (0, (select oid from pg_database where datname=current_database()))
    and cfg like 'pgrst.db_pre_request=%'
),
hook_ok as (
  select count(*)=1 and count(*) filter (
    where setrole=(select authenticator::oid from roles)
      and cfg='pgrst.db_pre_request=account_guard.require_direct_session')=1 as ok
  from applicable_hooks
),
guard_ok as (
  select exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='account_guard' and p.proname='require_direct_session'
      and p.pronargs=0 and p.prokind='f' and p.prorettype='void'::regtype
      and not p.prosecdef
      and exists (select 1 from unnest(p.proconfig) as c(v) where v in ('search_path=""','search_path='))
      and btrim(p.prosrc, E' \t\r\n') = $body$begin
 if coalesce(auth.jwt(),'{}'::jsonb) ? 'client_id' then
  raise exception 'direct_session_required' using errcode='42501';
 end if;
end$body$
      and not exists (select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where a.grantee=0 and a.privilege_type='EXECUTE')
      and has_schema_privilege('authenticated',n.oid,'USAGE')
      and has_schema_privilege('anon',n.oid,'USAGE')
      and has_schema_privilege('service_role',n.oid,'USAGE')
      and has_function_privilege('authenticated',p.oid,'EXECUTE')
      and has_function_privilege('anon',p.oid,'EXECUTE')
      and has_function_privilege('service_role',p.oid,'EXECUTE')
  ) as ok
),
protected_relations as (
  select c.oid,c.relrowsecurity
  from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where c.relkind in ('r','p') and (
    n.nspname='public' or
    (n.nspname='storage' and (
      c.relname='objects' or exists (
        select 1 from pg_policy p where p.polrelid=c.oid and p.polpermissive
        and exists (select 1 from unnest(p.polroles) as r(id)
          where case when id=0 then true else pg_has_role('authenticated'::regrole,id,'MEMBER') end)
      )
    ))
  )
),
policy_checks as (
  select r.oid, r.relrowsecurity and exists (
    select 1 from pg_policy p where p.polrelid=r.oid
      and p.polname='account_first_party_only' and not p.polpermissive and p.polcmd='*'
      and p.polroles=array['authenticated'::regrole::oid]
      and p.polqual is not null and p.polwithcheck is not null
      and strpos(pg_get_expr(p.polqual,p.polrelid), '''client_id''') > 0
      and strpos(pg_get_expr(p.polwithcheck,p.polrelid), '''client_id''') > 0
      and strpos(pg_get_expr(p.polqual,p.polrelid), '''{}''') > 0
      and strpos(pg_get_expr(p.polwithcheck,p.polrelid), '''{}''') > 0
      and replace(regexp_replace(pg_get_expr(p.polqual,p.polrelid),'[()[:space:]]','','g'),'ASjwt','')
        = 'NOTCOALESCESELECTauth.jwt,''{}''::jsonb?''client_id''::text'
      and replace(regexp_replace(pg_get_expr(p.polwithcheck,p.polrelid),'[()[:space:]]','','g'),'ASjwt','')
        = 'NOTCOALESCESELECTauth.jwt,''{}''::jsonb?''client_id''::text'
  ) as ok from protected_relations r
),
other_public_surfaces as (
  select count(*) as n from pg_class c join pg_namespace s on s.oid=c.relnamespace
  where s.nspname='public' and c.relkind in ('v','m','f')
    and (has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE')
      or has_any_column_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,REFERENCES'))
),
role_ok as (
  select count(*)=1 and bool_and(not rolbypassrls and not rolsuper) as ok
  from pg_roles where rolname='authenticated'
),
clients as (select count(*) as n from auth.oauth_clients),
checks as (
  select 'direct_session_hook' as check_name, ok from hook_ok
  union all select 'direct_session_function',ok from guard_ok
  union all select 'rls_guard_coverage',count(*)>0 and coalesce(bool_and(ok),false) from policy_checks
  union all select 'public_surface_inventory',n=0 from other_public_surfaces
  union all select 'authenticated_role',ok from role_ok
  union all select 'no_registered_clients_before_activation',n=0 from clients
)
select jsonb_build_object(
  'version',1,
  'ok',coalesce(bool_and(ok is true),false),
  'blocked',coalesce(jsonb_agg(check_name order by check_name) filter (where ok is not true),'[]'::jsonb),
  'checked_relations',(select count(*) from policy_checks),
  'unguarded_relations',(select count(*) from policy_checks where ok is not true)
) as account_sso_catalog_gate from checks;
