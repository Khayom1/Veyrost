-- Opt-in native Git collaboration, after storage/review/lifecycle and organizations.
-- No role login, route, provider, public repository or production client is enabled.
begin;
set local lock_timeout='2s';
set local statement_timeout='20s';
do $$ begin
 if current_database()<>'veyrost_studio' or current_setting('server_version_num')::int<170000
 or to_regnamespace('auth') is not null or to_regclass('studio_collab_private.memberships') is null
 or to_regprocedure('studio_git_private.edit_repository(uuid,integer,text,text)') is null
 then raise exception 'Dedicated Studio Git and organizations database required'; end if;
end $$;
create role studio_git_collab_owner nologin noinherit nobypassrls;
create schema studio_git_collab_private;
revoke all on schema studio_git_collab_private from public;
grant usage on schema studio_git_collab_private to studio_git_collab_owner,studio_collab_owner,studio_git_owner,studio_git_runtime;
grant usage on schema studio_git_private to studio_git_collab_owner;
create unique index native_repository_identity on studio_git_private.repositories(repository_id);
create table studio_git_collab_private.resources(
 repository_id uuid primary key,
 custodian uuid not null,
 org_id uuid references studio_collab_private.organizations(id) on delete restrict,
 revision integer not null default 1 check(revision between 1 and 512),
 required_approvals integer not null default 1 check(required_approvals between 1 and 3),
 protected_refs text[] not null default array['refs/heads/main'] check(cardinality(protected_refs) between 1 and 8 and 'refs/heads/main'=any(protected_refs)),
 event_count integer not null default 0 check(event_count between 0 and 4096),
 created_by uuid not null references studio_identity_private.subjects(id) on delete restrict,
 foreign key(custodian,repository_id) references studio_git_private.repositories(owner_id,repository_id) on delete restrict
);
create table studio_git_collab_private.grants(
 repository_id uuid not null references studio_git_collab_private.resources on delete restrict,
 kind text not null check(kind in ('subject','team')),
 target uuid not null,
 subject_id uuid generated always as (case when kind='subject' then target else null end) stored references studio_identity_private.subjects(id) on delete restrict,
 role text not null check(role in ('maintainer','developer','reviewer','readonly')),
 joined_at timestamptz,
 primary key(repository_id,kind,target)
);
alter table studio_git_private.pull_requests add column author_id uuid references studio_identity_private.subjects(id) on delete restrict;
update studio_git_private.pull_requests set author_id=owner_id;
alter table studio_git_private.pull_requests alter column author_id set not null;
alter table studio_git_private.pull_requests alter column author_id set default studio_git_private.owner_id();
alter table studio_git_private.pull_requests add column reviewers uuid[] not null default '{}'
 check(cardinality(reviewers)<=8);
alter table studio_git_private.pull_requests add column review_epoch integer not null default 1 check(review_epoch between 1 and 128);
create table studio_git_collab_private.approvals(
 custodian uuid not null, repository_id uuid not null, pull_id uuid not null,
 reviewer uuid not null references studio_identity_private.subjects(id) on delete restrict,
 session_id uuid not null,
 expires_at bigint not null,mfa_at bigint not null,
 source_oid text not null check(source_oid~'^[0-9a-f]{40}$'),
 target_oid text not null check(target_oid~'^[0-9a-f]{40}$'),
 git_revision integer not null,
 authority text not null,
 review_epoch integer not null,
 approved_at timestamptz not null default clock_timestamp(),
 primary key(repository_id,pull_id,reviewer),
 foreign key(custodian,repository_id,pull_id) references studio_git_private.pull_requests on delete restrict
);
create table studio_git_collab_private.comments(
 id uuid primary key default gen_random_uuid(),
 custodian uuid not null,repository_id uuid not null,pull_id uuid not null,
 author_id uuid not null references studio_identity_private.subjects(id) on delete restrict,
 parent_id uuid references studio_git_collab_private.comments(id) on delete restrict,
 body text not null check(length(body)<=2000 and body !~ '[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]'),
 revision integer not null default 1 check(revision between 1 and 32),
 resolved boolean not null default false,
 deleted boolean not null default false,
 created_at timestamptz not null default clock_timestamp(),
 foreign key(custodian,repository_id,pull_id) references studio_git_private.pull_requests on delete restrict,
 check(deleted=(body=''))
);
create table studio_git_collab_private.events(
 repository_id uuid not null references studio_git_collab_private.resources on delete restrict,
 sequence integer not null,
 actor uuid not null references studio_identity_private.subjects(id) on delete restrict,
 action text not null,
 target uuid,
 details jsonb not null default '{}' check(octet_length(details::text)<=2048),
 occurred_at timestamptz not null default clock_timestamp(),
 primary key(repository_id,sequence)
);
create table studio_git_collab_private.budget(
 singleton boolean primary key default true check(singleton),
 comments integer not null default 0 check(comments between 0 and 1024),
 comment_bytes bigint not null default 0 check(comment_bytes between 0 and 1048576),
 events integer not null default 0 check(events between 0 and 16384),
 event_bytes bigint not null default 0 check(event_bytes between 0 and 6291456)
);
insert into studio_git_collab_private.budget(singleton) values(true);
do $acl_tables$ declare n text; begin
 foreach n in array array['resources','grants','approvals','comments','events','budget'] loop
  execute format('alter table studio_git_collab_private.%I owner to studio_git_collab_owner',n);
  execute format('alter table studio_git_collab_private.%I enable row level security',n);
  execute format('alter table studio_git_collab_private.%I force row level security',n);
  execute format('revoke all on studio_git_collab_private.%I from public,studio_git_runtime,studio_git_runtime_backend',n);
  execute format('create policy internal_native_command on studio_git_collab_private.%I for all to studio_git_collab_owner using(true) with check(true)',n);
 end loop;
 -- A non-login definer can operate on the existing canonical bytes without
 -- replacing the actual Account actor with the physical quota custodian.
 foreach n in array array['repositories','audit','pull_requests','owner_budget','global_budget'] loop
  execute format('grant select,insert,update on studio_git_private.%I to studio_git_collab_owner',n);
  execute format('create policy collaborative_internal on studio_git_private.%I for all to studio_git_collab_owner using(true) with check(true)',n);
 end loop;
