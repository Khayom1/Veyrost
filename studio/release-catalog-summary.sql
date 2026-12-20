-- PostgreSQL 17 metadata only. Run with the team catalog gate in a single READ ONLY
-- transaction against the isolated Studio database. Never select customer rows or credentials.
-- These login checks are POST-provisioning only; the Git login must remain disabled.
with expected(name,login,cap,parent) as (values
 ('studio_collab_owner',false,-1,null::text),('studio_collab_runtime',false,-1,null),
 ('studio_identity_writer',false,-1,null),('studio_repo_runtime',false,-1,null),
 ('studio_repo_runtime_backend',false,3,'studio_repo_runtime'),
 ('studio_collab_runtime_backend',true,2,'studio_collab_runtime'),
 ('studio_identity_login_backend',true,2,'studio_identity_writer')),
rt as(select x.*,r.oid,r.rolcanlogin,r.rolconnlimit,r.rolsuper,r.rolinherit,r.rolcreatedb,
 r.rolcreaterole,r.rolreplication,r.rolbypassrls from expected x left join pg_roles r on r.rolname=x.name),
roles as(select count(oid) role_count, count(oid)=7 and bool_and(rolcanlogin=login and rolconnlimit=cap and not
 (rolsuper or rolinherit or rolcreatedb or rolcreaterole or rolreplication or rolbypassrls)) role_contracts,
 bool_and(oid is not null and (select count(*)=case when rt.parent is null then 0 else 1 end
 and coalesce(bool_and(p.rolname=rt.parent and m.set_option and not m.inherit_option and not m.admin_option),true)
 from pg_auth_members m join pg_roles p on p.oid=m.roleid where m.member=rt.oid)) membership_contracts
 from rt),
enroll as(select exists(select 1 from pg_proc p join pg_roles o on o.oid=p.proowner
 where p.oid=to_regprocedure('studio_identity_private.enroll(text,uuid)') and o.rolname='studio_identity_owner'
 and p.prosecdef and p.proconfig @> array['search_path=""'] and
 exists(select 1 from rt where name='studio_identity_writer' and has_function_privilege(oid,p.oid,'EXECUTE')
 and has_schema_privilege(oid,p.pronamespace,'USAGE')) and
 not exists(select from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where a.privilege_type='EXECUTE'
 and (a.grantee not in(p.proowner,to_regrole('studio_identity_writer')::oid) or (a.grantee<>p.proowner and a.is_grantable))) and
 not exists(select from rt x join pg_class c on c.relnamespace=p.pronamespace and c.relkind in ('r','p','v','m','f')
 where x.oid is not null and (has_table_privilege(x.oid,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
 or has_any_column_privilege(x.oid,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')))
 ) identity_enrollment),
pt as(select c.* from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='studio_personal_private' and c.relkind in ('r','v','m','f','p')),
personal as(select count(*) as tables, count(*)=3 and bool_and(relkind='r' and relname in ('projects','tasks','budget')
 and relowner=to_regrole('studio_collab_owner') and relrowsecurity and relforcerowsecurity and not exists(
 select from rt where rt.name<>'studio_collab_owner' and rt.oid is not null and (has_table_privilege(rt.oid,pt.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') or has_any_column_privilege(rt.oid,pt.oid,'SELECT,INSERT,UPDATE,REFERENCES')))) force_rls,
 count(*)=3 and bool_and((select count(*)=1 and coalesce(bool_and(
 polname=case pt.relname when 'projects' then 'personal_projects_only' when 'tasks' then 'personal_tasks_only' when 'budget' then 'personal_budget_internal' end
 and polcmd='*' and polpermissive and polroles=array[to_regrole('studio_collab_owner')::oid] and
 pg_get_expr(polqual,polrelid) = case when pt.relname='budget' then 'true' else '((subject_id)::text = current_setting(''studio_collab.subject_id''::text, true))' end and
 pg_get_expr(polwithcheck,polrelid)=pg_get_expr(polqual,polrelid)),false) from pg_policy where polrelid=pt.oid)) scoped_policies
 from pt),
pf as(select count(*)=1 and coalesce(bool_and(p.oid=to_regprocedure('studio_personal_private.command(text,jsonb)') and p.prosecdef and p.proowner=to_regrole('studio_collab_owner')
 and p.proconfig @> array['search_path=""','row_security=on'] and exists(select from rt where name='studio_collab_runtime' and has_function_privilege(oid,p.oid,'EXECUTE') and has_schema_privilege(oid,p.pronamespace,'USAGE'))
 and not exists(select from rt where name='studio_collab_runtime_backend' and has_function_privilege(oid,p.oid,'EXECUTE'))
 and not exists(select from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where a.privilege_type='EXECUTE' and (a.grantee not in(p.proowner,to_regrole('studio_collab_runtime')::oid) or (a.grantee<>p.proowner and a.is_grantable)))),false) scoped_command
 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='studio_personal_private')
select jsonb_build_object('role_count',role_count,'role_contracts',role_contracts,'membership_contracts',membership_contracts,'identity_enrollment',identity_enrollment) as roles,
 jsonb_build_object('tables',tables,'force_rls',force_rls,'scoped_policies',scoped_policies,'scoped_command',scoped_command) as personal
from roles,enroll,personal,pf;
