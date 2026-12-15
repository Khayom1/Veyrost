-- Optional canonical branch lifecycle. Source migration only; no role login,
-- production binding, retained-data erasure or provider action is enabled.
-- Apply after native-git-draft.sql and the existing native collaboration schema.
begin;
set local lock_timeout='2s';
set local statement_timeout='20s';
do $branch_gate$ begin
 if current_database()<>'veyrost_studio' or current_setting('server_version_num')::int<170000
 or to_regnamespace('auth') is not null
 or to_regprocedure('studio_git_draft_private.publish(uuid,integer,text,bytea,jsonb)') is null
 or to_regprocedure('studio_git_collab_private.authority(uuid,uuid)') is null
 then raise exception 'Dedicated reviewed native draft database required';end if;
end $branch_gate$;
create schema studio_git_branch_private authorization studio_git_collab_owner;
revoke all on schema studio_git_branch_private from public;
grant usage on schema studio_git_branch_private to studio_git_runtime;

create function studio_git_branch_private.name_ok(n text) returns boolean
language sql immutable security invoker set search_path='' as $$
 select coalesce(n~'^refs/heads/[a-z0-9][a-z0-9._/-]{0,47}$' and n not like '%..%' and n not like '%//%'
  and right(n,1) not in('/','.') and not exists(
   select from unnest(string_to_array(n,'/')) part where left(part,1)='.' or right(part,5)='.lock'),false)
$$;
create table studio_git_branch_private.operations(
 id uuid primary key,
 actor uuid not null references studio_identity_private.subjects(id) on delete restrict,
 repository_id uuid not null references studio_git_private.repositories(repository_id) on delete restrict,
 kind text not null check(kind in('rename','delete','restore')),
 ref text not null check(studio_git_branch_private.name_ok(ref) and ref<>'refs/heads/main'),
 oid text not null check(oid~'^[0-9a-f]{40}$'),
 new_ref text check(new_ref is null or (studio_git_branch_private.name_ok(new_ref) and new_ref<>'refs/heads/main')),
 main_oid text not null check(main_oid~'^[0-9a-f]{40}$'),
 prior_revision integer not null check(prior_revision between 1 and 127),
 revision integer not null check(revision=prior_revision+1 and revision between 2 and 128),
 receipt_id uuid references studio_git_branch_private.operations(id) on delete restrict,
 bytes integer not null check(bytes between 1 and 2048),
 created_at timestamptz not null default clock_timestamp(),
 check((kind='rename' and new_ref is not null and new_ref<>ref and receipt_id is null)
  or(kind='delete' and new_ref is null and receipt_id is null)
  or(kind='restore' and new_ref is null and receipt_id is not null))
);
create unique index branch_receipt_once on studio_git_branch_private.operations(receipt_id) where kind='restore';
create index branch_actor_history on studio_git_branch_private.operations(repository_id,actor,revision);
create table studio_git_branch_private.budget(
 singleton boolean primary key check(singleton),
 events integer not null default 0 check(events between 0 and 512),
 bytes integer not null default 0 check(bytes between 0 and 1048576)
);
insert into studio_git_branch_private.budget(singleton) values(true);
do $branch_tables$ declare n text;begin
 foreach n in array array['operations','budget'] loop
  execute format('alter table studio_git_branch_private.%I owner to studio_git_collab_owner',n);
  execute format('alter table studio_git_branch_private.%I enable row level security',n);
  execute format('alter table studio_git_branch_private.%I force row level security',n);
  execute format('revoke all on table studio_git_branch_private.%I from public,studio_git_runtime,studio_git_runtime_backend',n);
  execute format('create policy internal_owner on studio_git_branch_private.%I for all to studio_git_collab_owner using(true) with check(true)',n);
 end loop;
end $branch_tables$;
create function studio_git_branch_private.repository_view(repo studio_git_private.repositories,a jsonb) returns jsonb
language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('repositoryId',repo.repository_id,'name',repo.name,'archived',repo.archived,
  'revision',repo.revision,'refs',repo.refs)||a
