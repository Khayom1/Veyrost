-- Read-only acceptance check. Expected output: zero rows.
-- Scope: public-schema defaults for objects created by postgres only.
-- supabase_admin is intentionally excluded: the migration role cannot alter its
-- defaults without membership/authority, and managed schemas are out of scope.
with target_roles(role_oid, role_name) as (
  values
    (to_regrole('anon')::oid, 'anon'::text),
    (to_regrole('authenticated')::oid, 'authenticated'::text)
),
exposed_defaults as (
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
)
select creator_role, object_type, grantee, privilege_type
from exposed_defaults
order by object_type, grantee, privilege_type;
