-- Isolated candidate; do not apply to the live database. No public API.
begin;
set local lock_timeout='3s';
set local statement_timeout='15s';
create role studio_repo_owner nologin noinherit nobypassrls;
create role studio_repo_runtime nologin noinherit nobypassrls;
create schema studio_repo_private;
revoke all on schema studio_repo_private from public, anon, authenticated;
grant usage on schema studio_repo_private to studio_repo_owner, studio_repo_runtime;
create function studio_repo_private.bound_owner() returns uuid language sql stable security invoker set search_path='' as $$
 select nullif(current_setting('studio_repo.owner_id',true),'')::uuid
$$;
create function studio_repo_private.valid_ref(p text) returns boolean language sql immutable security invoker set search_path='' as $$
 select coalesce(length(p) between 1 and 48 and p ~ '^[a-z0-9][a-z0-9._/-]*$'
 and p not like '%..%' and p not like '%//%' and right(p,1) not in ('/','.')
 and p <> 'head' and not exists(select 1 from unnest(string_to_array(p,'/')) s where left(s,1)='.' or right(s,5)='.lock'),false)
$$;
create function studio_repo_private.valid_workspace(w jsonb) returns boolean language plpgsql immutable security invoker set search_path='' as $$
declare f jsonb; p text; paths text[]:=array[]::text[]; prior text; a text;
begin
 if jsonb_typeof(w) is distinct from 'object' or octet_length(w::text)>450000 then return false; end if;
 if (select count(*) from jsonb_object_keys(w))<>3 or not(w ?& array['name','files','active']) or jsonb_typeof(w->'name') is distinct from 'string' or length(btrim(w->>'name')) not between 1 and 60 or jsonb_typeof(w->'files') is distinct from 'array' then return false; end if;
 if jsonb_array_length(w->'files')>30 then return false; end if;
 for f in select value from jsonb_array_elements(w->'files') loop
  if jsonb_typeof(f) is distinct from 'object' then return false; end if;
  if (select count(*) from jsonb_object_keys(f))<>2 or jsonb_typeof(f->'path') is distinct from 'string' or jsonb_typeof(f->'source') is distinct from 'string' then return false; end if;
  p:=f->>'path';
  if length(p) not between 1 and 100 or p !~ '^[A-Za-z0-9_.-]+(/[A-Za-z0-9_.-]+)*$' or octet_length(f->>'source')>65536
     or exists(select 1 from unnest(string_to_array(lower(p),'/')) s where s in ('.','..','.git','.env') or left(s,5)='.env.') then return false; end if;
  foreach prior in array paths loop
   if lower(p)=lower(prior) or starts_with(lower(p),lower(prior)||'/') or starts_with(lower(prior),lower(p)||'/') then return false; end if;
  end loop;
  paths:=array_append(paths,p);
 end loop;
 if cardinality(paths)=0 then return jsonb_typeof(w->'active')='null'; end if;
 a:=w->>'active'; return coalesce(jsonb_typeof(w->'active')='string' and a=any(paths),false);
