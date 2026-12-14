-- Optional owner-reviewed protected-main workflow for canonical Git storage.
-- Run after native-git-storage.sql on the dedicated, isolated Studio database.
-- No provider route, runtime login, collaborator or production client is enabled.
begin;
set local lock_timeout='2s';
set local statement_timeout='15s';
do $$ begin
 if current_database()<>'veyrost_studio' or current_setting('server_version_num')::int<170000
 or to_regnamespace('auth') is not null or to_regclass('studio_git_private.repositories') is null
 then raise exception 'Dedicated Studio Git database required'; end if;
end $$;
create table studio_git_private.pull_requests(
 owner_id uuid not null,repository_id uuid not null,pull_id uuid not null default gen_random_uuid(),
 number integer not null check(number between 1 and 64),
 title text not null check(length(btrim(title)) between 1 and 120 and title !~ '[[:cntrl:]]'),
 source_ref text not null check(source_ref<>'refs/heads/main'),
 source_oid text not null check(source_oid~'^[0-9a-f]{40}$'),
 target_oid text not null check(target_oid~'^[0-9a-f]{40}$'),
 status text not null default 'open' check(status in ('open','approved','merged','closed')),
 approved_session uuid,approved_at timestamptz,merged_oid text check(merged_oid~'^[0-9a-f]{40}$'),
 created_at timestamptz not null default clock_timestamp(),updated_at timestamptz not null default clock_timestamp(),
 primary key(owner_id,repository_id,pull_id),unique(owner_id,repository_id,number),
 foreign key(owner_id,repository_id) references studio_git_private.repositories on delete restrict,
 check(studio_git_private.valid_refs(jsonb_build_object('refs/heads/main',target_oid,source_ref,source_oid))),
 check((approved_session is null)=(approved_at is null)),
 check(status<>'approved' or approved_session is not null),
 check((status='merged')=(merged_oid is not null))
);
alter table studio_git_private.pull_requests owner to studio_git_owner;
alter table studio_git_private.pull_requests enable row level security;
alter table studio_git_private.pull_requests force row level security;
revoke all on studio_git_private.pull_requests from public,studio_git_runtime,studio_git_runtime_backend;
create policy owner_boundary on studio_git_private.pull_requests for all to studio_git_owner,studio_git_runtime
 using(owner_id=studio_git_private.owner_id()) with check(owner_id=studio_git_private.owner_id());
grant select on studio_git_private.pull_requests to studio_git_runtime;

create function studio_git_private.open_pull(r uuid,expected integer,ref text,n text) returns uuid
language plpgsql security definer set search_path='' as $$
declare o uuid:=studio_git_private.owner_id();repo studio_git_private.repositories%rowtype;
 p uuid:=gen_random_uuid();seq integer;
begin
 select * into repo from studio_git_private.repositories where owner_id=o and repository_id=r for update;
 if not found then raise exception 'Git access denied' using errcode='42501'; end if;
 if expected is distinct from repo.revision then raise exception 'Git revision conflict' using errcode='40001'; end if;
 if ref is null or ref='refs/heads/main' or not(repo.refs?ref) or repo.refs->>ref=repo.refs->>'refs/heads/main'
 then raise exception 'Invalid review branch' using errcode='22023'; end if;
 if exists(select from studio_git_private.pull_requests where owner_id=o and repository_id=r
  and source_ref=ref and source_oid=repo.refs->>ref and target_oid=repo.refs->>'refs/heads/main' and status in ('open','approved'))
 then raise exception 'Review already open' using errcode='40001'; end if;
 select coalesce(max(number),0)+1 into seq from studio_git_private.pull_requests where owner_id=o and repository_id=r;
 if seq>64 then raise exception 'Review capacity' using errcode='54000'; end if;
 insert into studio_git_private.pull_requests(owner_id,repository_id,pull_id,number,title,source_ref,source_oid,target_oid)
 values(o,r,p,seq,btrim(n),ref,repo.refs->>ref,repo.refs->>'refs/heads/main');
 return p;
end $$;

create function studio_git_private.approve_pull(r uuid,p uuid,source_id text,target_id text) returns void
language plpgsql security definer set search_path='' as $$
declare o uuid:=studio_git_private.owner_id();s uuid:=nullif(current_setting('studio_git.session_id',true),'')::uuid;
 repo studio_git_private.repositories%rowtype;pull studio_git_private.pull_requests%rowtype;