end $acl_tables$;
grant execute on function studio_git_private.owner_id(),studio_git_private.valid_refs(jsonb),
 studio_git_private.commit_bundle(uuid,integer,text,text,text,bytea,jsonb),
 studio_git_private.open_pull(uuid,integer,text,text),studio_git_private.approve_pull(uuid,uuid,text,text),
 studio_git_private.close_pull(uuid,uuid),studio_git_private.merge_pull(uuid,uuid,integer,text,text,text,bytea,jsonb),
 studio_git_private.edit_repository(uuid,integer,text,text) to studio_git_collab_owner;

-- Personal creation reserves native byte budgets before its INSERT policy.
-- Take the common advisory lock first, including on the unchanged old store.
create or replace function studio_git_private.reserve(o uuid,delta bigint,added integer) returns void
language plpgsql security invoker set search_path='' as $$
begin
 perform pg_advisory_xact_lock_shared(87125904,1);
 if o is distinct from studio_git_private.owner_id() or delta not between -4194304 and 4194304 or added not in (0,1)
 then raise exception 'Invalid budget' using errcode='22023';end if;
 update studio_git_private.global_budget set bytes=bytes+delta,repositories=repositories+added
 where singleton and bytes+delta between 0 and 67108864 and repositories+added<=100;
 if not found then raise exception 'Git capacity' using errcode='54000';end if;
 insert into studio_git_private.owner_budget(owner_id,bytes,repositories) values(o,0,0) on conflict(owner_id) do nothing;
 update studio_git_private.owner_budget set bytes=bytes+delta,repositories=repositories+added
 where owner_id=o and bytes+delta between 0 and 16777216 and repositories+added<=8;
 if not found then raise exception 'Git capacity' using errcode='54000';end if;
end $$;

-- This VOLATILE RLS predicate takes the same shared lock before a personal
-- read/write can lock a repository. Adoption takes the exclusive lock first.
-- Consequently even an old broker/store cannot retain an owner fallback.
create function studio_git_collab_private.personal_access(r uuid,o uuid) returns boolean
language plpgsql volatile security definer set search_path='' set row_security=on as $$
begin
 perform pg_advisory_xact_lock_shared(87125904,1);
 return not exists(select from studio_git_collab_private.resources where repository_id=r and custodian=o);
end $$;
alter function studio_git_collab_private.personal_access(uuid,uuid) owner to studio_git_collab_owner;
revoke all on function studio_git_collab_private.personal_access(uuid,uuid) from public;
grant execute on function studio_git_collab_private.personal_access(uuid,uuid) to studio_git_owner,studio_git_runtime;
do $$ declare n text; begin
 foreach n in array array['repositories','audit','pull_requests'] loop
  execute format('alter policy owner_boundary on studio_git_private.%I using(owner_id=studio_git_private.owner_id() and studio_git_collab_private.personal_access(repository_id,owner_id)) with check(owner_id=studio_git_private.owner_id() and studio_git_collab_private.personal_access(repository_id,owner_id))',n);
 end loop;
end $$;

-- The helper is outside the organization schema: its six-table catalog and
-- sole runtime command grant remain unchanged. Only the new non-login owner
-- can call this narrowly scoped, actor-checked organization authority view.
create function studio_git_collab_private.org_context(o uuid,subject uuid) returns jsonb
language plpgsql security definer set search_path='' set row_security=on as $$
declare actor uuid:=studio_collab_private.actor();v jsonb;m studio_collab_private.memberships%rowtype;
begin
 perform pg_advisory_xact_lock_shared(87125904,1);
 v:=studio_collab_private.command('get',jsonb_build_object('orgId',o));
 select * into m from studio_collab_private.memberships where org_id=o and subject_id=subject and state='active';
 if not found then return null; end if;
 return jsonb_build_object('revision',(v->'organization'->>'revision')::integer,'role',m.role,'joinedAt',m.joined_at,
  'teams',coalesce((select jsonb_agg(jsonb_build_object('id',tm.team_id,'role',tm.role))
   from studio_collab_private.team_members tm where tm.org_id=o and tm.subject_id=subject),'[]'::jsonb),
  'teamIds',coalesce((select jsonb_agg(id) from studio_collab_private.teams where org_id=o),'[]'::jsonb));
end $$;
alter function studio_git_collab_private.org_context(uuid,uuid) owner to studio_collab_owner;
revoke all on function studio_git_collab_private.org_context(uuid,uuid) from public;
grant execute on function studio_git_collab_private.org_context(uuid,uuid) to studio_git_collab_owner;

create function studio_git_collab_private.actor() returns uuid
language plpgsql security invoker set search_path='' as $$
declare who uuid:=nullif(current_setting('studio_git.owner_id',true),'')::uuid;
 sid uuid:=nullif(current_setting('studio_git.session_id',true),'')::uuid;
 exp bigint:=nullif(current_setting('studio_collab.expires_at',true),'')::bigint;
 mfa bigint:=nullif(current_setting('studio_collab.mfa_at',true),'')::bigint;
 now_ms bigint:=floor(extract(epoch from clock_timestamp())*1000);
begin
 if who is null or sid is null or exp is null or mfa is null or exp<=now_ms or mfa>now_ms or mfa+300000<=now_ms
 or who::text is distinct from current_setting('studio_collab.subject_id',true)
 or sid::text is distinct from current_setting('studio_collab.session_id',true)
 then raise exception 'Access denied' using errcode='42501';end if;
 return who;
end $$;
create function studio_git_collab_private.capabilities(r text) returns text[]
language sql immutable security invoker set search_path='' as $$
 select case r when 'owner' then array['read','write','review','merge','manage']
 when 'administrator' then array['read','write','review','merge','manage']
 when 'maintainer' then array['read','write','review','merge']
 when 'developer' then array['read','write'] when 'reviewer' then array['read','review']
 when 'readonly' then array['read'] else array[]::text[] end
$$;
create function studio_git_collab_private.authority(r uuid,subject uuid) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare actor uuid:=studio_git_collab_private.actor();repo studio_git_private.repositories%rowtype;
 a studio_git_collab_private.resources%rowtype;g studio_git_collab_private.grants%rowtype;ctx jsonb;tm jsonb;
 caps text[]:='{}';candidate text[];orgcaps text[];item text;org_revision integer:=0;
