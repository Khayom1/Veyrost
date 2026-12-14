-- Read-only metadata. No passwords, credentials, customer rows, or function bodies.
BEGIN READ ONLY;
SET LOCAL search_path = pg_catalog;
SELECT json_build_object(
 'server_version_num', current_setting('server_version_num'),
 'roles', (SELECT json_agg(json_build_object('rolname',rolname,'rolsuper',rolsuper,
   'rolinherit',rolinherit,'rolcanlogin',rolcanlogin,'rolcreatedb',rolcreatedb,
   'rolcreaterole',rolcreaterole,'rolreplication',rolreplication,'rolbypassrls',rolbypassrls,
   'rolconnlimit',rolconnlimit) ORDER BY rolname) FROM pg_roles WHERE rolname !~ '^pg_'),
 'memberships', (SELECT coalesce(json_agg(json_build_object('granted_role',g.rolname,
   'member',m.rolname,'admin_option',a.admin_option,'inherit_option',a.inherit_option,
   'set_option',a.set_option) ORDER BY g.rolname,m.rolname),'[]'::json)
   FROM pg_auth_members a JOIN pg_roles g ON g.oid=a.roleid JOIN pg_roles m ON m.oid=a.member),
 'extensions', (SELECT json_agg(json_build_object('extname',e.extname,'extversion',e.extversion,
   'schema',n.nspname,'owner',r.rolname) ORDER BY e.extname) FROM pg_extension e
   JOIN pg_namespace n ON n.oid=e.extnamespace JOIN pg_roles r ON r.oid=e.extowner),
 'schema_owners', (SELECT json_agg(json_build_object('schema',nspname,'owner',pg_get_userbyid(nspowner))
   ORDER BY nspname) FROM pg_namespace WHERE nspname !~ '^pg_' AND nspname <> 'information_schema'),
 'schema_grants', (SELECT coalesce(json_agg(json_build_object('schema',n.nspname,
   'grantor',pg_get_userbyid(a.grantor),'grantee',CASE WHEN a.grantee<>0 THEN pg_get_userbyid(a.grantee) END,
   'privilege',a.privilege_type,'grantable',a.is_grantable) ORDER BY n.nspname,a.grantee,a.privilege_type),'[]'::json)
   FROM pg_namespace n CROSS JOIN LATERAL aclexplode(coalesce(n.nspacl,acldefault('n',n.nspowner))) a
   WHERE n.nspname !~ '^pg_' AND n.nspname <> 'information_schema'),
 'functions', (SELECT coalesce(json_agg(json_build_object('schema',n.nspname,'name',p.proname,
   'arguments',pg_get_function_identity_arguments(p.oid),'owner',pg_get_userbyid(p.proowner),
   'definer',p.prosecdef,'definition_sha256',encode(sha256(convert_to(pg_get_functiondef(p.oid),'UTF8')),'hex'))
   ORDER BY n.nspname,p.proname,pg_get_function_identity_arguments(p.oid)),'[]'::json)
   FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
   WHERE n.nspname !~ '^pg_' AND n.nspname <> 'information_schema' AND p.prokind IN ('f','p')
   AND NOT EXISTS(SELECT FROM pg_depend d WHERE d.classid='pg_proc'::regclass AND d.objid=p.oid AND d.deptype='e')),
 'function_grants', (SELECT coalesce(json_agg(json_build_object('schema',n.nspname,'name',p.proname,
   'arguments',pg_get_function_identity_arguments(p.oid),'grantor',pg_get_userbyid(a.grantor),
   'grantee',CASE WHEN a.grantee<>0 THEN pg_get_userbyid(a.grantee) END,'privilege',a.privilege_type,
   'grantable',a.is_grantable) ORDER BY n.nspname,p.proname,pg_get_function_identity_arguments(p.oid),a.grantee),'[]'::json)
   FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
   CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
   WHERE n.nspname !~ '^pg_' AND n.nspname <> 'information_schema'
   AND NOT EXISTS(SELECT FROM pg_depend d WHERE d.classid='pg_proc'::regclass AND d.objid=p.oid AND d.deptype='e')),
 'default_grants', (SELECT coalesce(json_agg(json_build_object('owner',pg_get_userbyid(d.defaclrole),
   'schema',n.nspname,'object_type',d.defaclobjtype,'grantor',pg_get_userbyid(a.grantor),
   'grantee',CASE WHEN a.grantee<>0 THEN pg_get_userbyid(a.grantee) END,'privilege',a.privilege_type,
   'grantable',a.is_grantable)),'[]'::json) FROM pg_default_acl d
   LEFT JOIN pg_namespace n ON n.oid=d.defaclnamespace CROSS JOIN LATERAL aclexplode(d.defaclacl) a),
 'event_triggers', (SELECT coalesce(json_agg(json_build_object('evtname',e.evtname,'evtevent',e.evtevent,
   'evtenabled',e.evtenabled,'function_schema',n.nspname,'function_name',p.proname,
   'owner',r.rolname,'evttags',e.evttags) ORDER BY e.evtname),'[]'::json)
   FROM pg_event_trigger e JOIN pg_proc p ON p.oid=e.evtfoid JOIN pg_namespace n ON n.oid=p.pronamespace
   JOIN pg_roles r ON r.oid=e.evtowner)
);
ROLLBACK;
