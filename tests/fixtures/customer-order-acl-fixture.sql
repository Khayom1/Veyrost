-- Disposable PostgreSQL fixture, not a production schema or a full Supabase emulator.
create role anon nologin;
create role authenticated nologin;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('fixture.uid',true),'')::uuid $$;
grant usage on schema auth,public to anon,authenticated;
grant execute on function auth.uid() to anon,authenticated;
create table public.order_staff (
 user_id uuid primary key, role text not null, is_active boolean not null
);
alter table public.order_staff enable row level security;
create policy "order_staff_read_self" on public.order_staff for select to authenticated using(user_id=(select auth.uid()));
grant all on public.order_staff to anon,authenticated;
insert into public.order_staff values ('00000000-0000-0000-0000-000000000001','fixture',true);
alter default privileges for role postgres in schema public grant all on tables to anon,authenticated;
create table public.orders (
 id uuid primary key,customer_id uuid not null,idempotency_key text,project_title text,description text,service_type text,status text,budget_min numeric,budget_max numeric,budget_currency text,deadline date,created_at timestamptz,
 customer_name text,preferred_contact text,contact_value text,privacy_consent_at timestamptz,customer_email text,assigned_agent text
);
create table public.order_events (
 id uuid primary key,order_id uuid references public.orders(id),event_type text,status_to text,message text,created_at timestamptz,actor_id uuid,status_from text
);
alter table public.orders enable row level security;
alter table public.order_events enable row level security;
create policy "orders_read_customer_or_staff" on public.orders for select to authenticated using (true);
create policy "orders_staff_update" on public.orders for update to authenticated using (true) with check (true);
create policy "order_events_read_related" on public.order_events for select to authenticated using (true);
grant select,insert,update on public.orders to authenticated;
grant select on public.order_events to authenticated;
grant select on public.orders,public.order_events to anon;
insert into public.orders(id,customer_id,project_title,status) values
 ('00000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-000000000001','fixture A','submitted'),
 ('00000000-0000-0000-0000-000000000022','00000000-0000-0000-0000-000000000002','fixture B','submitted');
insert into public.order_events(id,order_id,event_type) values
 ('00000000-0000-0000-0000-000000000111','00000000-0000-0000-0000-000000000011','submitted'),
 ('00000000-0000-0000-0000-000000000222','00000000-0000-0000-0000-000000000022','submitted');
-- Reproduce legacy automatic defaults only in the disposable cluster.
alter default privileges for role postgres in schema public grant usage on sequences to anon,authenticated;
alter default privileges for role postgres in schema public grant execute on functions to anon,authenticated;
