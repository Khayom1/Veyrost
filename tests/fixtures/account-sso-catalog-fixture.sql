-- Run only in the disposable network-disabled CI database.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin;
create role authenticator nologin;
create schema auth;
create schema storage;
grant usage on schema public, auth, storage to authenticated;
grant usage on schema auth to anon, service_role;
create function auth.jwt() returns jsonb language sql stable security invoker
set search_path='' as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;
create table auth.oauth_clients (client_id uuid primary key);
create table public.sso_fixture (id integer primary key, owner_id text not null);
create table storage.objects (id integer primary key, owner_id text not null);
alter table public.sso_fixture enable row level security;
alter table storage.objects enable row level security;
grant select, insert, update, delete on public.sso_fixture, storage.objects to authenticated;
create policy owner_only on public.sso_fixture for all to authenticated
using (owner_id=(select auth.jwt()->>'sub')) with check (owner_id=(select auth.jwt()->>'sub'));
create policy owner_only on storage.objects for all to authenticated
using (owner_id=(select auth.jwt()->>'sub')) with check (owner_id=(select auth.jwt()->>'sub'));
insert into public.sso_fixture values (1,'owner-a'),(2,'owner-b');
insert into storage.objects values (1,'owner-a'),(2,'owner-b');
