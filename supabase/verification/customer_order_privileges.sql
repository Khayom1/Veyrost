-- Read-only post-migration acceptance check for the customer-order privilege contract.
-- Expected output: zero rows. Any row indicates an unexpected effective privilege.
with expected(role_name, table_name, privilege_name, expected_privilege) as (
  values
    ('anon', 'orders', 'SELECT', false),
    ('anon', 'orders', 'INSERT', false),
    ('anon', 'orders', 'UPDATE', false),
    ('anon', 'orders', 'DELETE', false),
    ('anon', 'orders', 'TRUNCATE', false),
    ('anon', 'orders', 'REFERENCES', false),
    ('anon', 'orders', 'TRIGGER', false),
    ('anon', 'orders', 'MAINTAIN', false),
    ('anon', 'order_staff', 'SELECT', false),
    ('anon', 'order_staff', 'INSERT', false),
    ('anon', 'order_staff', 'UPDATE', false),
    ('anon', 'order_staff', 'DELETE', false),
    ('anon', 'order_staff', 'TRUNCATE', false),
    ('anon', 'order_staff', 'REFERENCES', false),
    ('anon', 'order_staff', 'TRIGGER', false),
    ('anon', 'order_staff', 'MAINTAIN', false),
    ('anon', 'order_events', 'SELECT', false),
    ('anon', 'order_events', 'INSERT', false),
    ('anon', 'order_events', 'UPDATE', false),
    ('anon', 'order_events', 'DELETE', false),
    ('anon', 'order_events', 'TRUNCATE', false),
    ('anon', 'order_events', 'REFERENCES', false),
    ('anon', 'order_events', 'TRIGGER', false),
    ('anon', 'order_events', 'MAINTAIN', false),
    ('authenticated', 'orders', 'SELECT', true),
    ('authenticated', 'orders', 'INSERT', true),
    ('authenticated', 'orders', 'UPDATE', true),
    ('authenticated', 'orders', 'DELETE', false),
    ('authenticated', 'orders', 'TRUNCATE', false),
    ('authenticated', 'orders', 'REFERENCES', false),
    ('authenticated', 'orders', 'TRIGGER', false),
    ('authenticated', 'orders', 'MAINTAIN', false),
    ('authenticated', 'order_staff', 'SELECT', true),
    ('authenticated', 'order_staff', 'INSERT', false),
    ('authenticated', 'order_staff', 'UPDATE', false),
    ('authenticated', 'order_staff', 'DELETE', false),
    ('authenticated', 'order_staff', 'TRUNCATE', false),
    ('authenticated', 'order_staff', 'REFERENCES', false),
    ('authenticated', 'order_staff', 'TRIGGER', false),
    ('authenticated', 'order_staff', 'MAINTAIN', false),
    ('authenticated', 'order_events', 'SELECT', true),
    ('authenticated', 'order_events', 'INSERT', false),
    ('authenticated', 'order_events', 'UPDATE', false),
    ('authenticated', 'order_events', 'DELETE', false),
    ('authenticated', 'order_events', 'TRUNCATE', false),
    ('authenticated', 'order_events', 'REFERENCES', false),
    ('authenticated', 'order_events', 'TRIGGER', false),
    ('authenticated', 'order_events', 'MAINTAIN', false)
),
actual as (
  select e.*,
         has_table_privilege(e.role_name, format('public.%I', e.table_name), e.privilege_name) as actual_privilege
  from expected e
)
select role_name, table_name, privilege_name,
       expected_privilege, actual_privilege
from actual
where actual_privilege is distinct from expected_privilege
order by role_name, table_name, privilege_name;
