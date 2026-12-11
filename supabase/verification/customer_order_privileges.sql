-- Read-only current server-only contract. Zero rows means no differences.
-- Check table AND column privileges: revoking a table grant alone is insufficient.
with targets(table_name, read_columns, insert_columns) as (
 values
 ('orders',array['id','customer_id','idempotency_key','project_title','description','service_type','status','budget_min','budget_max','budget_currency','deadline','created_at'],array['customer_name','preferred_contact','contact_value','service_type','project_title','description','budget_min','budget_max','budget_currency','deadline','privacy_consent_at','idempotency_key']),
 ('order_events',array['order_id','event_type','status_to','message','created_at'],array[]::text[])
), roles(role_name) as (values ('anon'),('authenticated')),
table_checks as (
 select r.role_name,t.table_name,null::text as column_name,p.privilege,
 false as expected,has_table_privilege(r.role_name,'public.'||t.table_name,p.privilege) as actual
 from targets t cross join roles r
 cross join unnest(array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) p(privilege)
), column_checks as (
 select r.role_name,t.table_name,a.attname::text as column_name,p.privilege,
 (r.role_name='authenticated' and ((p.privilege='SELECT' and a.attname=any(t.read_columns)) or (p.privilege='INSERT' and a.attname=any(t.insert_columns)))) as expected,
 has_column_privilege(r.role_name,'public.'||t.table_name,a.attname,p.privilege) as actual
 from targets t join pg_class c on c.oid=to_regclass('public.'||t.table_name)
 join pg_attribute a on a.attrelid=c.oid and a.attnum>0 and not a.attisdropped
 cross join roles r cross join unnest(array['SELECT','INSERT','UPDATE','REFERENCES']) p(privilege)
), rls_checks as (
 select 'all'::text as role_name,t.table_name,null::text as column_name,'RLS'::text as privilege,true as expected,coalesce(c.relrowsecurity,false) as actual
 from targets t left join pg_class c on c.oid=to_regclass('public.'||t.table_name)
), checks as (
 select * from table_checks union all select * from column_checks union all select * from rls_checks
)
select * from checks where expected is distinct from actual order by table_name,role_name,column_name,privilege;
