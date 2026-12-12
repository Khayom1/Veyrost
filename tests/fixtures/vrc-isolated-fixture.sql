-- Extends the disposable customer ACL fixture; no external service or real user data.
create table auth.users (
 id uuid primary key,email text,email_confirmed_at timestamptz,is_anonymous boolean,
 banned_until timestamptz,deleted_at timestamptz,raw_user_meta_data jsonb
);
insert into auth.users(id,email,email_confirmed_at,is_anonymous,raw_user_meta_data) values
 ('00000000-0000-0000-0000-000000000001','fixture-a@example.invalid',now(),false,'{}'),
 ('00000000-0000-0000-0000-000000000002','fixture-b@example.invalid',now(),false,'{}');
alter table public.orders add unique(customer_id,idempotency_key);
