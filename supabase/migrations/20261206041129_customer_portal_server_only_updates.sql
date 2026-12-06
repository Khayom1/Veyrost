-- Customer portal is strictly customer-scoped; official updates are server-only.
alter policy "orders_read_customer_or_staff" on public.orders using (customer_id=(select auth.uid()));
alter policy "order_events_read_related" on public.order_events using (exists(select 1 from public.orders o where o.id=order_id and o.customer_id=(select auth.uid())));
alter policy "orders_staff_update" on public.orders using (false) with check (false);
revoke all privileges on public.orders, public.order_events from public, anon, authenticated;
grant select (id,customer_id,idempotency_key,project_title,description,service_type,status,budget_min,budget_max,budget_currency,deadline,created_at) on public.orders to authenticated;
grant insert (customer_name,preferred_contact,contact_value,service_type,project_title,description,budget_min,budget_max,budget_currency,deadline,privacy_consent_at,idempotency_key) on public.orders to authenticated;
grant select (order_id,event_type,status_to,message,created_at) on public.order_events to authenticated;
-- The service role retains its existing grants and bypasses customer RLS.
-- No browser role can write status or official messages, even if registered as staff.
notify pgrst, 'reload schema';