end $$;
-- Pilot logical-source admission ledger; not a billing meter. No automatic refund.
-- Global counters have no tenant IDs; only the NOLOGIN definer owner can access them.
create table studio_repo_private.global_budget(
 singleton boolean primary key default true check(singleton),
 source_bytes bigint not null default 0 check(source_bytes between 0 and 52428800),
 repositories integer not null default 0 check(repositories between 0 and 100)
);
insert into studio_repo_private.global_budget(singleton) values(true);
alter table studio_repo_private.global_budget owner to studio_repo_owner;
revoke all on studio_repo_private.global_budget from public,anon,authenticated,studio_repo_runtime;
create table studio_repo_private.owner_budget(
 owner_id uuid primary key references auth.users(id) on delete cascade,
 source_bytes bigint not null check(source_bytes between 0 and 10485760),
 repositories integer not null check(repositories between 0 and 10)
);
alter table studio_repo_private.owner_budget owner to studio_repo_owner;
alter table studio_repo_private.owner_budget enable row level security;
alter table studio_repo_private.owner_budget force row level security;
create policy budget_owner_boundary on studio_repo_private.owner_budget for all to studio_repo_owner using(owner_id=studio_repo_private.bound_owner()) with check(owner_id=studio_repo_private.bound_owner());
revoke all on studio_repo_private.owner_budget from public,anon,authenticated,studio_repo_runtime;
-- Atomic reservations serialize cross-tenant writes without revealing other owners.
-- A failed later write rolls back both counters with the source transaction.
create function studio_repo_private.reserve_budget(o uuid,b bigint,new_repo boolean) returns void
language plpgsql security invoker set search_path='' as $$
declare n integer;
begin
 if o is null or o is distinct from studio_repo_private.bound_owner() or b is null or b not between 1 and 450000 or new_repo is null then raise exception 'repository capacity unavailable' using errcode='54000'; end if;
 n:=case when new_repo then 1 else 0 end;
 update studio_repo_private.global_budget set source_bytes=source_bytes+b,repositories=repositories+n
 where singleton and source_bytes<=52428800-b and repositories<=100-n;
 if not found then raise exception 'repository capacity unavailable' using errcode='54000'; end if;
 insert into studio_repo_private.owner_budget as q(owner_id,source_bytes,repositories) values(o,b,n)
 on conflict(owner_id) do update set source_bytes=q.source_bytes+excluded.source_bytes,repositories=q.repositories+excluded.repositories
 where q.source_bytes<=10485760-excluded.source_bytes and q.repositories<=10-excluded.repositories;
 if not found then raise exception 'repository capacity unavailable' using errcode='54000'; end if;
end $$;
create table studio_repo_private.repositories(
 owner_id uuid not null references auth.users(id) on delete cascade,
 repository_id uuid not null default gen_random_uuid(),
 name text not null check(length(btrim(name)) between 1 and 60),
 revision bigint not null default 1 check(revision>0),
 created_at timestamptz not null default clock_timestamp(),
 primary key(owner_id,repository_id)
);
create table studio_repo_private.commits(
 owner_id uuid not null, repository_id uuid not null, commit_id uuid not null default gen_random_uuid(),
 parent_id uuid, workspace jsonb not null check(studio_repo_private.valid_workspace(workspace)),
 content_sha256 text not null check(content_sha256=encode(sha256(convert_to(workspace::text,'UTF8')),'hex')),
 message text not null check(length(btrim(message)) between 1 and 120 and message !~ '[[:cntrl:]]'),
 created_at timestamptz not null default clock_timestamp(),
 primary key(owner_id,repository_id,commit_id),
 foreign key(owner_id,repository_id) references studio_repo_private.repositories on delete cascade,
 foreign key(owner_id,repository_id,parent_id) references studio_repo_private.commits,
 check(parent_id is null or parent_id<>commit_id)
);
create unique index studio_repo_one_root on studio_repo_private.commits(owner_id,repository_id) where parent_id is null;
create table studio_repo_private.refs(
 owner_id uuid not null, repository_id uuid not null,
 name text not null check(studio_repo_private.valid_ref(name)), head uuid not null,
 protected boolean not null default false check(name<>'main' or protected),
 primary key(owner_id,repository_id,name),
 foreign key(owner_id,repository_id,head) references studio_repo_private.commits
);
create table studio_repo_private.pulls(
 owner_id uuid not null, repository_id uuid not null, pull_id uuid not null default gen_random_uuid(),
 source_ref text not null, target_ref text not null, source_head uuid not null, target_head uuid not null,
 title text not null check(length(btrim(title)) between 1 and 120 and title !~ '[[:cntrl:]]'),
 state text not null default 'open' check(state in ('open','merged','closed')),
 created_at timestamptz not null default clock_timestamp(),
 primary key(owner_id,repository_id,pull_id),
 foreign key(owner_id,repository_id,source_ref) references studio_repo_private.refs,
 foreign key(owner_id,repository_id,target_ref) references studio_repo_private.refs,
 foreign key(owner_id,repository_id,source_head) references studio_repo_private.commits,
 foreign key(owner_id,repository_id,target_head) references studio_repo_private.commits,
 check(source_ref<>target_ref and source_head<>target_head)
);
create unique index studio_repo_open_pair on studio_repo_private.pulls(owner_id,repository_id,source_ref,target_ref) where state='open';
create table studio_repo_private.tags(
 owner_id uuid not null, repository_id uuid not null,
 name text not null check(studio_repo_private.valid_ref(name)),
 commit_id uuid not null, created_at timestamptz not null default clock_timestamp(),
 primary key(owner_id,repository_id,name),
 foreign key(owner_id,repository_id,commit_id) references studio_repo_private.commits
);
create table studio_repo_private.audit(
 owner_id uuid not null, repository_id uuid not null, revision bigint not null check(revision>0),
 event text not null check(event in ('create','branch','commit','pull','merge','close','tag','rename','branch_rename','branch_remove','pull_refresh')),
 occurred_at timestamptz not null default clock_timestamp(),
 primary key(owner_id,repository_id,revision),
 foreign key(owner_id,repository_id) references studio_repo_private.repositories on delete cascade
);
do $$
declare n text;
begin
 foreach n in array array['repositories','commits','refs','pulls','tags','audit'] loop
  execute format('alter table studio_repo_private.%I owner to studio_repo_owner',n);
  execute format('alter table studio_repo_private.%I enable row level security',n);
  execute format('alter table studio_repo_private.%I force row level security',n);
  execute format('revoke all on studio_repo_private.%I from public,anon,authenticated,studio_repo_runtime',n);
  execute format('create policy owner_boundary on studio_repo_private.%I for all to studio_repo_owner,studio_repo_runtime using (owner_id=studio_repo_private.bound_owner()) with check(owner_id=studio_repo_private.bound_owner())',n);
  execute format('grant select on studio_repo_private.%I to studio_repo_runtime',n);
 end loop;