begin
 select * into repo from studio_git_private.repositories where repository_id=r;
 if not found then return null;end if;
 select * into a from studio_git_collab_private.resources where repository_id=r;
 if not found then
  if repo.owner_id<>subject then return null;end if;
  return jsonb_build_object('shared',false,'authority','private','permissions',studio_git_collab_private.capabilities('owner'),
   'requiredApprovals',0,'protectedRefs',array['refs/heads/main'],'orgId',null,'accessRevision',0);
 end if;
 if a.org_id is null then
  if repo.owner_id=subject then caps:=studio_git_collab_private.capabilities('owner');end if;
 else
  begin ctx:=studio_git_collab_private.org_context(a.org_id,subject);
  exception when insufficient_privilege then return null;end;
  if ctx is null then return null;end if;
  org_revision:=(ctx->>'revision')::integer;
  orgcaps:=studio_git_collab_private.capabilities(ctx->>'role');
  if ctx->>'role' in ('owner','administrator') then caps:=orgcaps;end if;
 end if;
 for g in select * from studio_git_collab_private.grants where repository_id=r loop
  candidate:='{}';
  if g.kind='subject' and g.target=subject and (a.org_id is null or g.joined_at=(ctx->>'joinedAt')::timestamptz)
  then candidate:=studio_git_collab_private.capabilities(g.role);
  elsif g.kind='team' and a.org_id is not null then
   for tm in select value from jsonb_array_elements(ctx->'teams') loop
    if tm->>'id'=g.target::text then
     select coalesce(array_agg(c),'{}') into candidate from unnest(studio_git_collab_private.capabilities(g.role)) c
      where c=any(studio_git_collab_private.capabilities(tm->>'role'));
    end if;
   end loop;
  end if;
  foreach item in array candidate loop
   if (a.org_id is null or item=any(orgcaps)) and not item=any(caps) then caps:=array_append(caps,item);end if;
  end loop;
 end loop;
 if not 'read'=any(caps) then return null;end if;
 return jsonb_build_object('shared',true,'authority','acl:'||a.revision||':org:'||org_revision,'permissions',caps,
  'requiredApprovals',a.required_approvals,'protectedRefs',a.protected_refs,'orgId',a.org_id,'accessRevision',a.revision);
end $$;

create function studio_git_collab_private.snapshot(r uuid) returns table(
 repository_id uuid,name text,archived boolean,revision integer,refs jsonb,bundle bytea,digest text,access jsonb)
language plpgsql security definer set search_path='' set row_security=on as $$
declare a jsonb;who uuid:=studio_git_collab_private.actor();
begin
 perform pg_advisory_xact_lock_shared(87125904,1);
 a:=studio_git_collab_private.authority(r,who);
 if a is null then raise exception 'Access denied' using errcode='42501';end if;
 return query select n.repository_id,n.name,n.archived,n.revision,n.refs,n.bundle,n.digest,a
  from studio_git_private.repositories n where n.repository_id=r for share of n;
end $$;
create function studio_git_collab_private.list_repositories() returns jsonb
language plpgsql security definer set search_path='' set row_security=on as $$
declare who uuid:=studio_git_collab_private.actor();n record;a jsonb;result jsonb:='[]';
begin
 perform pg_advisory_xact_lock_shared(87125904,1);
 for n in select repository_id,name,archived,revision,refs from studio_git_private.repositories order by created_at,repository_id limit 100 loop
  a:=studio_git_collab_private.authority(n.repository_id,who);
  if a is not null then result:=result||jsonb_build_array(jsonb_build_object('repositoryId',n.repository_id,'name',n.name,
   'archived',n.archived,'revision',n.revision,'refs',n.refs)||a);end if;
 end loop;
 return result;
end $$;
create function studio_git_collab_private.event(r uuid,op text,target_id uuid,detail jsonb,security_tail boolean default false) returns void
language plpgsql security invoker set search_path='' as $$
declare n integer;charge integer;event_limit integer;byte_limit integer;
begin
 -- Every mutation already holds this global budget lock before its repository
 -- row lock. Cleanup cannot consume the final access-revocation-only reserve.
 event_limit:=case when op='accessRevoke' then 16384 when security_tail then 12288 else 8192 end;
 byte_limit:=case when op='accessRevoke' then 6291456 when security_tail then 4194304 else 2097152 end;
 charge:=octet_length(jsonb_build_object('actor',studio_git_collab_private.actor(),'action',op,'target',target_id,'details',detail)::text);
 update studio_git_collab_private.budget set events=events+1,event_bytes=event_bytes+charge
  where singleton and events<event_limit and event_bytes+charge<=byte_limit;
 if not found then raise exception 'Global audit capacity' using errcode='54000';end if;
 update studio_git_collab_private.resources set event_count=event_count+1 where repository_id=r
  and event_count<case when security_tail then 4096 else 2048 end returning event_count into n;
 if not found then raise exception 'Collaboration audit capacity' using errcode='54000';end if;
 insert into studio_git_collab_private.events(repository_id,sequence,actor,action,target,details)
 values(r,n,studio_git_collab_private.actor(),op,target_id,detail);
end $$;
create function studio_git_collab_private.valid_approvals(r uuid,p uuid) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare repo studio_git_private.repositories%rowtype;pull studio_git_private.pull_requests%rowtype;
 a jsonb;v studio_git_collab_private.approvals%rowtype;result jsonb:='[]';now_ms bigint:=floor(extract(epoch from clock_timestamp())*1000);
begin
 select * into repo from studio_git_private.repositories where repository_id=r;
 select * into pull from studio_git_private.pull_requests where repository_id=r and pull_id=p;
 for v in select * from studio_git_collab_private.approvals where repository_id=r and pull_id=p order by reviewer loop
  a:=studio_git_collab_private.authority(r,v.reviewer);
  if a is not null and (a->'permissions')?'review' and v.reviewer<>pull.author_id
   and v.source_oid=pull.source_oid and v.target_oid=pull.target_oid
   and repo.refs->>pull.source_ref=v.source_oid and repo.refs->>'refs/heads/main'=v.target_oid
   and v.git_revision=repo.revision and v.authority=a->>'authority' and v.review_epoch=pull.review_epoch
   and (cardinality(pull.reviewers)=0 or v.reviewer=any(pull.reviewers))
   and v.expires_at>now_ms and v.mfa_at<=now_ms and v.mfa_at+300000>now_ms
   and v.approved_at>clock_timestamp()-interval '5 minutes'
  then result:=result||jsonb_build_array(jsonb_build_object('ownerId',v.reviewer,'sessionId',v.session_id,'expiresAt',v.expires_at,'mfaAt',v.mfa_at,'aal','aal2','anonymous',false,'revoked',false));end if;
 end loop;
 return result;
end $$;
create function studio_git_collab_private.pull_view(r uuid,p uuid) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare repo studio_git_private.repositories%rowtype;pull studio_git_private.pull_requests%rowtype;
 a jsonb;votes jsonb;effective_status text;who uuid:=studio_git_collab_private.actor();
