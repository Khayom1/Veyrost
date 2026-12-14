-- Opt-in canonical Git storage for the dedicated Studio PostgreSQL database.
-- Apply only after private recovery and operator release review. No live write
-- endpoint or login is enabled. Existing snapshot repositories are unaffected.
begin;
set local lock_timeout='2s';
set local statement_timeout='15s';
do $$ begin
 if current_database()<>'veyrost_studio' or current_setting('server_version_num')::int<170000
 or to_regnamespace('auth') is not null or to_regclass('studio_identity_private.subjects') is null
 then raise exception 'Dedicated Studio database required'; end if;
end $$;
create role studio_git_owner nologin noinherit nobypassrls;
create role studio_git_runtime nologin noinherit nobypassrls;
create role studio_git_runtime_backend nologin noinherit nobypassrls connection limit 2;
grant studio_git_runtime to studio_git_runtime_backend with inherit false,set true,admin false;
grant connect on database veyrost_studio to studio_git_runtime_backend;
alter role studio_git_runtime_backend set search_path=pg_catalog;
create schema studio_git_private;
revoke all on schema studio_git_private from public;
grant usage on schema studio_git_private to studio_git_owner,studio_git_runtime;
create function studio_git_private.owner_id() returns uuid language sql stable security invoker set search_path='' as $$
 select nullif(current_setting('studio_git.owner_id',true),'')::uuid