end $$;
-- The trusted ingress authenticates a live MFA session and binds owner in
-- a transaction-local setting. Never expose this runtime role or SQL to clients.
-- Mutators execute as a dedicated NOLOGIN, NOBYPASSRLS table owner with FORCE RLS.
create function studio_repo_private.lock_repo(r uuid,expected bigint) returns uuid
language plpgsql security invoker set search_path='' as $$
declare o uuid:=studio_repo_private.bound_owner(); rev bigint;
begin
 if o is null then raise exception 'repository unavailable' using errcode='42501'; end if;
 select revision into rev from studio_repo_private.repositories where owner_id=o and repository_id=r for update;
 if not found then raise exception 'repository unavailable' using errcode='42501'; end if;
 if expected is null or rev<>expected then raise exception 'repository revision conflict' using errcode='40001'; end if;
 return o;
end $$;
create function studio_repo_private.bump(o uuid,r uuid,e text) returns bigint
language plpgsql security invoker set search_path='' as $$
declare rev bigint;
begin
 update studio_repo_private.repositories set revision=revision+1 where owner_id=o and repository_id=r returning revision into rev;
 insert into studio_repo_private.audit(owner_id,repository_id,revision,event) values(o,r,rev,e);
 return rev;
end $$;
create function studio_repo_private.ancestor(o uuid,r uuid,a uuid,b uuid) returns boolean
language sql stable security invoker set search_path='' as $$
 with recursive history(id,parent) as (
  select commit_id,parent_id from studio_repo_private.commits where owner_id=o and repository_id=r and commit_id=b
  union
  select c.commit_id,c.parent_id from studio_repo_private.commits c join history h on c.commit_id=h.parent where c.owner_id=o and c.repository_id=r
 ) select exists(select 1 from history where id=a)
$$;
create function studio_repo_private.create_repository(n text,w jsonb) returns table(repository_id uuid,head uuid,revision bigint)
language plpgsql security definer set search_path='' as $$
declare o uuid:=studio_repo_private.bound_owner(); r uuid:=gen_random_uuid(); h uuid:=gen_random_uuid();
begin
 if o is null then raise exception 'repository unavailable' using errcode='42501'; end if;
 if n is null or length(btrim(n)) not between 1 and 60 or not studio_repo_private.valid_workspace(w) then raise exception 'invalid repository' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtextextended(o::text,70219));
 if (select count(*) from studio_repo_private.repositories q where q.owner_id=o)>=10 then raise exception 'repository quota' using errcode='54000'; end if;
 perform studio_repo_private.reserve_budget(o,octet_length(w::text),true);
 insert into studio_repo_private.repositories(owner_id,repository_id,name) values(o,r,btrim(n));
 insert into studio_repo_private.commits(owner_id,repository_id,commit_id,workspace,content_sha256,message) values(o,r,h,w,encode(sha256(convert_to(w::text,'UTF8')),'hex'),'Initial snapshot');
 insert into studio_repo_private.refs(owner_id,repository_id,name,head,protected) values(o,r,'main',h,true);
 insert into studio_repo_private.audit(owner_id,repository_id,revision,event) values(o,r,1,'create');
 return query select r,h,1::bigint;
