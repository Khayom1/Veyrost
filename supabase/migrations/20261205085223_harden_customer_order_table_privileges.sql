-- Production ACL hardening applied and read back on 2026-12-05.
-- RLS governs row visibility; table ACLs govern operation capability.
begin;
revoke all privileges on table public.orders, public.order_staff, public.order_events from anon, authenticated;
grant select, insert, update on table public.orders to authenticated;
grant select on table public.order_staff to authenticated;
grant select on table public.order_events to authenticated;
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
commit;
