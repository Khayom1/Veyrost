-- Enforce the customer-order table ACL contract on PostgreSQL 17.
-- RLS controls rows; table ACLs separately control operations such as TRUNCATE.
revoke all privileges on table public.order_staff, public.orders, public.order_events
  from anon, authenticated;

-- Restore only the operations required by the customer portal and staff UI.
grant select on table public.order_staff to authenticated;
grant select, insert, update on table public.orders to authenticated;
grant select on table public.order_events to authenticated;

-- Keep anonymous access denied even if project-level default ACLs later change.
revoke all privileges on table public.order_staff, public.orders, public.order_events
  from anon;

-- Explicitly remove PostgreSQL 17 high-impact table capabilities.
revoke truncate, trigger, references, maintain
  on table public.order_staff, public.orders, public.order_events
  from anon, authenticated;