end $$;
create function studio_repo_private.create_branch(r uuid,expected bigint,n text,start_commit uuid) returns bigint
language plpgsql security definer set search_path='' as $$
declare o uuid:=studio_repo_private.lock_repo(r,expected);
begin
 if not studio_repo_private.valid_ref(n) or not exists(select 1 from studio_repo_private.commits where owner_id=o and repository_id=r and commit_id=start_commit) then raise exception 'invalid branch' using errcode='22023'; end if;
 if (select count(*) from studio_repo_private.refs where owner_id=o and repository_id=r)>=16 then raise exception 'branch quota' using errcode='54000'; end if;
 if exists(select 1 from studio_repo_private.refs where owner_id=o and repository_id=r and (name=n or starts_with(name,n||'/') or starts_with(n,name||'/'))) then raise exception 'branch conflict' using errcode='23505'; end if;
 insert into studio_repo_private.refs(owner_id,repository_id,name,head) values(o,r,n,start_commit);
 return studio_repo_private.bump(o,r,'branch');
end $$;
create function studio_repo_private.append_commit(r uuid,expected bigint,n text,expected_head uuid,w jsonb,msg text) returns table(head uuid,revision bigint)
language plpgsql security definer set search_path='' as $$
declare o uuid:=studio_repo_private.lock_repo(r,expected); old_head uuid; locked boolean; h uuid:=gen_random_uuid(); digest text; rev bigint;
begin
 select f.head,f.protected into old_head,locked from studio_repo_private.refs f where f.owner_id=o and f.repository_id=r and f.name=n;
 if not found or expected_head is distinct from old_head then raise exception 'branch conflict' using errcode='40001'; end if;
 if locked then raise exception 'protected branch' using errcode='42501'; end if;
 if not studio_repo_private.valid_workspace(w) or msg is null or length(btrim(msg)) not between 1 and 120 or msg ~ '[[:cntrl:]]' then raise exception 'invalid snapshot' using errcode='22023'; end if;
 if (select count(*) from studio_repo_private.commits where owner_id=o and repository_id=r)>=32 or (select coalesce(sum(octet_length(workspace::text)),0) from studio_repo_private.commits where owner_id=o and repository_id=r)+octet_length(w::text)>5242880 then raise exception 'history quota' using errcode='54000'; end if;
 digest:=encode(sha256(convert_to(w::text,'UTF8')),'hex');
 if exists(select 1 from studio_repo_private.commits where owner_id=o and repository_id=r and commit_id=old_head and content_sha256=digest and workspace=w) then raise exception 'no change' using errcode='22023'; end if;
 perform studio_repo_private.reserve_budget(o,octet_length(w::text),false);
 insert into studio_repo_private.commits(owner_id,repository_id,commit_id,parent_id,workspace,content_sha256,message) values(o,r,h,old_head,w,digest,btrim(msg));
 update studio_repo_private.refs f set head=h where f.owner_id=o and f.repository_id=r and f.name=n;
 rev:=studio_repo_private.bump(o,r,'commit');return query select h,rev;
end $$;
create function studio_repo_private.open_pull(r uuid,expected bigint,s text,t text,sh uuid,th uuid,subject text) returns table(pull_id uuid,revision bigint)
language plpgsql security definer set search_path='' as $$
declare o uuid:=studio_repo_private.lock_repo(r,expected); pid uuid:=gen_random_uuid(); rev bigint;
begin
 if s is null or t is null or s=t or sh is null or th is null or sh=th or subject is null or length(btrim(subject)) not between 1 and 120 or subject ~ '[[:cntrl:]]'
 or not exists(select 1 from studio_repo_private.refs where owner_id=o and repository_id=r and name=s and head=sh)
 or not exists(select 1 from studio_repo_private.refs where owner_id=o and repository_id=r and name=t and head=th)
 or studio_repo_private.ancestor(o,r,sh,th) then raise exception 'invalid proposal' using errcode='22023'; end if;
 if (select count(*) from studio_repo_private.pulls where owner_id=o and repository_id=r)>=64 then raise exception 'proposal quota' using errcode='54000'; end if;
 insert into studio_repo_private.pulls(owner_id,repository_id,pull_id,source_ref,target_ref,source_head,target_head,title) values(o,r,pid,s,t,sh,th,btrim(subject));
 rev:=studio_repo_private.bump(o,r,'pull');return query select pid,rev;
