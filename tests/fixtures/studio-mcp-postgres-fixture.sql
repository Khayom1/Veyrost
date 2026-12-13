-- Disposable local PostgreSQL fixture ONLY. Never execute against a real project.
create role anon nologin;
create role authenticated nologin;
create schema auth;
create table auth.users(id uuid primary key,is_anonymous boolean,banned_until timestamptz,deleted_at timestamptz);
create table auth.sessions(id uuid primary key,user_id uuid references auth.users(id),aal text,not_after timestamptz);
create table public.studio_projects(
 owner_id uuid not null references auth.users(id),slot smallint not null,name text not null,
 workspace jsonb not null,revision bigint not null default 1,project_id uuid not null unique,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 primary key(owner_id,slot)
);
insert into auth.users(id,is_anonymous) values
 ('11111111-1111-4111-8111-111111111111',false),
 ('22222222-2222-4222-8222-222222222222',false);
insert into auth.sessions values
 ('33333333-3333-4333-8333-333333333333','11111111-1111-4111-8111-111111111111','aal2',clock_timestamp()+interval '1 hour'),
 ('44444444-4444-4444-8444-444444444444','22222222-2222-4222-8222-222222222222','aal2',clock_timestamp()+interval '1 hour');
insert into public.studio_projects(owner_id,slot,name,workspace,project_id) values
 ('11111111-1111-4111-8111-111111111111',1,'Fixture A','{"name":"Fixture A","files":[],"active":null}','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
 ('22222222-2222-4222-8222-222222222222',1,'Fixture B','{"name":"Fixture B","files":[],"active":null}','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
alter table public.studio_projects enable row level security;
alter table public.studio_projects force row level security;
revoke all on public.studio_projects from public,anon,authenticated;
