-- Source-only metadata lifecycle for the dedicated Studio native Git database.
-- Apply after native-git-storage.sql and native-git-review.sql. No login/route.
begin;
set local lock_timeout='2s';
set local statement_timeout='15s';
do $$ begin
 if current_database()<>'veyrost_studio' or current_setting('server_version_num')::int<170000
 or to_regnamespace('auth') is not null or to_regclass('studio_git_private.pull_requests') is null
 then raise exception 'Dedicated Studio Git review database required'; end if;
end $$;
alter table studio_git_private.repositories add column archived boolean not null default false;
alter table studio_git_private.audit add column operation text not null default 'git'
 check(operation in ('git','rename','archive','unarchive'));
alter table studio_git_private.audit add column repository_name text
 check(length(btrim(repository_name)) between 1 and 60 and repository_name !~ '[[:cntrl:]]');
alter table studio_git_private.audit add column archived boolean;

create function studio_git_private.guard_archived_repository() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if old.archived and (new.bundle is distinct from old.bundle or new.refs is distinct from old.refs or new.name is distinct from old.name)
 then raise exception 'Archived repository is read only' using errcode='42501'; end if;
 return new;
end $$;
create trigger archived_repository_guard before update on studio_git_private.repositories
 for each row execute function studio_git_private.guard_archived_repository();
create function studio_git_private.guard_archived_review() returns trigger
language plpgsql security invoker set search_path='' as $$
declare a boolean;
begin
 select archived into a from studio_git_private.repositories where owner_id=new.owner_id and repository_id=new.repository_id;
 if not found or a then raise exception 'Archived repository is read only' using errcode='42501'; end if;
 return new;
end $$;
create trigger archived_review_guard before insert or update on studio_git_private.pull_requests
 for each row execute function studio_git_private.guard_archived_review();

-- Review mutation and archival must acquire locks in the same repository-first
-- order. This also serializes close with archive without a stale trigger read.
create or replace function studio_git_private.close_pull(r uuid,p uuid) returns void
language plpgsql security definer set search_path='' as $$
declare a boolean;
begin
 select archived into a from studio_git_private.repositories
 where owner_id=studio_git_private.owner_id() and repository_id=r for update;
 if not found or a then raise exception 'Git access denied' using errcode='42501'; end if;
 update studio_git_private.pull_requests set status='closed',approved_session=null,approved_at=null,updated_at=clock_timestamp()
 where owner_id=studio_git_private.owner_id() and repository_id=r and pull_id=p and status in ('open','approved');
 if not found then raise exception 'Git access denied' using errcode='42501'; end if;
end $$;

create function studio_git_private.edit_repository(r uuid,expected integer,op text,n text) returns integer
language plpgsql security definer set search_path='' as $$
declare o uuid:=studio_git_private.owner_id();repo studio_git_private.repositories%rowtype;
 next_name text;next_archived boolean;
begin
 select * into repo from studio_git_private.repositories where owner_id=o and repository_id=r for update;
 if not found or nullif(current_setting('studio_git.session_id',true),'') is null
 then raise exception 'Git access denied' using errcode='42501'; end if;
 if expected is distinct from repo.revision then raise exception 'Git revision conflict' using errcode='40001'; end if;
 if op is null or op not in ('rename','archive','unarchive') or (op<>'rename' and n is not null)
 then raise exception 'Invalid metadata action' using errcode='22023'; end if;
 next_name:=repo.name;next_archived:=repo.archived;
 if op='rename' then
  if repo.archived then raise exception 'Archived repository is read only' using errcode='42501'; end if;
  if n is null or length(btrim(n)) not between 1 and 60 or n~'[[:cntrl:]]'
  then raise exception 'Invalid repository name' using errcode='22023'; end if;
  next_name:=btrim(n);
 else next_archived:=(op='archive');end if;
 if next_name=repo.name and next_archived=repo.archived then return repo.revision;end if;
 if repo.revision>=128 then raise exception 'Git history capacity' using errcode='54000'; end if;
 if op='archive' then
  -- Invalidate approvals before switching to read-only. Unarchiving never
  -- restores those approvals, even within the previous session's MFA window.
  update studio_git_private.pull_requests set status='open',approved_session=null,approved_at=null,updated_at=clock_timestamp()
   where owner_id=o and repository_id=r and status='approved';
 end if;
 update studio_git_private.repositories set name=next_name,archived=next_archived,revision=repo.revision+1
  where owner_id=o and repository_id=r;
 insert into studio_git_private.audit(owner_id,repository_id,revision,digest,refs,operation,repository_name,archived)
  values(o,r,repo.revision+1,repo.digest,repo.refs,op,next_name,next_archived);
 return repo.revision+1;
end $$;
do $$ declare p regprocedure;begin
 for p in select oid::regprocedure from pg_proc where pronamespace='studio_git_private'::regnamespace
  and proname in ('guard_archived_repository','guard_archived_review','edit_repository') loop
  execute format('alter function %s owner to studio_git_owner',p);
  execute format('revoke all on function %s from public,studio_git_runtime,studio_git_runtime_backend',p);
 end loop;
end $$;
grant execute on function studio_git_private.edit_repository(uuid,integer,text,text) to studio_git_runtime;
commit;