end $$;
create function studio_repo_private.decide_pull(r uuid,expected bigint,pid uuid,sh uuid,th uuid,approve boolean) returns bigint
language plpgsql security definer set search_path='' as $$
declare o uuid:=studio_repo_private.lock_repo(r,expected); p studio_repo_private.pulls%rowtype;
begin
 select * into p from studio_repo_private.pulls where owner_id=o and repository_id=r and pull_id=pid;
 if not found or p.state<>'open' or approve is null or p.source_head is distinct from sh or p.target_head is distinct from th then raise exception 'proposal conflict' using errcode='40001'; end if;
 if approve then
  if not exists(select 1 from studio_repo_private.refs where owner_id=o and repository_id=r and name=p.source_ref and head=sh)
     or not exists(select 1 from studio_repo_private.refs where owner_id=o and repository_id=r and name=p.target_ref and head=th)
     or not studio_repo_private.ancestor(o,r,th,sh) then raise exception 'proposal conflict' using errcode='40001'; end if;
  update studio_repo_private.refs set head=sh where owner_id=o and repository_id=r and name=p.target_ref;
 end if;
 update studio_repo_private.pulls set state=case when approve then 'merged' else 'closed' end where owner_id=o and repository_id=r and pull_id=pid;
 return studio_repo_private.bump(o,r,case when approve then 'merge' else 'close' end);
end $$;
-- Non-destructive lifecycle operations on the same revision and tenant boundary.
create function studio_repo_private.create_tag(r uuid,expected bigint,n text,pin uuid) returns bigint
language plpgsql security definer set search_path='' as $$
declare o uuid:=studio_repo_private.lock_repo(r,expected);
begin
 if not studio_repo_private.valid_ref(n) or not exists(select 1 from studio_repo_private.commits where owner_id=o and repository_id=r and commit_id=pin) then raise exception 'invalid tag' using errcode='22023'; end if;
 if (select count(*) from studio_repo_private.tags where owner_id=o and repository_id=r)>=64 then raise exception 'tag quota' using errcode='54000'; end if;
 if exists(select 1 from studio_repo_private.tags where owner_id=o and repository_id=r and (name=n or starts_with(name,n||'/') or starts_with(n,name||'/'))) then raise exception 'tag conflict' using errcode='23505'; end if;
 insert into studio_repo_private.tags(owner_id,repository_id,name,commit_id) values(o,r,n,pin);
 return studio_repo_private.bump(o,r,'tag');
end $$;
create function studio_repo_private.rename_repository(r uuid,expected bigint,n text) returns bigint
language plpgsql security definer set search_path='' as $$
declare o uuid:=studio_repo_private.lock_repo(r,expected);
begin
 if n is null or length(btrim(n)) not between 1 and 60 or n ~ '[[:cntrl:]]' then raise exception 'invalid name' using errcode='22023'; end if;
 update studio_repo_private.repositories set name=btrim(n) where owner_id=o and repository_id=r and name<>btrim(n);
 if not found then raise exception 'no change' using errcode='22023'; end if;
 return studio_repo_private.bump(o,r,'rename');
end $$;
create function studio_repo_private.fork_snapshot(r uuid,pin uuid,n text) returns table(repository_id uuid,head uuid,revision bigint)
language plpgsql security definer set search_path='' as $$
declare o uuid:=studio_repo_private.bound_owner(); w jsonb;
begin
 if o is null then raise exception 'repository unavailable' using errcode='42501'; end if;
 select workspace into w from studio_repo_private.commits c where c.owner_id=o and c.repository_id=r and c.commit_id=pin;
 if not found then raise exception 'repository unavailable' using errcode='42501'; end if;
 if n is null or length(btrim(n)) not between 1 and 60 or n ~ '[[:cntrl:]]' then raise exception 'invalid name' using errcode='22023'; end if;
 return query select x.repository_id,x.head,x.revision from studio_repo_private.create_repository(n,w) x;
