-- Restrict customer-order tables to the exact operations required by the portal.
-- RLS does not protect against TRUNCATE; remove inherited table-level capabilities
-- from authenticated users before restoring the intended row-level operations.
revoke all privileges on table public.order_staff, public.orders, public.order_events
  from anon, authenticated;

grant select on table public.order_staff to authenticated;
grant select, insert, update on table public.orders to authenticated;
grant select on table public.order_events to authenticated;

-- Anonymous access remains denied even if project-level default grants change.
revoke all privileges on table public.order_staff, public.orders, public.order_events
  from anon;

-- Explicitly document the high-impact capabilities this migration removes.
revoke truncate, trigger, references, maintain on table public.order_staff, public.orders, public.order_events
  from anon, authenticated;
