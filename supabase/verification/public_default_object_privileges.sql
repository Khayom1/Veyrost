-- Read-only acceptance check. Expected output: zero rows.
-- Scope: postgres-created public objects plus the global PUBLIC function default.
-- The global PUBLIC check is required because PostgreSQL's built-in function
-- EXECUTE default is inherited by every schema; a per-schema REVOKE cannot
-- cancel that global grant.
-- supabase_admin and managed-schema-specific defaults are intentionally excluded.
with target_roles(role_oid, role_name) as (
  values
    (to_regrole('anon')::oid, 'anon'::text),
    (to_regrole('authenticated')::oid, 'authenticated'::text)
),
public_schema_api_defaults as (
  select
    d.defaclrole::regrole::text as creator_role,
    d.defaclobjtype as object_type,
    tr.role_name as grantee,
    acl.privilege_type
  from pg_default_acl d
  join pg_namespace n on n.oid = d.defaclnamespace
  cross join lateral aclexplode(d.defaclacl) acl
  join target_roles tr on tr.role_oid = acl.grantee
  where d.defaclrole = 'postgres'::regrole
    and n.nspname = 'public'
    and d.defaclobjtype in ('S', 'f')
),
global_public_function_defaults as (
  select
    d.defaclrole::regrole::text as creator_role,
    d.defaclobjtype as object_type,
    'PUBLIC'::text as grantee,
    acl.privilege_type
  from pg_default_acl d
  cross join lateral aclexplode(d.defaclacl) acl
  where d.defaclrole = 'postgres'::regrole
    and d.defaclnamespace = 0
    and d.defaclobjtype = 'f'
    and acl.grantee = 0
    and acl.privilege_type = 'EXECUTE'
)
select creator_role, object_type, grantee, privilege_type
from public_schema_api_defaults
union all
select creator_role, object_type, grantee, privilege_type
from global_public_function_defaults
order by object_type, grantee, privilege_type;