begin
 select * into repo from studio_git_private.repositories where repository_id=r;
 select * into pull from studio_git_private.pull_requests where repository_id=r and pull_id=p;
 if not found then raise exception 'Access denied' using errcode='42501';end if;
 a:=studio_git_collab_private.authority(r,who);
 if a is null then raise exception 'Access denied' using errcode='42501';end if;
 votes:=case when (a->>'shared')::boolean then studio_git_collab_private.valid_approvals(r,p) else '[]'::jsonb end;
 effective_status:=pull.status;
 if (a->>'shared')::boolean and pull.status in ('open','approved') then
  effective_status:=case when jsonb_array_length(votes)>=(a->>'requiredApprovals')::int then 'approved' else 'open' end;
 end if;
 return jsonb_build_object('pullId',pull.pull_id,'number',pull.number,'title',pull.title,'authorId',pull.author_id,
  'sourceRef',pull.source_ref,'sourceOid',pull.source_oid,'targetOid',pull.target_oid,'status',effective_status,
  'approvedAt',pull.approved_at,'mergedOid',pull.merged_oid,'reviewers',pull.reviewers,'reviewEpoch',pull.review_epoch,
  'approvalCount',jsonb_array_length(votes),'requiredApprovals',(a->>'requiredApprovals')::int,
  'canApprove',(a->'permissions')?'review' and (not (a->>'shared')::boolean or
   (who<>pull.author_id and (cardinality(pull.reviewers)=0 or who=any(pull.reviewers)))),
  'canMerge',(a->'permissions')?'merge','canClose',who=pull.author_id or (a->'permissions')?'merge',
  'stale',repo.refs->>pull.source_ref is distinct from pull.source_oid or repo.refs->>'refs/heads/main' is distinct from pull.target_oid);
end $$;

create function studio_git_collab_private.command(act text,p jsonb) returns jsonb
language plpgsql security definer set search_path='' set row_security=on as $$
declare who uuid:=studio_git_collab_private.actor();needed text[];r uuid;pull_key uuid;subject uuid;o uuid;root_id uuid;cursor_key uuid;cursor_at timestamptz;
 repo studio_git_private.repositories%rowtype;a jsonb;ctx jsonb;resource studio_git_collab_private.resources%rowtype;
 pull studio_git_private.pull_requests%rowtype;comment studio_git_collab_private.comments%rowtype;
 target_role text;grant_kind text;ref text;result jsonb;refs_value text[];reviewers_value uuid[];seq integer;fresh boolean;
