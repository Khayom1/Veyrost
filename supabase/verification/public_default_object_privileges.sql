-- Read-only acceptance check. Expected output: zero rows.
-- Scope: postgres-created public objects plus the effective global PUBLIC
-- function default. When no explicit global default ACL row exists, PostgreSQL's
-- built-in function default is EXECUTE for PUBLIC (acldefault fallback).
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
    'postgres'::text as creator_role,
    'f'::"char" as object_type,
    'PUBLIC'::text as grantee,
    acl.privilege_type
  from (select 'postgres'::regrole::oid as role_oid) creator
  left join pg_default_acl d
    on d.defaclrole = creator.role_oid
   and d.defaclobjtype = 'f'
   and d.defaclnamespace = 0
  cross join lateral aclexplode(coalesce(d.defaclacl, acldefault('f', creator.role_oid))) acl
  where acl.grantee = 0
    and acl.privilege_type = 'EXECUTE'
)
select creator_role, object_type, grantee, privilege_type
from public_schema_api_defaults
union all
select creator_role, object_type, grantee, privilege_type
from global_public_function_defaults
order by object_type, grantee, privilege_type;