end $$;
create function studio_repo_private.restore_snapshot(r uuid,expected bigint,n text,expected_head uuid,pin uuid,msg text) returns table(head uuid,revision bigint)
language plpgsql security definer set search_path='' as $$
declare o uuid:=studio_repo_private.lock_repo(r,expected); w jsonb;
begin
 select workspace into w from studio_repo_private.commits c where c.owner_id=o and c.repository_id=r and c.commit_id=pin;
 if not found then raise exception 'invalid snapshot' using errcode='22023'; end if;
 return query select x.head,x.revision from studio_repo_private.append_commit(r,expected,n,expected_head,w,msg) x;
end $$;

-- Revision-pinned branch lifecycle and review renewal. Never rewrite history.
create function studio_repo_private.rename_branch(r uuid,expected bigint,n text,pin uuid,next_name text) returns bigint
language plpgsql security definer set search_path='' as $$
declare o uuid:=studio_repo_private.lock_repo(r,expected); old_head uuid; locked boolean;
begin
 select head,protected into old_head,locked from studio_repo_private.refs where owner_id=o and repository_id=r and name=n;
 if not found or pin is distinct from old_head then raise exception 'branch conflict' using errcode='40001';end if;
 if locked or n='main' then raise exception 'protected branch' using errcode='42501';end if;
 if not studio_repo_private.valid_ref(next_name) or n=next_name then raise exception 'invalid branch' using errcode='22023';end if;
 if exists(select 1 from studio_repo_private.pulls where owner_id=o and repository_id=r and (source_ref=n or target_ref=n)) then raise exception 'branch retained by review' using errcode='23505';end if;
 if exists(select 1 from studio_repo_private.refs where owner_id=o and repository_id=r and name<>n and (name=next_name or starts_with(name,next_name||'/') or starts_with(next_name,name||'/'))) then raise exception 'branch conflict' using errcode='23505';end if;
 update studio_repo_private.refs set name=next_name where owner_id=o and repository_id=r and name=n;
 return studio_repo_private.bump(o,r,'branch_rename');
end $$;
create function studio_repo_private.remove_branch(r uuid,expected bigint,n text,pin uuid) returns bigint
language plpgsql security definer set search_path='' as $$
declare o uuid:=studio_repo_private.lock_repo(r,expected); old_head uuid; locked boolean; main_head uuid;
begin
 select head,protected into old_head,locked from studio_repo_private.refs where owner_id=o and repository_id=r and name=n;
 if not found or pin is distinct from old_head then raise exception 'branch conflict' using errcode='40001';end if;
 if locked or n='main' then raise exception 'protected branch' using errcode='42501';end if;
 select head into main_head from studio_repo_private.refs where owner_id=o and repository_id=r and name='main';
 if main_head is null or not studio_repo_private.ancestor(o,r,old_head,main_head) or exists(select 1 from studio_repo_private.pulls where owner_id=o and repository_id=r and (source_ref=n or target_ref=n)) then raise exception 'branch history retained' using errcode='23505';end if;
 delete from studio_repo_private.refs where owner_id=o and repository_id=r and name=n;
 return studio_repo_private.bump(o,r,'branch_remove');
end $$;
create function studio_repo_private.refresh_pull(r uuid,expected bigint,pid uuid,old_sh uuid,old_th uuid,new_sh uuid,new_th uuid) returns table(pull_id uuid,revision bigint)
language plpgsql security definer set search_path='' as $$
declare o uuid:=studio_repo_private.lock_repo(r,expected); p studio_repo_private.pulls%rowtype; next_id uuid:=gen_random_uuid(); v bigint;
begin
 select q.* into p from studio_repo_private.pulls q where q.owner_id=o and q.repository_id=r and q.pull_id=pid;
 if not found or p.state<>'open' or old_sh is distinct from p.source_head or old_th is distinct from p.target_head or (old_sh=new_sh and old_th=new_th)
  or new_sh is null or new_th is null or new_sh=new_th
  or not exists(select 1 from studio_repo_private.refs where owner_id=o and repository_id=r and name=p.source_ref and head=new_sh)
  or not exists(select 1 from studio_repo_private.refs where owner_id=o and repository_id=r and name=p.target_ref and head=new_th)
  or studio_repo_private.ancestor(o,r,new_sh,new_th) then raise exception 'proposal conflict' using errcode='40001';end if;
 if (select count(*) from studio_repo_private.pulls where owner_id=o and repository_id=r)>=64 then raise exception 'proposal quota' using errcode='54000';end if;
 update studio_repo_private.pulls q set state='closed' where q.owner_id=o and q.repository_id=r and q.pull_id=pid;
 insert into studio_repo_private.pulls(owner_id,repository_id,pull_id,source_ref,target_ref,source_head,target_head,title) values(o,r,next_id,p.source_ref,p.target_ref,new_sh,new_th,p.title);
 v:=studio_repo_private.bump(o,r,'pull_refresh');return query select next_id,v;