begin
 needed:=case act
  when 'accessView' then array['repositoryId']
  when 'accessEnable' then array['repositoryId','revision','confirmation']
  when 'accessAdopt' then array['repositoryId','revision','accessRevision','orgId','confirmation']
  when 'accessGrant' then array['repositoryId','accessRevision','kind','target','role']
  when 'accessRevoke' then array['repositoryId','accessRevision','kind','target']
  when 'accessSettings' then array['repositoryId','accessRevision','requiredApprovals','protectedRefs']
  when 'pulls' then array['repositoryId']
  when 'pull' then array['repositoryId','pullId','cursor']
  when 'pullOpen' then array['repositoryId','revision','sourceRef','title','authority']
  when 'pullApprove' then array['repositoryId','pullId','sourceOid','targetOid','revision','authority']
  when 'pullClose' then array['repositoryId','pullId']
  when 'reviewAssign' then array['repositoryId','pullId','reviewEpoch','reviewers']
  when 'reviewComment' then array['repositoryId','pullId','parentId','body']
  when 'reviewEditComment' then array['repositoryId','pullId','commentId','commentRevision','body']
  when 'reviewDeleteComment' then array['repositoryId','pullId','commentId','commentRevision']
  when 'reviewResolve' then array['repositoryId','pullId','commentId','commentRevision','resolved']
  when 'repositoryEdit' then array['repositoryId','revision','operation','name']
  else null end;
 if needed is null or jsonb_typeof(p) is distinct from 'object' or not p?&needed or octet_length(p::text)>8192
 or exists(select from jsonb_object_keys(p) k where not k=any(needed))
 then raise exception 'Invalid arguments' using errcode='22023';end if;
 if act like 'access%' and act<>'accessView' then perform pg_advisory_xact_lock(87125904,1);
 else perform pg_advisory_xact_lock_shared(87125904,1);end if;
 r:=(p->>'repositoryId')::uuid;
 a:=studio_git_collab_private.authority(r,who);
 if a is null then raise exception 'Access denied' using errcode='42501';end if;
 if act not in ('accessView','pulls','pull') then
  perform singleton from studio_git_collab_private.budget where singleton for update;
  if not found then raise exception 'Missing global budget' using errcode='42501';end if;
 end if;
 if act in ('accessView','pulls','pull') then
  select * into repo from studio_git_private.repositories where repository_id=r for share;
 else
  select * into repo from studio_git_private.repositories where repository_id=r for update;
 end if;
 if not found then raise exception 'Access denied' using errcode='42501';end if;
 select * into resource from studio_git_collab_private.resources where repository_id=r;
 fresh:=not found;
 if act='accessView' then
  return jsonb_build_object('access',a,'subjectId',who,
   'grants',case when (a->'permissions')?'manage' then coalesce((select jsonb_agg(jsonb_build_object('kind',g.kind,'target',g.target,'role',g.role) order by g.kind,g.target) from studio_git_collab_private.grants g where repository_id=r),'[]'::jsonb) else '[]'::jsonb end,
   'audit',case when (a->'permissions')?'manage' then coalesce((select jsonb_agg(v order by (v->>'sequence')::int desc) from (select jsonb_build_object('sequence',e.sequence,'actor',e.actor,'action',e.action,'target',e.target,'details',e.details,'at',e.occurred_at) v from studio_git_collab_private.events e where repository_id=r order by sequence desc limit 100) x),'[]'::jsonb) else '[]'::jsonb end);
 end if;
 if act='pulls' then
  return jsonb_build_object('pulls',coalesce((select jsonb_agg(studio_git_collab_private.pull_view(r,pr.pull_id) order by pr.number desc) from studio_git_private.pull_requests pr where repository_id=r),'[]'::jsonb));
 end if;
 if act='pull' then
  pull_key:=(p->>'pullId')::uuid;cursor_key:=(p->>'cursor')::uuid;
  if cursor_key is not null then
   select c.created_at into cursor_at from studio_git_collab_private.comments c where c.id=cursor_key and c.repository_id=r and c.pull_id=pull_key;
   if not found then raise exception 'Comment cursor denied' using errcode='42501';end if;
  end if;
  result:=jsonb_build_object('pull',studio_git_collab_private.pull_view(r,pull_key),
   'comments',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'authorId',c.author_id,'parentId',c.parent_id,'body',c.body,'revision',c.revision,'resolved',c.resolved,'deleted',c.deleted,'createdAt',c.created_at) order by c.created_at,c.id)
    from (select x.* from studio_git_collab_private.comments x where x.repository_id=r and x.pull_id=pull_key
     and (cursor_key is null or (x.created_at,x.id)>(cursor_at,cursor_key)) order by x.created_at,x.id limit 32) c),'[]'::jsonb));
  return result||jsonb_build_object('nextCursor',case when
   (select count(*) from studio_git_collab_private.comments c where c.repository_id=r and c.pull_id=pull_key
    and (cursor_key is null or (c.created_at,c.id)>(cursor_at,cursor_key)))>32
   then result->'comments'->31->>'id' else null end);
 end if;
 if act like 'access%' then
  if not (a->'permissions')?'manage' then raise exception 'Access denied' using errcode='42501';end if;
  if act not in ('accessRevoke') and repo.archived then raise exception 'Archived repository' using errcode='42501';end if;
  if act in ('accessEnable','accessAdopt') then
   if p->>'confirmation' is distinct from repo.name or jsonb_typeof(p->'revision') is distinct from 'number'
    or (p->>'revision')::int is distinct from repo.revision
   then raise exception 'Repository changed' using errcode='40001';end if;
  end if;
  if act='accessEnable' then
   if not fresh or repo.owner_id<>who then raise exception 'Access denied' using errcode='42501';end if;
   insert into studio_git_collab_private.resources(repository_id,custodian,created_by) values(r,repo.owner_id,who);
   perform studio_git_collab_private.event(r,act,null,jsonb_build_object('gitRevision',repo.revision));
   return jsonb_build_object('accessRevision',1);
  end if;
  if jsonb_typeof(p->'accessRevision') is distinct from 'number' or (p->>'accessRevision')::int is distinct from coalesce(resource.revision,0)
  then raise exception 'Access changed' using errcode='40001';end if;
  if not fresh and resource.revision>=(case when act='accessRevoke' then 512 else 256 end)
  then raise exception 'Access history capacity' using errcode='54000';end if;
  if act='accessAdopt' then
   if resource.org_id is not null or repo.owner_id<>who then raise exception 'Access denied' using errcode='42501';end if;
   o:=(p->>'orgId')::uuid;
   ctx:=studio_git_collab_private.org_context(o,who);
   if ctx is null or ctx->>'role' not in ('owner','administrator') then raise exception 'Access denied' using errcode='42501';end if;
   if fresh then
    insert into studio_git_collab_private.resources(repository_id,custodian,org_id,created_by) values(r,repo.owner_id,o,who);
   else
    delete from studio_git_collab_private.grants where repository_id=r;
    update studio_git_collab_private.resources set org_id=o,revision=revision+1 where repository_id=r;
   end if;
   perform studio_git_collab_private.event(r,act,o,jsonb_build_object('gitRevision',repo.revision));
   return jsonb_build_object('accessRevision',coalesce(resource.revision,0)+1);
  end if;
  if fresh then raise exception 'Enable collaboration first' using errcode='42501';end if;
  if act in ('accessGrant','accessRevoke') then
   grant_kind:=p->>'kind';subject:=(p->>'target')::uuid;target_role:=p->>'role';
   if grant_kind is null or grant_kind not in ('subject','team') or subject is null then raise exception 'Invalid grant' using errcode='22023';end if;
   if act='accessRevoke' then
    delete from studio_git_collab_private.grants g where g.repository_id=r and g.kind=grant_kind and g.target=subject;
    if not found then raise exception 'Access changed' using errcode='40001';end if;
   else
    if target_role is null or target_role not in ('maintainer','developer','reviewer','readonly') or
      (grant_kind='subject' and subject=repo.owner_id and resource.org_id is null)
    then raise exception 'Invalid grant role' using errcode='22023';end if;
    ctx:=null;
    if resource.org_id is not null then
     ctx:=studio_git_collab_private.org_context(resource.org_id,case when grant_kind='subject' then subject else who end);
     if ctx is null or (grant_kind='team' and not (ctx->'teamIds')?subject::text) then raise exception 'Access denied' using errcode='42501';end if;
    elsif grant_kind='team' then raise exception 'Organization team required' using errcode='42501';end if;
    if not exists(select from studio_git_collab_private.grants g where g.repository_id=r and g.kind=grant_kind and g.target=subject)
     and (select count(*) from studio_git_collab_private.grants g where g.repository_id=r and g.kind=grant_kind)>=(case when grant_kind='subject' then 16 else 8 end)
    then raise exception 'Grant capacity' using errcode='54000';end if;
    insert into studio_git_collab_private.grants(repository_id,kind,target,role,joined_at)
     values(r,grant_kind,subject,target_role,case when resource.org_id is not null and grant_kind='subject' then (ctx->>'joinedAt')::timestamptz else null end)
     on conflict(repository_id,kind,target) do update set role=excluded.role,joined_at=excluded.joined_at;
   end if;
  elsif act='accessSettings' then
   if jsonb_typeof(p->'requiredApprovals') is distinct from 'number' or (p->>'requiredApprovals')::int not between 1 and 3
    or jsonb_typeof(p->'protectedRefs') is distinct from 'array' or jsonb_array_length(p->'protectedRefs') not between 1 and 8
    or exists(select from jsonb_array_elements(p->'protectedRefs') v where jsonb_typeof(v)<>'string')
   then raise exception 'Invalid protection' using errcode='22023';end if;
   select array_agg(v) into refs_value from jsonb_array_elements_text(p->'protectedRefs') v;
   if not 'refs/heads/main'=any(refs_value) or cardinality(refs_value)<>(select count(distinct v) from unnest(refs_value) v)
    or not studio_git_private.valid_refs((select jsonb_object_agg(v,repeat('1',40)) from unnest(refs_value) v))
   then raise exception 'Invalid protected refs' using errcode='22023';end if;
   update studio_git_collab_private.resources set required_approvals=(p->>'requiredApprovals')::int,protected_refs=refs_value where repository_id=r;
  end if;
  update studio_git_collab_private.resources set revision=revision+1 where repository_id=r;
  perform studio_git_collab_private.event(r,act,subject,case when act='accessSettings' then jsonb_build_object('requiredApprovals',p->'requiredApprovals','protectedRefs',p->'protectedRefs') else jsonb_strip_nulls(jsonb_build_object('kind',grant_kind,'role',target_role)) end,act='accessRevoke');
  return jsonb_build_object('accessRevision',resource.revision+1);
 end if;
 if act='repositoryEdit' then
  if not (a->'permissions')?'manage' then raise exception 'Access denied' using errcode='42501';end if;
  if fresh then
   return jsonb_build_object('revision',studio_git_private.edit_repository(r,(p->>'revision')::int,p->>'operation',p->>'name'));
  end if;
  if jsonb_typeof(p->'revision') is distinct from 'number' or (p->>'revision')::int<>repo.revision then raise exception 'Repository changed' using errcode='40001';end if;
  if p->>'operation' not in ('rename','archive','unarchive') or p->>'operation' is null then raise exception 'Invalid edit' using errcode='22023';end if;
  if repo.revision>=128 then raise exception 'History capacity' using errcode='54000';end if;
  if p->>'operation'='rename' and (repo.archived or jsonb_typeof(p->'name') is distinct from 'string' or length(btrim(p->>'name')) not between 1 and 60 or p->>'name'~'[[:cntrl:]]')
   or p->>'operation'<>'rename' and jsonb_typeof(p->'name') is distinct from 'null'
  then raise exception 'Invalid edit' using errcode='22023';end if;
  if p->>'operation'='archive' then
   update studio_git_private.pull_requests set status='open',approved_at=null,approved_session=null where repository_id=r and status='approved';
  end if;
  update studio_git_private.repositories set
   name=case when p->>'operation'='rename' then btrim(p->>'name') else repo.name end,
   archived=case when p->>'operation'='rename' then repo.archived else p->>'operation'='archive' end,
   revision=revision+1 where repository_id=r;
  insert into studio_git_private.audit(owner_id,repository_id,revision,digest,refs,operation,repository_name,archived)
   select owner_id,repository_id,revision,digest,refs,p->>'operation',name,archived from studio_git_private.repositories where repository_id=r;
  perform studio_git_collab_private.event(r,'repositoryEdit',null,jsonb_build_object('operation',p->>'operation','gitRevision',repo.revision+1),p->>'operation'='archive');
  return jsonb_build_object('revision',repo.revision+1);
 end if;
 if repo.archived then raise exception 'Archived repository' using errcode='42501';end if;
 if act='pullOpen' then
  if not (a->'permissions')?'write' then raise exception 'Access denied' using errcode='42501';end if;
  if p->>'authority' is distinct from a->>'authority' or (p->>'revision')::int is distinct from repo.revision then raise exception 'Review changed' using errcode='40001';end if;
  if fresh then return jsonb_build_object('pullId',studio_git_private.open_pull(r,(p->>'revision')::int,p->>'sourceRef',p->>'title'));end if;
  ref:=p->>'sourceRef';
  if ref is null or ref='refs/heads/main' or not repo.refs?ref or repo.refs->>ref=repo.refs->>'refs/heads/main'
   or jsonb_typeof(p->'title') is distinct from 'string' or length(btrim(p->>'title')) not between 1 and 120 or p->>'title'~'[[:cntrl:]]'
  then raise exception 'Invalid pull' using errcode='22023';end if;
  if exists(select from studio_git_private.pull_requests pr where repository_id=r and pr.source_ref=ref and pr.source_oid=repo.refs->>ref and pr.target_oid=repo.refs->>'refs/heads/main' and pr.status in ('open','approved'))
  then raise exception 'Review already open' using errcode='40001';end if;
  select coalesce(max(number),0)+1 into seq from studio_git_private.pull_requests where repository_id=r;
  if seq>64 then raise exception 'Review capacity' using errcode='54000';end if;
  pull_key:=gen_random_uuid();
  insert into studio_git_private.pull_requests(owner_id,repository_id,pull_id,number,title,source_ref,source_oid,target_oid,author_id)
   values(repo.owner_id,r,pull_key,seq,btrim(p->>'title'),ref,repo.refs->>ref,repo.refs->>'refs/heads/main',who);
  perform studio_git_collab_private.event(r,act,pull_key,jsonb_build_object('sourceOid',repo.refs->>ref,'targetOid',repo.refs->>'refs/heads/main'));
  return jsonb_build_object('pullId',pull_key);
 end if;
 pull_key:=(p->>'pullId')::uuid;
 select * into pull from studio_git_private.pull_requests where repository_id=r and pull_id=pull_key for update;
 if not found then raise exception 'Access denied' using errcode='42501';end if;
 if act='pullClose' then
  if who<>pull.author_id and not (a->'permissions')?'merge' then raise exception 'Access denied' using errcode='42501';end if;
  if fresh then perform studio_git_private.close_pull(r,pull_key);
  else
   if pull.status not in ('open','approved') then raise exception 'Review changed' using errcode='40001';end if;
   update studio_git_private.pull_requests set status='closed',approved_session=null,approved_at=null,updated_at=clock_timestamp() where repository_id=r and pull_id=pull_key;
   perform studio_git_collab_private.event(r,act,pull_key,'{}',true);
  end if;
  return jsonb_build_object('closed',true);
 end if;
 if pull.status not in ('open','approved') then raise exception 'Review changed' using errcode='40001';end if;
 if act='pullApprove' then
  if not (a->'permissions')?'review' or (not fresh and (who=pull.author_id or (cardinality(pull.reviewers)>0 and not who=any(pull.reviewers))))
  then raise exception 'Independent reviewer required' using errcode='42501';end if;
  if (p->>'revision')::int is distinct from repo.revision or p->>'authority' is distinct from a->>'authority'
   or p->>'sourceOid' is distinct from pull.source_oid or p->>'targetOid' is distinct from pull.target_oid
   or repo.refs->>pull.source_ref is distinct from pull.source_oid or repo.refs->>'refs/heads/main' is distinct from pull.target_oid
  then raise exception 'Review changed' using errcode='40001';end if;
  if fresh then perform studio_git_private.approve_pull(r,pull_key,p->>'sourceOid',p->>'targetOid');
  else
   delete from studio_git_collab_private.approvals v where v.repository_id=r and v.pull_id=pull_key
    and (v.git_revision<>repo.revision or v.authority<>a->>'authority' or v.review_epoch<>pull.review_epoch);
   if not exists(select from studio_git_collab_private.approvals v where v.repository_id=r and v.pull_id=pull_key and v.reviewer=who)
    and (select count(*) from studio_git_collab_private.approvals v where v.repository_id=r and v.pull_id=pull_key)>=8
   then raise exception 'Approval capacity' using errcode='54000';end if;
   insert into studio_git_collab_private.approvals(custodian,repository_id,pull_id,reviewer,session_id,expires_at,mfa_at,source_oid,target_oid,git_revision,authority,review_epoch)
   values(repo.owner_id,r,pull_key,who,current_setting('studio_git.session_id')::uuid,current_setting('studio_collab.expires_at')::bigint,
    current_setting('studio_collab.mfa_at')::bigint,pull.source_oid,pull.target_oid,repo.revision,a->>'authority',pull.review_epoch)
   on conflict(repository_id,pull_id,reviewer) do update set session_id=excluded.session_id,expires_at=excluded.expires_at,mfa_at=excluded.mfa_at,
    source_oid=excluded.source_oid,target_oid=excluded.target_oid,git_revision=excluded.git_revision,authority=excluded.authority,review_epoch=excluded.review_epoch,approved_at=clock_timestamp();
   perform studio_git_collab_private.event(r,act,pull_key,jsonb_build_object('sourceOid',pull.source_oid,'targetOid',pull.target_oid));
  end if;
  return jsonb_build_object('approved',true);
 end if;
 if fresh then raise exception 'Enable collaboration first' using errcode='42501';end if;
 if act='reviewAssign' then
  if not (a->'permissions')?'merge' then raise exception 'Access denied' using errcode='42501';end if;
  if (p->>'reviewEpoch')::int is distinct from pull.review_epoch then raise exception 'Review changed' using errcode='40001';end if;
  if jsonb_typeof(p->'reviewers') is distinct from 'array' or jsonb_array_length(p->'reviewers')>8 or pull.review_epoch>=128 then raise exception 'Review capacity' using errcode='54000';end if;
  select coalesce(array_agg(v::uuid),'{}') into reviewers_value from jsonb_array_elements_text(p->'reviewers') v;
  if cardinality(reviewers_value)<>(select count(distinct v) from unnest(reviewers_value) v) then raise exception 'Invalid reviewers' using errcode='22023';end if;
  foreach subject in array reviewers_value loop
   ctx:=studio_git_collab_private.authority(r,subject);
   if ctx is null or not (ctx->'permissions')?'review' or subject=pull.author_id then raise exception 'Reviewer denied' using errcode='42501';end if;
  end loop;
  update studio_git_private.pull_requests set reviewers=reviewers_value,review_epoch=review_epoch+1 where repository_id=r and pull_id=pull_key;
  perform studio_git_collab_private.event(r,act,pull_key,jsonb_build_object('reviewers',reviewers_value));
  return jsonb_build_object('reviewEpoch',pull.review_epoch+1);
 end if;
 if act='reviewComment' then
  if not ((a->'permissions')?'write' or (a->'permissions')?'review') then raise exception 'Access denied' using errcode='42501';end if;
  if jsonb_typeof(p->'body') is distinct from 'string' or length(btrim(p->>'body')) not between 1 and 2000 or p->>'body'~'[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]'
  then raise exception 'Invalid comment' using errcode='22023';end if;
  root_id:=(p->>'parentId')::uuid;
  if root_id is not null and not exists(select from studio_git_collab_private.comments c where c.id=root_id and c.repository_id=r and c.pull_id=pull_key and c.parent_id is null and not c.deleted)
  then raise exception 'Thread denied' using errcode='42501';end if;
  if root_id is not null then
   update studio_git_collab_private.comments set resolved=false,revision=revision+1 where comments.id=root_id and revision<31;
   if not found then raise exception 'Thread capacity' using errcode='54000';end if;
  end if;
  if (select count(*) from studio_git_collab_private.comments where repository_id=r)>=128 then raise exception 'Comment capacity' using errcode='54000';end if;
  update studio_git_collab_private.budget set comments=comments+1,comment_bytes=comment_bytes+octet_length(btrim(p->>'body'))
   where singleton and comments<1024 and comment_bytes+octet_length(btrim(p->>'body'))<=1048576;
  if not found then raise exception 'Global comment capacity' using errcode='54000';end if;
  insert into studio_git_collab_private.comments(custodian,repository_id,pull_id,author_id,parent_id,body) values(repo.owner_id,r,pull_key,who,root_id,btrim(p->>'body')) returning comments.id into subject;
  perform studio_git_collab_private.event(r,act,subject,jsonb_build_object('pullId',pull_key,'parentId',root_id));
  return jsonb_build_object('commentId',subject,'revision',1);
 end if;
 subject:=(p->>'commentId')::uuid;
 select * into comment from studio_git_collab_private.comments c where c.id=subject and c.repository_id=r and c.pull_id=pull_key for update;
 if not found then raise exception 'Comment denied' using errcode='42501';end if;
 if (p->>'commentRevision')::int is distinct from comment.revision or comment.deleted then raise exception 'Comment changed' using errcode='40001';end if;
 if act='reviewResolve' then
  if not ((a->'permissions')?'review' or (a->'permissions')?'merge') or comment.parent_id is not null
   or jsonb_typeof(p->'resolved') is distinct from 'boolean'
  then raise exception 'Resolution denied' using errcode='42501';end if;
  if comment.revision>=31 then raise exception 'Comment capacity' using errcode='54000';end if;
  update studio_git_collab_private.comments set resolved=(p->>'resolved')::boolean,revision=revision+1 where comments.id=subject;
 elsif act='reviewEditComment' then
  if who<>comment.author_id or not ((a->'permissions')?'write' or (a->'permissions')?'review') then raise exception 'Comment denied' using errcode='42501';end if;
  if comment.revision>=31 then raise exception 'Comment capacity' using errcode='54000';end if;
  if jsonb_typeof(p->'body') is distinct from 'string' or length(btrim(p->>'body')) not between 1 and 2000 or p->>'body'~'[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]'
  then raise exception 'Invalid comment' using errcode='22023';end if;
  update studio_git_collab_private.budget set comment_bytes=comment_bytes+octet_length(btrim(p->>'body'))-octet_length(comment.body)
   where singleton and comment_bytes+octet_length(btrim(p->>'body'))-octet_length(comment.body) between 0 and 1048576;
  if not found then raise exception 'Global comment capacity' using errcode='54000';end if;
  update studio_git_collab_private.comments set body=btrim(p->>'body'),revision=revision+1,resolved=false where comments.id=subject;
  if comment.parent_id is not null then
   update studio_git_collab_private.comments set resolved=false,revision=revision+1 where comments.id=comment.parent_id and revision<31 and not deleted;
   if not found then raise exception 'Thread capacity' using errcode='54000';end if;
  end if;
 elsif act='reviewDeleteComment' then
  if who<>comment.author_id and not (a->'permissions')?'manage' then raise exception 'Comment denied' using errcode='42501';end if;
  update studio_git_collab_private.budget set comment_bytes=comment_bytes-octet_length(comment.body)
   where singleton and comment_bytes>=octet_length(comment.body);
  if not found then raise exception 'Comment budget integrity' using errcode='42501';end if;
  update studio_git_collab_private.comments set body='',deleted=true,revision=revision+1 where comments.id=subject;
 else raise exception 'Invalid action' using errcode='22023';end if;
 perform studio_git_collab_private.event(r,act,subject,jsonb_build_object('pullId',pull_key,'revision',comment.revision+1),act='reviewDeleteComment');
 return jsonb_build_object('revision',comment.revision+1);