begin
 select * into repo from studio_git_private.repositories where owner_id=o and repository_id=r for update;
 if not found or s is null then raise exception 'Git access denied' using errcode='42501'; end if;
 select * into pull from studio_git_private.pull_requests where owner_id=o and repository_id=r and pull_id=p for update;
 if not found then raise exception 'Git access denied' using errcode='42501'; end if;
 if pull.status not in ('open','approved') or source_id is distinct from pull.source_oid or target_id is distinct from pull.target_oid
 or source_id is distinct from repo.refs->>pull.source_ref or target_id is distinct from repo.refs->>'refs/heads/main'
 then raise exception 'Review changed' using errcode='40001'; end if;
 update studio_git_private.pull_requests set status='approved',approved_session=s,approved_at=clock_timestamp(),updated_at=clock_timestamp()
 where owner_id=o and repository_id=r and pull_id=p;
end $$;

create function studio_git_private.close_pull(r uuid,p uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
 update studio_git_private.pull_requests set status='closed',approved_session=null,approved_at=null,updated_at=clock_timestamp()
 where owner_id=studio_git_private.owner_id() and repository_id=r and pull_id=p and status in ('open','approved');
 if not found then raise exception 'Git access denied' using errcode='42501'; end if;
end $$;

create function studio_git_private.merge_pull(r uuid,p uuid,expected integer,source_id text,target_id text,new_id text,b bytea,f jsonb) returns integer
language plpgsql security definer set search_path='' as $$
declare o uuid:=studio_git_private.owner_id();s uuid:=nullif(current_setting('studio_git.session_id',true),'')::uuid;
 repo studio_git_private.repositories%rowtype;pull studio_git_private.pull_requests%rowtype;d text:=encode(sha256(b),'hex');
begin
 select * into repo from studio_git_private.repositories where owner_id=o and repository_id=r for update;
 if not found then raise exception 'Git access denied' using errcode='42501'; end if;
 select * into pull from studio_git_private.pull_requests where owner_id=o and repository_id=r and pull_id=p for update;
 if not found then raise exception 'Git access denied' using errcode='42501'; end if;
 if pull.status<>'approved' or s is null or pull.approved_session is distinct from s
 or pull.approved_at<clock_timestamp()-interval '5 minutes' then raise exception 'Current approval required' using errcode='42501'; end if;
 if expected is distinct from repo.revision or source_id is distinct from pull.source_oid or target_id is distinct from pull.target_oid
 or source_id is distinct from repo.refs->>pull.source_ref or target_id is distinct from repo.refs->>'refs/heads/main'
 then raise exception 'Review changed' using errcode='40001'; end if;
 if repo.revision>=128 then raise exception 'Git history capacity' using errcode='54000'; end if;
 if new_id is null or new_id=target_id or new_id=repeat('0',40) or b is null or octet_length(b) not between 32 and 4194304
 or not studio_git_private.valid_refs(f) or f->>'refs/heads/main' is distinct from new_id
 or (repo.refs-'refs/heads/main') is distinct from (f-'refs/heads/main')
 then raise exception 'Git merge denied' using errcode='42501'; end if;
 perform studio_git_private.reserve(o,octet_length(b)-octet_length(repo.bundle),0);
 update studio_git_private.repositories set bundle=b,refs=f,digest=d,revision=repo.revision+1 where owner_id=o and repository_id=r;
 insert into studio_git_private.audit(owner_id,repository_id,revision,digest,refs) values(o,r,repo.revision+1,d,f);
 update studio_git_private.pull_requests set status='merged',merged_oid=new_id,updated_at=clock_timestamp() where owner_id=o and repository_id=r and pull_id=p;
 return repo.revision+1;
end $$;
do $$ declare p regprocedure;begin
 for p in select oid::regprocedure from pg_proc where pronamespace='studio_git_private'::regnamespace
  and proname in ('open_pull','approve_pull','close_pull','merge_pull') loop
  execute format('alter function %s owner to studio_git_owner',p);
  execute format('revoke all on function %s from public,studio_git_runtime,studio_git_runtime_backend',p);
  execute format('grant execute on function %s to studio_git_runtime',p);
 end loop;
end $$;
commit;