end $$;
-- Copy the complete owner-private graph, with scoped UUIDs, immutable tags and
-- original metadata. No pull requests or audit records are transferred.
create function studio_repo_private.fork_repository(r uuid,expected bigint,n text) returns table(repository_id uuid,head uuid,revision bigint)
language plpgsql security definer set search_path='' as $$
declare o uuid:=studio_repo_private.lock_repo(r,expected); new_r uuid:=gen_random_uuid(); h uuid; item record; first_row boolean:=true;
begin
 if n is null or length(btrim(n)) not between 1 and 60 or n ~ '[[:cntrl:]]' then raise exception 'invalid name' using errcode='22023';end if;
 select f.head into h from studio_repo_private.refs f where f.owner_id=o and f.repository_id=r and f.name='main' and f.protected;
 if h is null then raise exception 'invalid repository' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended(o::text,70219));
 if (select count(*) from studio_repo_private.repositories q where q.owner_id=o)>=10 then raise exception 'repository quota' using errcode='54000';end if;
 if (select count(*) from studio_repo_private.commits c where c.owner_id=o and c.repository_id=r) not between 1 and 32
 or (select sum(octet_length(c.workspace::text)) from studio_repo_private.commits c where c.owner_id=o and c.repository_id=r)>5242880
 or (select count(*) from studio_repo_private.refs f where f.owner_id=o and f.repository_id=r)>16
 or (select count(*) from studio_repo_private.tags t where t.owner_id=o and t.repository_id=r)>64 then raise exception 'repository quota' using errcode='54000';end if;
 for item in select octet_length(x.workspace::text) as bytes from studio_repo_private.commits x where x.owner_id=o and x.repository_id=r order by x.commit_id loop
  perform studio_repo_private.reserve_budget(o,item.bytes,first_row);first_row:=false;
 end loop;
 insert into studio_repo_private.repositories(owner_id,repository_id,name) values(o,new_r,btrim(n));
 insert into studio_repo_private.commits(owner_id,repository_id,commit_id,parent_id,workspace,content_sha256,message,created_at)
  select x.owner_id,new_r,x.commit_id,x.parent_id,x.workspace,x.content_sha256,x.message,x.created_at from studio_repo_private.commits x where x.owner_id=o and x.repository_id=r;
 insert into studio_repo_private.refs(owner_id,repository_id,name,head,protected)
  select f.owner_id,new_r,f.name,f.head,f.protected from studio_repo_private.refs f where f.owner_id=o and f.repository_id=r;
 insert into studio_repo_private.tags(owner_id,repository_id,name,commit_id,created_at)
  select t.owner_id,new_r,t.name,t.commit_id,t.created_at from studio_repo_private.tags t where t.owner_id=o and t.repository_id=r;
 insert into studio_repo_private.audit(owner_id,repository_id,revision,event) values(o,new_r,1,'create');
 return query select new_r,h,1::bigint;
end $$;

-- Explicit ownership and permissions, including helper functions.
do $$
declare f record;
begin
 for f in select p.oid::regprocedure as sig,p.proname from pg_proc p join pg_namespace n on p.pronamespace=n.oid where n.nspname='studio_repo_private' loop
  execute format('alter function %s owner to studio_repo_owner',f.sig);
  execute format('revoke all on function %s from public,anon,authenticated,studio_repo_runtime',f.sig);
  if f.proname in ('bound_owner','create_repository','create_branch','append_commit','open_pull','decide_pull','create_tag','rename_repository','fork_snapshot','restore_snapshot','rename_branch','remove_branch','refresh_pull','fork_repository') then execute format('grant execute on function %s to studio_repo_runtime',f.sig); end if;
 end loop;
end $$;
commit;
