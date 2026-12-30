-- Catalog-only report. Run against the dedicated Studio DB using a read-only session.
-- This is a structural/pre-release check, not an assertion of migration checksums, role activation,
-- working OAuth, a restore or backend availability. Partial/mixed team states fail closed.
with wanted(ns,relations) as (values
 ('studio_collab_private',array['organizations','memberships','teams','team_members','invitations','audit']),
 ('studio_project_private',array['projects','labels','milestones','issues','comments','events']),
 ('studio_discussion_private',array['channels','messages','reads','blocks','reports','audit']),
 ('studio_profile_private',array['profiles','events'])),
base_tables(ns,required) as (values
 ('studio_identity_private',array['authority','subjects']),
 ('studio_repo_private',array['global_budget','owner_budget','repositories','commits','refs','pulls','tags','audit','sites','deployments','page_events','provider_caps','resource_links','resource_receipts'])),
base as (select current_database()='veyrost_studio' and current_setting('server_version_num')::int between 170000 and 179999
 and not exists(select 1 from base_tables b cross join lateral unnest(b.required) r(name) left join pg_namespace n on n.nspname=b.ns
 left join pg_class c on c.relnamespace=n.oid and c.relname=r.name where c.oid is null or c.relkind not in ('r','p'))
 and not exists(select 1 from base_tables b join pg_namespace n on n.nspname=b.ns join pg_class c on c.relnamespace=n.oid
 where c.relkind in ('r','p') and not(c.relname=any(b.required)))
 and to_regnamespace('auth') is null and to_regclass('studio_identity_private.subjects') is not null
 and to_regclass('studio_identity_private.authority') is not null and exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
 where n.nspname='studio_repo_private' and c.relkind in ('r','p')) and not exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
 where n.nspname in ('studio_repo_private','studio_identity_private') and c.relkind in ('r','p') and not(c.relrowsecurity and c.relforcerowsecurity)) ok),
names as (select count(*) filter(where to_regnamespace(ns) is not null) present from wanted),
role_state as (select count(*) n,coalesce(bool_and(not r.rolsuper and not r.rolbypassrls and not r.rolreplication and not r.rolcreatedb
 and not r.rolcreaterole and not r.rolinherit and (r.rolname='studio_collab_runtime_backend' or not r.rolcanlogin)
 and (r.rolname<>'studio_collab_runtime_backend' or r.rolconnlimit=2)),false) restricted
 from pg_roles r where rolname in ('studio_collab_owner','studio_collab_runtime','studio_collab_runtime_backend')),
coverage as (select not exists(select 1 from wanted w cross join lateral unnest(w.relations) t(name)
 left join pg_namespace n on n.nspname=w.ns left join pg_class c on c.relnamespace=n.oid and c.relname=t.name
 where c.oid is null or c.relkind not in ('r','p') or not c.relrowsecurity or not c.relforcerowsecurity) and
 not exists(select 1 from wanted w join pg_namespace n on n.nspname=w.ns join pg_class c on c.relnamespace=n.oid
 where c.relkind in ('r','p') and (not c.relrowsecurity or not c.relforcerowsecurity or not(c.relname=any(w.relations)) or
 exists(select 1 from pg_roles r where r.rolname in ('studio_collab_runtime','studio_collab_runtime_backend') and
 has_table_privilege(r.oid,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')))) protected),
funcs as (select not exists(select 1 from wanted w left join pg_proc p on p.oid=to_regprocedure(w.ns||'.command(text,jsonb)')
 left join pg_roles owner on owner.oid=p.proowner where p.oid is null or not p.prosecdef or owner.rolname<>'studio_collab_owner'
 or exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where a.grantee=0 and privilege_type='EXECUTE')
 or not exists(select 1 from pg_roles r where r.rolname='studio_collab_runtime' and has_function_privilege(r.oid,p.oid,'EXECUTE')) ) ok),
member as(select count(*)=1 and coalesce(bool_and(p.rolname='studio_collab_runtime' and not a.admin_option and a.set_option and not a.inherit_option),false) ok
 from pg_auth_members a join pg_roles p on p.oid=a.roleid join pg_roles c on c.oid=a.member where c.rolname='studio_collab_runtime_backend')
select case when not base.ok then 'blocked_base'
 when names.present=0 and role_state.n=0 then 'baseline_no_team'
 when names.present=4 and role_state.n=3 and role_state.restricted and coverage.protected and funcs.ok and member.ok then 'team_catalog_present'
 else 'blocked_partial_or_drift' end as stage,
 base.ok as dedicated_base,names.present as team_schemas,role_state.n as team_roles,coverage.protected as forced_tables,
 funcs.ok as scoped_commands,member.ok as restricted_membership from base,names,role_state,coverage,funcs,member;