$$;
create function studio_git_private.valid_refs(v jsonb) returns boolean language plpgsql immutable security invoker set search_path='' as $$
declare n text; id jsonb;
begin
 if jsonb_typeof(v) is distinct from 'object' or not(v ? 'refs/heads/main')
 or (select count(*) from jsonb_object_keys(v)) not between 1 and 16 then return false; end if;
 for n,id in select key,value from jsonb_each(v) loop
  if jsonb_typeof(id) is distinct from 'string' or (id#>>'{}') !~ '^[0-9a-f]{40}$'
  or n !~ '^refs/heads/[a-z0-9][a-z0-9._/-]{0,47}$' or n like '%..%' or n like '%//%' or right(n,1) in ('/','.')
  or exists(select from unnest(string_to_array(n,'/')) s where left(s,1)='.' or right(s,5)='.lock')
  or exists(select from jsonb_object_keys(v) other where other<>n and (starts_with(other,n||'/') or starts_with(n,other||'/')))
  then return false; end if;
 end loop;
 return true;
end $$;
create table studio_git_private.repositories(
 owner_id uuid not null references studio_identity_private.subjects(id) on delete restrict,
 repository_id uuid not null default gen_random_uuid(),
 name text not null check(length(btrim(name)) between 1 and 60 and name !~ '[[:cntrl:]]'),
 revision integer not null default 1 check(revision between 1 and 128),
 refs jsonb not null check(studio_git_private.valid_refs(refs)),
 bundle bytea not null check(octet_length(bundle) between 32 and 4194304),
 digest text not null check(digest=encode(sha256(bundle),'hex')),
 created_at timestamptz not null default clock_timestamp(),
 primary key(owner_id,repository_id)
);
create table studio_git_private.audit(
 owner_id uuid not null,repository_id uuid not null,revision integer not null,
 digest text not null,refs jsonb not null,created_at timestamptz not null default clock_timestamp(),
 primary key(owner_id,repository_id,revision),
 foreign key(owner_id,repository_id) references studio_git_private.repositories on delete restrict
);
create table studio_git_private.owner_budget(
 owner_id uuid primary key references studio_identity_private.subjects(id) on delete restrict,
 bytes bigint not null check(bytes between 0 and 16777216),repositories integer not null check(repositories between 0 and 8)
);
create table studio_git_private.global_budget(
 singleton boolean primary key default true check(singleton),
 bytes bigint not null default 0 check(bytes between 0 and 67108864),
 repositories integer not null default 0 check(repositories between 0 and 100)
);
insert into studio_git_private.global_budget(singleton) values(true);
do $$ declare n text; begin
 foreach n in array array['repositories','audit','owner_budget','global_budget'] loop
  execute format('alter table studio_git_private.%I owner to studio_git_owner',n);
  execute format('alter table studio_git_private.%I enable row level security',n);
  execute format('alter table studio_git_private.%I force row level security',n);
  execute format('revoke all on studio_git_private.%I from public,studio_git_runtime,studio_git_runtime_backend',n);
  if n='global_budget' then
   execute 'create policy budget_internal on studio_git_private.global_budget for all to studio_git_owner using(true) with check(true)';
  else
   execute format('create policy owner_boundary on studio_git_private.%I for all to studio_git_owner,studio_git_runtime using(owner_id=studio_git_private.owner_id()) with check(owner_id=studio_git_private.owner_id())',n);
  end if;
 end loop;
end $$;
grant select on studio_git_private.repositories,studio_git_private.audit to studio_git_runtime;
create function studio_git_private.reserve(o uuid,delta bigint,added integer) returns void language plpgsql security invoker set search_path='' as $$
begin
 if o is distinct from studio_git_private.owner_id() or delta not between -4194304 and 4194304 or added not in (0,1)
 then raise exception 'Invalid budget' using errcode='22023'; end if;
 update studio_git_private.global_budget set bytes=bytes+delta,repositories=repositories+added
 where singleton and bytes+delta between 0 and 67108864 and repositories+added<=100;
 if not found then raise exception 'Git capacity' using errcode='54000'; end if;
 -- A negative replacement delta is legal. Insert a neutral row first so the
 -- candidate INSERT cannot violate bytes>=0 before ON CONFLICT is evaluated.
 insert into studio_git_private.owner_budget(owner_id,bytes,repositories) values(o,0,0) on conflict(owner_id) do nothing;
 update studio_git_private.owner_budget set bytes=bytes+delta,repositories=repositories+added
 where owner_id=o and bytes+delta between 0 and 16777216 and repositories+added<=8;
 if not found then raise exception 'Git capacity' using errcode='54000'; end if;
end $$;
create function studio_git_private.create_repository(n text,b bytea,f jsonb) returns uuid language plpgsql security definer set search_path='' as $$
declare o uuid:=studio_git_private.owner_id();r uuid:=gen_random_uuid();d text:=encode(sha256(b),'hex');
begin
 if o is null or b is null or octet_length(b) not between 32 and 4194304 or not studio_git_private.valid_refs(f)
 or (select count(*) from jsonb_object_keys(f))<>1 then raise exception 'Invalid Git repository' using errcode='22023'; end if;
 perform studio_git_private.reserve(o,octet_length(b),1);
 insert into studio_git_private.repositories(owner_id,repository_id,name,bundle,refs,digest) values(o,r,btrim(n),b,f,d);
 insert into studio_git_private.audit(owner_id,repository_id,revision,digest,refs) values(o,r,1,d,f);
 return r;
end $$;
create function studio_git_private.commit_bundle(r uuid,expected integer,ref text,old_id text,new_id text,b bytea,f jsonb) returns integer language plpgsql security definer set search_path='' as $$
declare o uuid:=studio_git_private.owner_id();prior studio_git_private.repositories%rowtype;d text:=encode(sha256(b),'hex');
begin
 select * into prior from studio_git_private.repositories where owner_id=o and repository_id=r for update;
 if not found then raise exception 'Git access denied' using errcode='42501'; end if;
 if expected is distinct from prior.revision or old_id is distinct from coalesce(prior.refs->>ref,repeat('0',40))
 then raise exception 'Git revision conflict' using errcode='40001'; end if;
 if prior.revision>=128 then raise exception 'Git history capacity' using errcode='54000'; end if;
 if ref='refs/heads/main' or old_id is null or new_id is null or new_id=repeat('0',40) or old_id=new_id
 or b is null or octet_length(b) not between 32 and 4194304 or not studio_git_private.valid_refs(f)
 or f->>ref is distinct from new_id or (prior.refs-ref) is distinct from (f-ref)
 then raise exception 'Git update denied' using errcode='42501'; end if;
 perform studio_git_private.reserve(o,octet_length(b)-octet_length(prior.bundle),0);
 update studio_git_private.repositories set bundle=b,refs=f,digest=d,revision=prior.revision+1 where owner_id=o and repository_id=r;
 insert into studio_git_private.audit(owner_id,repository_id,revision,digest,refs) values(o,r,prior.revision+1,d,f);
 return prior.revision+1;
end $$;
do $$ declare p regprocedure;begin
 for p in select oid::regprocedure from pg_proc where pronamespace='studio_git_private'::regnamespace loop
  execute format('alter function %s owner to studio_git_owner',p);
  execute format('revoke all on function %s from public,studio_git_runtime,studio_git_runtime_backend',p);
 end loop;
end $$;
grant execute on function studio_git_private.owner_id(),studio_git_private.valid_refs(jsonb),
 studio_git_private.create_repository(text,bytea,jsonb),
 studio_git_private.commit_bundle(uuid,integer,text,text,text,bytea,jsonb) to studio_git_runtime;
commit;