$$;
create function studio_git_branch_private.operation_view(entry studio_git_branch_private.operations) returns jsonb
language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('operationId',entry.id,'kind',entry.kind,'ref',entry.ref,'oid',entry.oid,
  'newRef',entry.new_ref,'receiptId',case when entry.kind='delete' then entry.id else entry.receipt_id end,
  'revision',entry.revision,'createdAt',entry.created_at)
$$;
create function studio_git_branch_private.receipt_view(entry studio_git_branch_private.operations) returns jsonb
language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('receiptId',entry.id,'ref',entry.ref,'oid',entry.oid,
  'deletedRevision',entry.revision,'deletedAt',entry.created_at,
  'restoredRevision',(select x.revision from studio_git_branch_private.operations x where x.receipt_id=entry.id and x.kind='restore'),
  'restoredAt',(select x.created_at from studio_git_branch_private.operations x where x.receipt_id=entry.id and x.kind='restore'),
  'invalidated',exists(select from studio_git_branch_private.operations x where x.receipt_id=entry.id and x.kind='restore')
   or exists(select from studio_git_private.audit a where a.repository_id=entry.repository_id
    and a.revision>entry.revision and a.refs?entry.ref))
$$;

-- Shared by preflight and final publication. This exclusive lock is first:
-- no repository-then-draft-budget inversion and no stale dependency window.
-- Every ordinary draft/review/native/ACL/member operation uses this same gate.
create function studio_git_branch_private.context(input jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare who uuid;rid uuid;operation_key uuid;kind_value text;needed text[];v_source_ref text;source_oid text;
 destination text;receipt_key uuid;repo studio_git_private.repositories%rowtype;
 receipt studio_git_branch_private.operations%rowtype;a jsonb;expected_refs jsonb;budget_row studio_git_branch_private.budget%rowtype;
begin
 perform pg_advisory_xact_lock(87125904,1);
 who:=studio_git_collab_private.actor();
 kind_value:=case input->>'action' when 'renameBranch' then 'rename' when 'deleteBranch' then 'delete'
  when 'restoreBranch' then 'restore' else null end;
 needed:=case kind_value
  when 'rename' then array['action','repositoryId','revision','ref','oid','newRef','operationId']
  when 'delete' then array['action','repositoryId','revision','ref','oid','confirmation','operationId']
  when 'restore' then array['action','repositoryId','revision','receiptId','confirmation','operationId'] else null end;
 if needed is null or jsonb_typeof(input) is distinct from 'object' or octet_length(input::text)>2048
  or not input?&needed or exists(select from jsonb_object_keys(input) k where not k=any(needed))
  or exists(select from unnest(array['action','repositoryId','operationId']) k where jsonb_typeof(input->k) is distinct from 'string')
  or input->>'repositoryId' !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
  or input->>'operationId' !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
  or jsonb_typeof(input->'revision') is distinct from 'number'
  or input->>'revision' !~ '^[0-9]+$' or (input->>'revision')::integer not between 1 and 128
 then raise exception 'Invalid branch request' using errcode='22023';end if;
 rid:=(input->>'repositoryId')::uuid;operation_key:=(input->>'operationId')::uuid;
 a:=studio_git_collab_private.authority(rid,who);
 if a is null or not ((a->'permissions')?'write') then raise exception 'Branch access denied' using errcode='42501';end if;
 select * into budget_row from studio_git_branch_private.budget where singleton for update;
 if not found then raise exception 'Missing branch budget' using errcode='42501';end if;
 if (a->>'shared')::boolean then
  perform singleton from studio_git_collab_private.budget where singleton for update;
  if not found then raise exception 'Missing collaboration budget' using errcode='42501';end if;
 end if;
 select * into repo from studio_git_private.repositories where repository_id=rid for update;
 if not found then raise exception 'Branch access denied' using errcode='42501';end if;
 if repo.archived then raise exception 'Archived repository' using errcode='PBR07';end if;
 if exists(select from studio_git_branch_private.operations where id=operation_key)
 then raise exception 'Operation already recorded' using errcode='40001';end if;
 if repo.revision is distinct from (input->>'revision')::integer
 then raise exception 'Branch revision changed' using errcode='40001';end if;
 if repo.revision>=128 or budget_row.events>=512 then raise exception 'Branch history capacity' using errcode='54000';end if;
 if kind_value='restore' then
  if jsonb_typeof(input->'receiptId') is distinct from 'string'
   or input->>'receiptId' !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
   or jsonb_typeof(input->'confirmation') is distinct from 'string'
  then raise exception 'Invalid receipt' using errcode='22023';end if;
  receipt_key:=(input->>'receiptId')::uuid;
  select * into receipt from studio_git_branch_private.operations
   where id=receipt_key and actor=who and repository_id=rid and kind='delete';
  if not found then raise exception 'Receipt unavailable' using errcode='PBR06';end if;
  if (studio_git_branch_private.receipt_view(receipt)->>'invalidated')::boolean
  then raise exception 'Receipt unavailable' using errcode='PBR06';end if;
  v_source_ref:=receipt.ref;source_oid:=receipt.oid;
  if input->>'confirmation' is distinct from substring(v_source_ref from 12)
  then raise exception 'Branch confirmation required' using errcode='22023';end if;
  destination:=v_source_ref;
 else
  v_source_ref:=input->>'ref';source_oid:=input->>'oid';
  if jsonb_typeof(input->'ref') is distinct from 'string' or not studio_git_branch_private.name_ok(v_source_ref)
   or jsonb_typeof(input->'oid') is distinct from 'string' or source_oid !~ '^[0-9a-f]{40}$'
  then raise exception 'Invalid branch' using errcode='22023';end if;
  if kind_value='rename' then
   destination:=input->>'newRef';
   if jsonb_typeof(input->'newRef') is distinct from 'string' or not studio_git_branch_private.name_ok(destination) or destination=v_source_ref
   then raise exception 'Invalid destination' using errcode='22023';end if;
  elsif jsonb_typeof(input->'confirmation') is distinct from 'string' or input->>'confirmation' is distinct from substring(v_source_ref from 12)
  then raise exception 'Branch confirmation required' using errcode='22023';end if;
 end if;
 if v_source_ref='refs/heads/main' or (a->'protectedRefs')?v_source_ref
  or destination='refs/heads/main' or (destination is not null and (a->'protectedRefs')?destination)
 then raise exception 'Protected branch' using errcode='PBR01';end if;
 if kind_value<>'restore' and repo.refs->>v_source_ref is distinct from source_oid
 then raise exception 'Branch changed' using errcode='40001';end if;
 -- Exact and prefix collisions include the old source name. A rename cannot
 -- turn a ref file into its own directory within one native ref transaction.
 if destination is not null and exists(select from jsonb_object_keys(repo.refs) n
  where n=destination or starts_with(n,destination||'/') or starts_with(destination,n||'/'))
 then raise exception 'Branch name in use' using errcode='PBR05';end if;
 if exists(select from studio_git_draft_private.drafts d where d.repository_id=rid
  and d.state='active' and (d.ref=v_source_ref or d.ref=destination))
 then raise exception 'Active draft blocks branch change' using errcode='PBR03';end if;
 if exists(select from studio_git_private.pull_requests p where p.repository_id=rid
  and p.status in('open','approved') and (p.source_ref=v_source_ref or p.source_ref=destination))
 then raise exception 'Active review blocks branch change' using errcode='PBR04';end if;
 expected_refs:=repo.refs;
 if kind_value='restore' then expected_refs:=expected_refs||jsonb_build_object(v_source_ref,source_oid);
 else
  expected_refs:=expected_refs-v_source_ref;
  if kind_value='rename' then expected_refs:=expected_refs||jsonb_build_object(destination,source_oid);end if;
 end if;
 if (select count(*) from jsonb_object_keys(expected_refs))>16 then raise exception 'Branch capacity' using errcode='54000';end if;
 if not studio_git_private.valid_refs(expected_refs) then raise exception 'Invalid branch map' using errcode='22023';end if;
 return jsonb_build_object('repository',studio_git_branch_private.repository_view(repo,a),'access',a,
  'intent',jsonb_build_object('kind',kind_value,'ref',v_source_ref,'oid',source_oid,
   'newRef',case when kind_value='rename' then destination else null end,'mainOid',repo.refs->>'refs/heads/main'),
  'expectedRefs',expected_refs,'receiptId',receipt_key);
end $$;

-- No private actor, draft identifier/body, reviewer or session is projected.
-- Outcome and current revision are read under one shared gate: a newer revision
-- proves that an absent old expected-revision mutation can no longer commit.
create function studio_git_branch_private.command(op text,input jsonb) returns jsonb
language plpgsql security definer set search_path='' set row_security=on as $$
declare who uuid;rid uuid;operation_key uuid;repo studio_git_private.repositories%rowtype;
 entry studio_git_branch_private.operations%rowtype;a jsonb;receipts jsonb;needed text[];
begin
 perform pg_advisory_xact_lock_shared(87125904,1);
 who:=studio_git_collab_private.actor();
 needed:=case op when 'state' then array['repositoryId'] when 'outcome' then array['repositoryId','operationId'] else null end;
 if needed is null or jsonb_typeof(input) is distinct from 'object' or octet_length(input::text)>1024
  or not input?&needed or exists(select from jsonb_object_keys(input) k where not k=any(needed))
  or jsonb_typeof(input->'repositoryId') is distinct from 'string'
  or input->>'repositoryId' !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
 then raise exception 'Invalid branch read' using errcode='22023';end if;
 rid:=(input->>'repositoryId')::uuid;
 a:=studio_git_collab_private.authority(rid,who);
 if a is null or not ((a->'permissions')?'write') then raise exception 'Branch access denied' using errcode='42501';end if;
 select * into repo from studio_git_private.repositories where repository_id=rid for share;
 if not found then raise exception 'Branch access denied' using errcode='42501';end if;
 if op='outcome' then
  if jsonb_typeof(input->'operationId') is distinct from 'string'
   or input->>'operationId' !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
  then raise exception 'Invalid operation' using errcode='22023';end if;
  operation_key:=(input->>'operationId')::uuid;
  select * into entry from studio_git_branch_private.operations where id=operation_key and actor=who and repository_id=rid;
  return jsonb_build_object('repository',studio_git_branch_private.repository_view(repo,a),
   'outcome',case when found then studio_git_branch_private.operation_view(entry) else null end);
 end if;
 select coalesce(jsonb_agg(studio_git_branch_private.receipt_view(d) order by d.revision desc),'[]'::jsonb) into receipts
  from studio_git_branch_private.operations d where d.repository_id=rid and d.actor=who and d.kind='delete';
 return jsonb_build_object('repository',studio_git_branch_private.repository_view(repo,a),'receipts',receipts,
  'limits',jsonb_build_object('refs',16,'revisions',128,'journalEvents',512,'journalBytes',1048576));
end $$;
create function studio_git_branch_private.prepare(input jsonb) returns table(
 repository_id uuid,name text,archived boolean,revision integer,refs jsonb,bundle bytea,digest text,access jsonb,intent jsonb)
language plpgsql security definer set search_path='' set row_security=on as $$
declare ctx jsonb;
begin
 ctx:=studio_git_branch_private.context(input);
 return query select n.repository_id,n.name,n.archived,n.revision,n.refs,n.bundle,n.digest,ctx->'access',ctx->'intent'
  from studio_git_private.repositories n where n.repository_id=(input->>'repositoryId')::uuid;
end $$;
create function studio_git_branch_private.publish(input jsonb,issued_authority text,pinned_main text,b bytea,f jsonb) returns jsonb
language plpgsql security definer set search_path='' set row_security=on as $$
declare ctx jsonb;a jsonb;intent jsonb;who uuid;rid uuid;operation_key uuid;receipt_key uuid;delta integer;charge integer;
 repo studio_git_private.repositories%rowtype;entry studio_git_branch_private.operations%rowtype;
 receipt studio_git_branch_private.operations%rowtype;detail jsonb;
begin
 ctx:=studio_git_branch_private.context(input);
 a:=ctx->'access';intent:=ctx->'intent';rid:=(input->>'repositoryId')::uuid;
 who:=studio_git_collab_private.actor();operation_key:=(input->>'operationId')::uuid;receipt_key:=(ctx->>'receiptId')::uuid;
 if issued_authority is distinct from a->>'authority' or pinned_main is distinct from intent->>'mainOid'
 then raise exception 'Branch authority or main changed' using errcode='40001';end if;
 if b is null or octet_length(b) not between 32 and 4194304 or f is distinct from ctx->'expectedRefs'
  or not studio_git_private.valid_refs(f)
 then raise exception 'Invalid native branch candidate' using errcode='42501';end if;
 select * into repo from studio_git_private.repositories where repository_id=rid;
 detail:=jsonb_build_object('operationId',operation_key,'kind',intent->>'kind','ref',intent->>'ref','oid',intent->>'oid',
  'newRef',intent->'newRef','receiptId',receipt_key,'mainOid',pinned_main,'gitRevision',repo.revision+1,'authority',issued_authority);
 charge:=octet_length((detail||jsonb_build_object('actor',who,'repositoryId',rid))::text);
 if charge not between 1 and 2048 then raise exception 'Branch event capacity' using errcode='54000';end if;
 update studio_git_branch_private.budget set events=events+1,bytes=bytes+charge
  where singleton and events<512 and bytes+charge<=1048576;
 if not found then raise exception 'Branch journal capacity' using errcode='54000';end if;
 delta:=octet_length(b)-octet_length(repo.bundle);
 update studio_git_private.global_budget set bytes=bytes+delta where singleton and bytes+delta between 0 and 67108864;
 if not found then raise exception 'Global Git capacity' using errcode='54000';end if;
 update studio_git_private.owner_budget set bytes=bytes+delta where owner_id=repo.owner_id and bytes+delta between 0 and 16777216;
 if not found then raise exception 'Owner Git capacity' using errcode='54000';end if;
 update studio_git_private.repositories set bundle=b,refs=f,digest=encode(sha256(b),'hex'),revision=revision+1
  where repository_id=rid and revision=(input->>'revision')::integer returning * into repo;
 if not found then raise exception 'Branch changed' using errcode='40001';end if;
 insert into studio_git_private.audit(owner_id,repository_id,revision,digest,refs)
  values(repo.owner_id,rid,repo.revision,repo.digest,repo.refs);
 insert into studio_git_branch_private.operations(id,actor,repository_id,kind,ref,oid,new_ref,main_oid,prior_revision,revision,receipt_id,bytes)
  values(operation_key,who,rid,intent->>'kind',intent->>'ref',intent->>'oid',intent->>'newRef',pinned_main,
   repo.revision-1,repo.revision,receipt_key,charge) returning * into entry;
 if (a->>'shared')::boolean then
  -- Managers may inspect the shared audit, but actor-private recovery and
  -- request-correlation identifiers belong only to the private journal.
  perform studio_git_collab_private.event(rid,input->>'action',null,detail-'operationId'-'receiptId');
 end if;
 if entry.kind='delete' then receipt:=entry;
 elsif entry.kind='restore' then select * into receipt from studio_git_branch_private.operations where id=receipt_key;end if;
 return jsonb_build_object('repository',studio_git_branch_private.repository_view(repo,a),
  'outcome',studio_git_branch_private.operation_view(entry),
  'receipt',case when entry.kind='rename' then null else studio_git_branch_private.receipt_view(receipt) end);
end $$;
do $branch_functions$ declare fn regprocedure;begin
 for fn in select oid::regprocedure from pg_proc where pronamespace='studio_git_branch_private'::regnamespace loop
  execute format('alter function %s owner to studio_git_collab_owner',fn);
  execute format('revoke all on function %s from public,studio_git_runtime,studio_git_runtime_backend',fn);
 end loop;
end $branch_functions$;
grant execute on function studio_git_branch_private.command(text,jsonb),
 studio_git_branch_private.prepare(jsonb),
 studio_git_branch_private.publish(jsonb,text,text,bytea,jsonb) to studio_git_runtime;
commit;