end $$;

create function studio_git_collab_private.write_bundle(r uuid,expected integer,issued_authority text,ref text,old_id text,new_id text,b bytea,f jsonb,p uuid default null,source_id text default null) returns jsonb
language plpgsql security definer set search_path='' set row_security=on as $$
declare who uuid:=studio_git_collab_private.actor();repo studio_git_private.repositories%rowtype;
 pull studio_git_private.pull_requests%rowtype;a jsonb;proofs jsonb:='[]';d text:=encode(sha256(b),'hex');delta integer;next_revision integer;
begin
 perform pg_advisory_xact_lock_shared(87125904,1);
 a:=studio_git_collab_private.authority(r,who);
 if a is null or not ((a->'permissions')?(case when p is null then 'write' else 'merge' end))
 then raise exception 'Access denied' using errcode='42501';end if;
 if issued_authority is distinct from a->>'authority' then raise exception 'Authority changed' using errcode='40001';end if;
 if (a->>'shared')::boolean then
  perform singleton from studio_git_collab_private.budget where singleton for update;
  if not found then raise exception 'Missing global budget' using errcode='42501';end if;
 end if;
 select * into repo from studio_git_private.repositories where repository_id=r for update;
 if not found or repo.archived then raise exception 'Access denied' using errcode='42501';end if;
 if not (a->>'shared')::boolean then
  if p is null then next_revision:=studio_git_private.commit_bundle(r,expected,ref,old_id,new_id,b,f);
  else next_revision:=studio_git_private.merge_pull(r,p,expected,source_id,old_id,new_id,b,f);end if;
  return jsonb_build_object('revision',next_revision,'mergedOid',case when p is null then null else new_id end,'proofs','[]'::jsonb);
 end if;
 if expected is distinct from repo.revision or old_id is distinct from coalesce(repo.refs->>ref,repeat('0',40))
 then raise exception 'Git revision conflict' using errcode='40001';end if;
 if repo.revision>=128 then raise exception 'History capacity' using errcode='54000';end if;
 if ref is null or old_id is null or new_id is null or new_id in (old_id,repeat('0',40))
 or b is null or octet_length(b) not between 32 and 4194304 or not studio_git_private.valid_refs(f)
 or f->>ref is distinct from new_id or (repo.refs-ref) is distinct from (f-ref)
 then raise exception 'Git update denied' using errcode='42501';end if;
 if p is null then
  if (a->'protectedRefs')?ref then raise exception 'Protected ref' using errcode='42501';end if;
 else
  if ref<>'refs/heads/main' then raise exception 'Invalid merge ref' using errcode='42501';end if;
  select * into pull from studio_git_private.pull_requests where repository_id=r and pull_id=p for update;
  if not found then raise exception 'Access denied' using errcode='42501';end if;
  if pull.status not in ('open','approved') or source_id is distinct from pull.source_oid or old_id is distinct from pull.target_oid
   or repo.refs->>pull.source_ref is distinct from source_id then raise exception 'Review changed' using errcode='40001';end if;
  if exists(select from studio_git_collab_private.comments c where c.repository_id=r and c.pull_id=p and c.parent_id is null and not c.deleted and not c.resolved)
  then raise exception 'Unresolved conversation' using errcode='42501';end if;
  proofs:=studio_git_collab_private.valid_approvals(r,p);
  if jsonb_array_length(proofs)<(a->>'requiredApprovals')::int then raise exception 'Independent approvals required' using errcode='42501';end if;
 end if;
 delta:=octet_length(b)-octet_length(repo.bundle);
 update studio_git_private.global_budget set bytes=bytes+delta where singleton and bytes+delta between 0 and 67108864;
 if not found then raise exception 'Git capacity' using errcode='54000';end if;
 update studio_git_private.owner_budget set bytes=bytes+delta where owner_id=repo.owner_id and bytes+delta between 0 and 16777216;
 if not found then raise exception 'Git capacity' using errcode='54000';end if;
 update studio_git_private.repositories set bundle=b,refs=f,digest=d,revision=revision+1 where repository_id=r;
 insert into studio_git_private.audit(owner_id,repository_id,revision,digest,refs) values(repo.owner_id,r,repo.revision+1,d,f);
 if p is not null then
  update studio_git_private.pull_requests set status='merged',merged_oid=new_id,updated_at=clock_timestamp() where repository_id=r and pull_id=p;
 end if;
 perform studio_git_collab_private.event(r,case when p is null then 'push' else 'merge' end,p,
  jsonb_build_object('ref',ref,'oldOid',old_id,'newOid',new_id,'gitRevision',repo.revision+1,'authority',issued_authority));
 return jsonb_build_object('revision',repo.revision+1,'mergedOid',case when p is null then null else new_id end,'proofs',proofs);
end $$;
do $$ declare fn regprocedure;begin
 for fn in select oid::regprocedure from pg_proc where pronamespace='studio_git_collab_private'::regnamespace and proname<>'org_context' loop
  execute format('alter function %s owner to studio_git_collab_owner',fn);
  execute format('revoke all on function %s from public,studio_git_runtime,studio_git_runtime_backend',fn);
 end loop;
end $$;
grant execute on function studio_git_collab_private.personal_access(uuid,uuid) to studio_git_owner,studio_git_runtime;
grant execute on function studio_git_collab_private.snapshot(uuid),studio_git_collab_private.list_repositories(),
 studio_git_collab_private.command(text,jsonb),
 studio_git_collab_private.write_bundle(uuid,integer,text,text,text,text,bytea,jsonb,uuid,text) to studio_git_runtime;
commit;
