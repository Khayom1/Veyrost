-- Optional shared issue links to exact canonical Git commits or pull requests.
-- Install after project-schema.sql and native-git-collaboration.sql on the
-- dedicated private Studio database. No login, route or production data is enabled.
begin;
set local lock_timeout='2s';
set local statement_timeout='20s';
do $$ begin
 if current_database()<>'veyrost_studio' or current_setting('server_version_num')::int<170000
 or to_regnamespace('auth') is not null
 or to_regprocedure('studio_git_collab_private.org_context(uuid,uuid)') is null
 or to_regprocedure('studio_project_private.command(text,jsonb)') is null
 then raise exception 'Reviewed private project and native collaboration schemas required';end if;
end $$;
create schema studio_change_links_private;
revoke all on schema studio_change_links_private from public;
grant usage on schema studio_change_links_private to studio_git_collab_owner,studio_collab_owner,studio_git_runtime;

create table studio_change_links_private.links(
 id uuid primary key default gen_random_uuid(),
 org_id uuid not null,project_id uuid not null,issue_id uuid not null,
 custodian uuid not null,repository_id uuid not null,
 kind text not null check(kind in ('commit','pull')),
 commit_oid text check(commit_oid~'^[0-9a-f]{40}$'),pull_id uuid,
 created_by uuid not null references studio_identity_private.subjects(id) on delete restrict,
 created_at timestamptz not null default clock_timestamp(),
 revision integer not null default 1 check(revision in (1,2)),
 removed_by uuid references studio_identity_private.subjects(id) on delete restrict,removed_at timestamptz,
 event_version integer not null default 1 check(event_version=1),
 removal_bytes integer not null default 1024 check(removal_bytes=1024),
 foreign key(org_id,project_id,issue_id) references studio_project_private.issues(org_id,project_id,id) on delete restrict,
 foreign key(custodian,repository_id) references studio_git_private.repositories(owner_id,repository_id) on delete restrict,
 foreign key(custodian,repository_id,pull_id) references studio_git_private.pull_requests(owner_id,repository_id,pull_id) on delete restrict,
 check((kind='commit' and commit_oid is not null and pull_id is null) or
       (kind='pull' and commit_oid is null and pull_id is not null)),
 check((revision=1 and removed_by is null and removed_at is null) or
       (revision=2 and removed_by is not null and removed_at is not null))
);
create unique index change_links_active_commit on studio_change_links_private.links
 (org_id,project_id,issue_id,repository_id,commit_oid) where revision=1 and kind='commit';
create unique index change_links_active_pull on studio_change_links_private.links
 (org_id,project_id,issue_id,repository_id,pull_id) where revision=1 and kind='pull';
create table studio_change_links_private.events(
 actor_id uuid not null references studio_identity_private.subjects(id) on delete restrict,
 operation_id uuid not null,link_id uuid not null references studio_change_links_private.links(id) on delete restrict,
 action text not null check(action in ('attachCommit','attachPull','remove')),
 revision integer not null check(revision in (1,2)),
 fingerprint text not null check(fingerprint~'^[0-9a-f]{64}$'),
 created_at timestamptz not null,
 payload jsonb not null check(jsonb_typeof(payload)='object' and octet_length(payload::text)<=1024
  and payload?&array['version','actorId','operationId','linkId','action','revision','createdAt','fingerprint','proof']
  and (payload-array['version','actorId','operationId','linkId','action','revision','createdAt','fingerprint','proof'])='{}'::jsonb
  and payload->'version'='1'::jsonb and jsonb_typeof(payload->'proof')='object'),
 charge integer generated always as (octet_length(payload::text)) stored,
 primary key(actor_id,operation_id),unique(link_id,revision),
 check((action='remove')=(revision=2)),
 check(payload->>'actorId'=actor_id::text and payload->>'operationId'=operation_id::text and
  payload->>'linkId'=link_id::text and payload->>'action'=action and
  payload->>'revision'=revision::text and payload->>'fingerprint'=fingerprint)
);
create table studio_change_links_private.budget(
 singleton boolean primary key default true check(singleton),
 lifetime integer not null default 0 check(lifetime between 0 and 1024),
 active integer not null default 0 check(active between 0 and 1024),
 events integer not null default 0 check(events between 0 and 2048),
 event_bytes integer not null default 0 check(event_bytes between 0 and 2097152),
 reserved_bytes integer not null default 0 check(reserved_bytes between 0 and 1048576),
 check(events+active=2*lifetime),
 check(reserved_bytes=active*1024),
 check(event_bytes+reserved_bytes<=2097152)
);
insert into studio_change_links_private.budget(singleton) values(true);
do $$ declare v_name text;begin
 foreach v_name in array array['links','events','budget'] loop
  execute format('alter table studio_change_links_private.%I owner to studio_git_collab_owner',v_name);
  execute format('alter table studio_change_links_private.%I enable row level security',v_name);
  execute format('alter table studio_change_links_private.%I force row level security',v_name);
  execute format('revoke all on studio_change_links_private.%I from public,studio_git_runtime,studio_git_runtime_backend,studio_collab_runtime,studio_collab_runtime_backend',v_name);
  execute format('create policy internal_change_links on studio_change_links_private.%I for all to studio_git_collab_owner using(true) with check(true)',v_name);
 end loop;
end $$;

create function studio_change_links_private.validate(p jsonb) returns void
language plpgsql security invoker set search_path='' set row_security=on as $$
declare v_needed text[];v_optional text[]:='{}';v_scope text[]:=array['orgId','projectId','issueId','projectRevision','issueRevision'];
 v_key text;v_max integer;
begin
 if jsonb_typeof(p) is distinct from 'object' or octet_length(p::text)>4096 then
  raise exception 'Invalid arguments' using errcode='22023';end if;
 v_needed:=case p->>'action'
  when 'capability' then array[]::text[]
  when 'issueLinks' then v_scope
  when 'repositories' then v_scope
  when 'targetLinks' then array['repositoryId','repositoryRevision','kind',case when p->>'kind'='commit' then 'oid' else 'pullId' end]
  when 'candidates' then v_scope||array['repositoryId','repositoryRevision','kind']||
   case when p->>'kind'='commit' then array['ref','tipOid','offset'] else array[]::text[] end
  when 'attachCommit' then v_scope||array['repositoryId','repositoryRevision','ref','oid','operationId']
  when 'attachPull' then v_scope||array['repositoryId','repositoryRevision','pullId','reviewEpoch','sourceOid','targetOid','operationId']
  when 'remove' then array['linkId','revision','operationId']
  when 'outcome' then array['operationId']
  when 'resolve' then array['linkId']
  else null end;
 v_optional:=case when p->>'action' in ('issueLinks','targetLinks') then array['cursor']
  when p->>'action'='repositories' then array['after'] else array[]::text[] end;
 if v_needed is null then raise exception 'Invalid arguments' using errcode='22023';end if;
 v_needed:=array['action']||v_needed;
 if v_needed is null or not(p?&v_needed) or exists(select from jsonb_object_keys(p) k where not(k=any(v_needed||v_optional)))
 or (p->>'action' in ('targetLinks','candidates') and coalesce(p->>'kind','') not in ('commit','pull'))
 then raise exception 'Invalid arguments' using errcode='22023';end if;
 foreach v_key in array array['orgId','projectId','issueId','repositoryId','pullId','linkId','operationId','cursor','after'] loop
  if p?v_key and not(v_key=any(v_optional) and p->v_key='null'::jsonb) and
   (jsonb_typeof(p->v_key) is distinct from 'string' or (p->>v_key)!~'^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$')
  then raise exception 'Invalid arguments' using errcode='22023';end if;
 end loop;
 foreach v_key in array array['projectRevision','issueRevision','repositoryRevision','reviewEpoch','revision','offset'] loop
  if p?v_key then
   v_max:=case v_key when 'projectRevision' then 4096 when 'issueRevision' then 4096 when 'revision' then 2 when 'offset' then 2048 else 128 end;
   if jsonb_typeof(p->v_key) is distinct from 'number' or (p->>v_key)!~'^[0-9]{1,4}$' then
    raise exception 'Invalid arguments' using errcode='22023';end if;
   if (p->>v_key)::integer not between (case when v_key='offset' then 0 else 1 end) and v_max then
    raise exception 'Invalid arguments' using errcode='22023';end if;
  end if;
 end loop;
 foreach v_key in array array['oid','tipOid','sourceOid','targetOid'] loop
  if p?v_key and (jsonb_typeof(p->v_key) is distinct from 'string' or (p->>v_key)!~'^[0-9a-f]{40}$')
  then raise exception 'Invalid arguments' using errcode='22023';end if;
 end loop;
 if p?'ref' and (jsonb_typeof(p->'ref') is distinct from 'string' or
  not studio_git_private.valid_refs(jsonb_build_object('refs/heads/main',repeat('a',40),p->>'ref',repeat('a',40))))
 then raise exception 'Invalid arguments' using errcode='22023';end if;
end $$;
create function studio_change_links_private.fingerprint(p jsonb) returns text
language sql immutable security invoker set search_path='' set row_security=on as $$
 select encode(sha256(convert_to(p::text,'UTF8')),'hex')
$$;
create function studio_change_links_private.enter(p_org uuid,p_write boolean) returns void
language plpgsql security invoker set search_path='' set row_security=on as $$
declare v_context jsonb;v_actor uuid:=studio_git_collab_private.actor();
begin
 perform pg_advisory_xact_lock_shared(87125904,1);
 v_context:=studio_git_collab_private.org_context(p_org,v_actor);
 if v_context is null then raise exception 'Access denied' using errcode='42501';end if;
 if p_write then
  perform b.singleton from studio_change_links_private.budget b where b.singleton for update;
 else
  perform b.singleton from studio_change_links_private.budget b where b.singleton for share;
 end if;
 if not found then raise exception 'Access denied' using errcode='42501';end if;
end $$;
create function studio_change_links_private.project_context(p_org uuid,p_project uuid,p_issue uuid) returns jsonb
language plpgsql security definer set search_path='' set row_security=on as $$
declare v_actor uuid:=studio_collab_private.actor();v_access jsonb;v_role text;
 v_project studio_project_private.projects%rowtype;v_issue studio_project_private.issues%rowtype;
begin
 if v_actor::text is distinct from current_setting('studio_git.owner_id',true)
 or current_setting('studio_collab.session_id',true) is distinct from current_setting('studio_git.session_id',true)
 then raise exception 'Access denied' using errcode='42501';end if;
 v_access:=studio_collab_private.command('get',jsonb_build_object('orgId',p_org));
 v_role:=v_access->'organization'->>'role';
 select n.* into v_project from studio_project_private.projects n where n.org_id=p_org and n.id=p_project for share;
 if not found then raise exception 'Access denied' using errcode='42501';end if;
 select n.* into v_issue from studio_project_private.issues n where n.org_id=p_org and n.project_id=p_project and n.id=p_issue for share;
 if not found then raise exception 'Access denied' using errcode='42501';end if;
 return jsonb_build_object('scope',jsonb_build_object('orgId',p_org,'projectId',p_project,'issueId',p_issue,
  'projectRevision',v_project.revision,'issueRevision',v_issue.revision),
  'issue',jsonb_build_object('orgId',p_org,'projectId',p_project,'issueId',p_issue,'projectRevision',v_project.revision,
   'issueRevision',v_issue.revision,'projectName',v_project.name,'number',v_issue.number,'title',v_issue.title,
   'status',v_issue.status,'projectArchived',v_project.archived),
  'writer',v_role in ('owner','administrator','maintainer','developer'));
end $$;
alter function studio_change_links_private.project_context(uuid,uuid,uuid) owner to studio_collab_owner;
revoke all on function studio_change_links_private.project_context(uuid,uuid,uuid) from public;
grant execute on function studio_change_links_private.project_context(uuid,uuid,uuid) to studio_git_collab_owner;

create function studio_change_links_private.repository_context(p_repository uuid,p_org uuid) returns jsonb
language plpgsql security invoker set search_path='' set row_security=on as $$
declare v_access jsonb;v_repo studio_git_private.repositories%rowtype;v_actor uuid:=studio_git_collab_private.actor();
begin
 v_access:=studio_git_collab_private.authority(p_repository,v_actor);
 if v_access is null or v_access->>'orgId' is distinct from p_org::text or not((v_access->'permissions')?'read')
 then return null;end if;
 select n.* into v_repo from studio_git_private.repositories n where n.repository_id=p_repository for share;
 if not found then return null;end if;
 return jsonb_build_object('repositoryId',p_repository,'custodian',v_repo.owner_id,'name',v_repo.name,
  'archived',v_repo.archived,'revision',v_repo.revision,'refs',v_repo.refs,'digest',v_repo.digest,'authority',v_access->>'authority');
end $$;
create function studio_change_links_private.expect_scope(p jsonb,p_project jsonb) returns void
language plpgsql security invoker set search_path='' set row_security=on as $$
begin
 if p->'projectRevision' is distinct from p_project->'scope'->'projectRevision'
 or p->'issueRevision' is distinct from p_project->'scope'->'issueRevision'
 then raise exception 'Revision changed' using errcode='40001';end if;
end $$;
create function studio_change_links_private.pull_candidate(p_repository uuid,p_pull uuid) returns jsonb
language plpgsql security invoker set search_path='' set row_security=on as $$
declare v_pull jsonb;
begin
 perform n.pull_id from studio_git_private.pull_requests n where n.repository_id=p_repository and n.pull_id=p_pull for share;
 if not found then raise exception 'Access denied' using errcode='42501';end if;
 v_pull:=studio_git_collab_private.pull_view(p_repository,p_pull);
 return jsonb_build_object('pullId',v_pull->'pullId','number',v_pull->'number','title',v_pull->'title',
  'status',v_pull->'status','sourceRef',v_pull->'sourceRef','reviewEpoch',v_pull->'reviewEpoch',
  'sourceOid',v_pull->'sourceOid','targetOid',v_pull->'targetOid','mergedOid',v_pull->'mergedOid','stale',v_pull->'stale');
end $$;
create function studio_change_links_private.lock_links(p_ids uuid[]) returns void
language plpgsql security invoker set search_path='' set row_security=on as $$
declare v_item record;
begin
 -- Take every project/issue lock before every repository lock. All callers
 -- already hold the common gate, organization lock and new budget lock.
 for v_item in select distinct n.org_id,n.project_id,n.issue_id from studio_change_links_private.links n
  where n.id=any(p_ids) order by n.org_id,n.project_id,n.issue_id loop
  perform studio_change_links_private.project_context(v_item.org_id,v_item.project_id,v_item.issue_id);
 end loop;
 for v_item in select distinct n.repository_id,n.org_id from studio_change_links_private.links n
  where n.id=any(p_ids) order by n.repository_id,n.org_id loop
  perform studio_change_links_private.repository_context(v_item.repository_id,v_item.org_id);
 end loop;
end $$;
create function studio_change_links_private.link_view(p_link uuid) returns jsonb
language plpgsql security invoker set search_path='' set row_security=on as $$
declare v_link studio_change_links_private.links%rowtype;v_project jsonb;v_repo jsonb;v_pull jsonb;
begin
 select n.* into v_link from studio_change_links_private.links n where n.id=p_link;
 if not found then return null;end if;
 v_project:=studio_change_links_private.project_context(v_link.org_id,v_link.project_id,v_link.issue_id);
 v_repo:=studio_change_links_private.repository_context(v_link.repository_id,v_link.org_id);
 if v_repo is null then return null;end if;
 if v_link.kind='pull' then v_pull:=studio_change_links_private.pull_candidate(v_link.repository_id,v_link.pull_id);end if;
 return jsonb_build_object('linkId',v_link.id,'revision',v_link.revision,
  'state',case when v_link.revision=1 then 'active' else 'removed' end,
  'createdAt',v_link.created_at,'removedAt',v_link.removed_at,'issue',v_project->'issue',
  'target',jsonb_build_object('repositoryId',v_link.repository_id,'repositoryRevision',v_repo->'revision',
   'repositoryName',v_repo->'name','repositoryArchived',v_repo->'archived','kind',v_link.kind,
   'oid',v_link.commit_oid,'pullId',v_link.pull_id,'number',v_pull->'number','title',v_pull->'title','status',v_pull->'status'),
  'canRemove',v_link.revision=1 and (v_project->>'writer')::boolean and not(v_project->'issue'->>'projectArchived')::boolean);
end $$;
create function studio_change_links_private.receipt(p_actor uuid,p_operation uuid) returns jsonb
language sql security invoker set search_path='' set row_security=on as $$
 select jsonb_build_object('operationId',e.operation_id,'action',e.action,'linkId',e.link_id,'revision',e.revision,'createdAt',e.created_at)
 from studio_change_links_private.events e where e.actor_id=p_actor and e.operation_id=p_operation
$$;
create function studio_change_links_private.replay(p jsonb) returns jsonb
language plpgsql security invoker set search_path='' set row_security=on as $$
declare v_actor uuid:=studio_git_collab_private.actor();v_event studio_change_links_private.events%rowtype;
 v_link studio_change_links_private.links%rowtype;v_view jsonb;
begin
 select e.* into v_event from studio_change_links_private.events e where e.actor_id=v_actor and e.operation_id=(p->>'operationId')::uuid;
 if not found then return null;end if;
 select n.* into v_link from studio_change_links_private.links n where n.id=v_event.link_id;
 perform studio_change_links_private.enter(v_link.org_id,false);
 perform studio_change_links_private.lock_links(array[v_link.id]);
 v_view:=studio_change_links_private.link_view(v_link.id);
 if v_view is null then raise exception 'Access denied' using errcode='42501';end if;
 if p->>'action'<>'outcome' and v_event.fingerprint<>studio_change_links_private.fingerprint(p)
 then raise exception 'Operation conflict' using errcode='40001';end if;
 return jsonb_build_object('subjectId',v_actor,'receipt',studio_change_links_private.receipt(v_actor,v_event.operation_id),'link',v_view);
end $$;

create function studio_change_links_private.record_event(p jsonb,p_link uuid,p_revision integer,p_proof jsonb,p_at timestamptz) returns void
language plpgsql security invoker set search_path='' set row_security=on as $$
declare v_actor uuid:=studio_git_collab_private.actor();v_fingerprint text:=studio_change_links_private.fingerprint(p);
 v_payload jsonb;v_charge integer;
begin
 v_payload:=jsonb_build_object('version',1,'actorId',v_actor,'operationId',p->>'operationId','linkId',p_link,
  'action',p->>'action','revision',p_revision,'createdAt',p_at,'fingerprint',v_fingerprint,'proof',p_proof);
 v_charge:=octet_length(v_payload::text);
 if v_charge>1024 then raise exception 'Capacity reached' using errcode='54000';end if;
 if p_revision=1 then
  update studio_change_links_private.budget b set lifetime=b.lifetime+1,active=b.active+1,events=b.events+1,
   event_bytes=b.event_bytes+v_charge,reserved_bytes=b.reserved_bytes+1024
   where b.singleton and b.lifetime<1024 and b.events+b.active+2<=2048 and b.event_bytes+b.reserved_bytes+v_charge+1024<=2097152;
 else
  update studio_change_links_private.budget b set active=b.active-1,events=b.events+1,
   event_bytes=b.event_bytes+v_charge,reserved_bytes=b.reserved_bytes-1024
   where b.singleton and b.active>0 and b.reserved_bytes>=1024 and b.events<2048
    and b.event_bytes+b.reserved_bytes+v_charge-1024<=2097152;
 end if;
 if not found then raise exception 'Capacity reached' using errcode='54000';end if;
 insert into studio_change_links_private.events(actor_id,operation_id,link_id,action,revision,fingerprint,created_at,payload)
  values(v_actor,(p->>'operationId')::uuid,p_link,p->>'action',p_revision,v_fingerprint,p_at,v_payload);
end $$;
create function studio_change_links_private.attach(p jsonb,p_project jsonb,p_repo jsonb,p_proof jsonb) returns jsonb
language plpgsql security invoker set search_path='' set row_security=on as $$
declare v_actor uuid:=studio_git_collab_private.actor();v_id uuid:=gen_random_uuid();v_at timestamptz:=clock_timestamp();
 v_org uuid:=(p->>'orgId')::uuid;v_project uuid:=(p->>'projectId')::uuid;v_issue uuid:=(p->>'issueId')::uuid;
 v_repository uuid:=(p->>'repositoryId')::uuid;v_kind text:=case when p->>'action'='attachCommit' then 'commit' else 'pull' end;
begin
 if not(p_project->>'writer')::boolean or (p_project->'issue'->>'projectArchived')::boolean or (p_repo->>'archived')::boolean
 then raise exception 'Access denied' using errcode='42501';end if;
 if exists(select from studio_change_links_private.links n where n.org_id=v_org and n.project_id=v_project and n.issue_id=v_issue
  and n.repository_id=v_repository and n.kind=v_kind and n.revision=1 and
  (case when v_kind='commit' then n.commit_oid=p->>'oid' else n.pull_id=(p->>'pullId')::uuid end))
 then raise exception 'Link conflict' using errcode='40001';end if;
 if (select count(*) from studio_change_links_private.links n where n.org_id=v_org and n.project_id=v_project and n.issue_id=v_issue and n.revision=1)>=16
 or (select count(*) from studio_change_links_private.links n where n.org_id=v_org and n.project_id=v_project and n.issue_id=v_issue)>=32
 or (select count(*) from studio_change_links_private.links n where n.repository_id=v_repository)>=256
 then raise exception 'Capacity reached' using errcode='54000';end if;
 while v_id=(p->>'operationId')::uuid loop v_id:=gen_random_uuid();end loop;
 insert into studio_change_links_private.links(id,org_id,project_id,issue_id,custodian,repository_id,kind,commit_oid,pull_id,created_by,created_at)
  values(v_id,v_org,v_project,v_issue,(p_repo->>'custodian')::uuid,v_repository,v_kind,
   case when v_kind='commit' then p->>'oid' else null end,
   case when v_kind='pull' then (p->>'pullId')::uuid else null end,v_actor,v_at);
 perform studio_change_links_private.record_event(p,v_id,1,p_proof,v_at);
 return jsonb_build_object('subjectId',v_actor,'receipt',studio_change_links_private.receipt(v_actor,(p->>'operationId')::uuid),
  'link',studio_change_links_private.link_view(v_id));
end $$;
create function studio_change_links_private.visible_page(p_ids uuid[],p_cursor uuid) returns jsonb
language plpgsql security invoker set search_path='' set row_security=on as $$
declare v_id uuid;v_view jsonb;v_rows jsonb:='[]';v_cursor_valid boolean:=p_cursor is null;v_next uuid;
begin
 perform studio_change_links_private.lock_links(p_ids);
 for v_id in select n.id from studio_change_links_private.links n where n.id=any(p_ids) and n.revision=1 order by n.id loop
  v_view:=studio_change_links_private.link_view(v_id);
  if v_view is null then continue;end if;
  if v_id=p_cursor then v_cursor_valid:=true;end if;
  if (p_cursor is null or v_id>p_cursor) and jsonb_array_length(v_rows)<17 then v_rows:=v_rows||jsonb_build_array(v_view);end if;
 end loop;
 if not v_cursor_valid then raise exception 'Page changed' using errcode='40001';end if;
 if jsonb_array_length(v_rows)>16 then
  v_next:=(v_rows->15->>'linkId')::uuid;v_rows:=v_rows-16;
 end if;
 return jsonb_build_object('links',v_rows,'nextCursor',v_next);
end $$;
create function studio_change_links_private.command(p jsonb) returns jsonb
language plpgsql security definer set search_path='' set row_security=on as $$
declare v_actor uuid:=studio_git_collab_private.actor();v_action text:=p->>'action';v_org uuid;v_repository uuid;
 v_project jsonb;v_repo jsonb;v_result jsonb;v_replayed jsonb;v_rows jsonb:='[]';v_pull jsonb;v_item record;
 v_ids uuid[];v_cursor uuid;v_anchor boolean;v_next uuid;v_link studio_change_links_private.links%rowtype;
 v_at timestamptz;v_proof jsonb;
begin
 perform studio_change_links_private.validate(p);
 if v_action='capability' then
  perform pg_advisory_xact_lock_shared(87125904,1);
  perform b.singleton from studio_change_links_private.budget b where b.singleton for share;
  if not found then raise exception 'Access denied' using errcode='42501';end if;
  return jsonb_build_object('subjectId',v_actor,'enabled',true,'limits',jsonb_build_object(
   'activePerIssue',16,'lifetimePerIssue',32,'lifetimePerRepository',256,'lifetimeGlobal',1024,'page',16,'requestBytes',4096,'responseBytes',65536));
 end if;
 if v_action in ('attachPull','remove','outcome') then
  v_replayed:=studio_change_links_private.replay(p);
  if v_replayed is not null then return v_replayed;end if;
  if v_action='outcome' then return jsonb_build_object('subjectId',v_actor,'receipt',null,'link',null);end if;
 end if;
 if v_action='remove' then
  select n.* into v_link from studio_change_links_private.links n where n.id=(p->>'linkId')::uuid;
  if not found then raise exception 'Access denied' using errcode='42501';end if;
  perform studio_change_links_private.enter(v_link.org_id,true);
  -- A concurrent identical request may have committed while this one waited.
  if exists(select from studio_change_links_private.events e where e.actor_id=v_actor and e.operation_id=(p->>'operationId')::uuid) then
   if exists(select from studio_change_links_private.events e where e.actor_id=v_actor and e.operation_id=(p->>'operationId')::uuid
    and e.fingerprint<>studio_change_links_private.fingerprint(p)) then raise exception 'Operation conflict' using errcode='40001';end if;
   return studio_change_links_private.replay(p);
  end if;
  perform studio_change_links_private.lock_links(array[v_link.id]);
  v_result:=studio_change_links_private.link_view(v_link.id);
  if v_result is null then raise exception 'Access denied' using errcode='42501';end if;
  select n.* into v_link from studio_change_links_private.links n where n.id=v_link.id for update;
  if v_link.revision<>(p->>'revision')::integer or v_link.revision<>1 then raise exception 'Link conflict' using errcode='40001';end if;
  if not(v_result->>'canRemove')::boolean then raise exception 'Access denied' using errcode='42501';end if;
  v_at:=clock_timestamp();
  update studio_change_links_private.links n set revision=2,removed_by=v_actor,removed_at=v_at where n.id=v_link.id;
  v_proof:=jsonb_build_object('projectRevision',v_result->'issue'->'projectRevision','issueRevision',v_result->'issue'->'issueRevision',
   'repositoryRevision',v_result->'target'->'repositoryRevision');
  perform studio_change_links_private.record_event(p,v_link.id,2,v_proof,v_at);
  return jsonb_build_object('subjectId',v_actor,'receipt',studio_change_links_private.receipt(v_actor,(p->>'operationId')::uuid),
   'link',studio_change_links_private.link_view(v_link.id));
 end if;
 if v_action='targetLinks' then
  v_repository:=(p->>'repositoryId')::uuid;
  select n.org_id into v_org from studio_git_collab_private.resources n where n.repository_id=v_repository;
  if v_org is null then raise exception 'Access denied' using errcode='42501';end if;
  perform studio_change_links_private.enter(v_org,false);
  select coalesce(array_agg(n.id order by n.id),'{}'::uuid[]) into v_ids from studio_change_links_private.links n
   where n.org_id=v_org and n.repository_id=v_repository and n.revision=1 and n.kind=p->>'kind' and
   (case when p->>'kind'='commit' then n.commit_oid=p->>'oid' else n.pull_id=(p->>'pullId')::uuid end);
  perform studio_change_links_private.lock_links(v_ids);
  v_repo:=studio_change_links_private.repository_context(v_repository,v_org);
  if v_repo is null then raise exception 'Access denied' using errcode='42501';end if;
  if v_repo->'revision' is distinct from p->'repositoryRevision' then raise exception 'Revision changed' using errcode='40001';end if;
  v_result:=studio_change_links_private.visible_page(v_ids,(p->>'cursor')::uuid);
  return jsonb_build_object('subjectId',v_actor,'scope',
   jsonb_build_object('repositoryId',v_repository,'repositoryRevision',v_repo->'revision','kind',p->>'kind')||
   case when p->>'kind'='commit' then jsonb_build_object('oid',p->>'oid') else jsonb_build_object('pullId',p->>'pullId') end)||v_result;
 end if;
 if v_action not in ('issueLinks','repositories','attachPull','candidates') or (v_action='candidates' and p->>'kind'<>'pull')
 then raise exception 'Invalid arguments' using errcode='22023';end if;
 v_org:=(p->>'orgId')::uuid;
 perform studio_change_links_private.enter(v_org,v_action='attachPull');
 if v_action='attachPull' and exists(select from studio_change_links_private.events e
  where e.actor_id=v_actor and e.operation_id=(p->>'operationId')::uuid) then
  if exists(select from studio_change_links_private.events e where e.actor_id=v_actor and e.operation_id=(p->>'operationId')::uuid
   and e.fingerprint<>studio_change_links_private.fingerprint(p)) then raise exception 'Operation conflict' using errcode='40001';end if;
  return studio_change_links_private.replay(p);
 end if;
 v_project:=studio_change_links_private.project_context(v_org,(p->>'projectId')::uuid,(p->>'issueId')::uuid);
 perform studio_change_links_private.expect_scope(p,v_project);
 if v_action='issueLinks' then
  select coalesce(array_agg(n.id order by n.id),'{}'::uuid[]) into v_ids from studio_change_links_private.links n
   where n.org_id=v_org and n.project_id=(p->>'projectId')::uuid and n.issue_id=(p->>'issueId')::uuid and n.revision=1;
  v_result:=studio_change_links_private.visible_page(v_ids,(p->>'cursor')::uuid);
  return jsonb_build_object('subjectId',v_actor,'scope',v_project->'scope','canAttach',
   (v_project->>'writer')::boolean and not(v_project->'issue'->>'projectArchived')::boolean)||v_result;
 end if;
 if v_action='repositories' then
  v_cursor:=(p->>'after')::uuid;v_anchor:=v_cursor is null;
  for v_item in select n.repository_id from studio_git_collab_private.resources n where n.org_id=v_org order by n.repository_id loop
   v_repo:=studio_change_links_private.repository_context(v_item.repository_id,v_org);
   if v_repo is null then continue;end if;
   if v_item.repository_id=v_cursor then v_anchor:=true;end if;
   if (v_cursor is null or v_item.repository_id>v_cursor) and jsonb_array_length(v_rows)<17 then
    v_rows:=v_rows||jsonb_build_array(jsonb_build_object('repositoryId',v_item.repository_id,'name',v_repo->'name',
     'archived',v_repo->'archived','revision',v_repo->'revision','refs',v_repo->'refs'));
   end if;
  end loop;
  if not v_anchor then raise exception 'Page changed' using errcode='40001';end if;
  if jsonb_array_length(v_rows)>16 then v_next:=(v_rows->15->>'repositoryId')::uuid;v_rows:=v_rows-16;end if;
  return jsonb_build_object('subjectId',v_actor,'scope',v_project->'scope','canAttach',
   (v_project->>'writer')::boolean and not(v_project->'issue'->>'projectArchived')::boolean,
   'repositories',v_rows,'nextAfter',v_next);
 end if;
 v_repository:=(p->>'repositoryId')::uuid;
 v_repo:=studio_change_links_private.repository_context(v_repository,v_org);
 if v_repo is null then raise exception 'Access denied' using errcode='42501';end if;
 if v_repo->'revision' is distinct from p->'repositoryRevision' then raise exception 'Revision changed' using errcode='40001';end if;
 if v_action='candidates' then
  perform n.pull_id from studio_git_private.pull_requests n where n.repository_id=v_repository order by n.pull_id for share;
  for v_item in select n.pull_id from studio_git_private.pull_requests n where n.repository_id=v_repository order by n.number desc loop
   v_rows:=v_rows||jsonb_build_array(studio_change_links_private.pull_candidate(v_repository,v_item.pull_id));
  end loop;
  if jsonb_array_length(v_rows)>64 then raise exception 'Capacity reached' using errcode='54000';end if;
  return jsonb_build_object('subjectId',v_actor,'scope',v_project->'scope','canAttach',
   (v_project->>'writer')::boolean and not(v_project->'issue'->>'projectArchived')::boolean and not(v_repo->>'archived')::boolean,
   'repository',jsonb_build_object('repositoryId',v_repository,'revision',v_repo->'revision'),'pulls',v_rows);
 end if;
 v_pull:=studio_change_links_private.pull_candidate(v_repository,(p->>'pullId')::uuid);
 if v_pull->'reviewEpoch' is distinct from p->'reviewEpoch' or v_pull->>'sourceOid' is distinct from p->>'sourceOid'
 or v_pull->>'targetOid' is distinct from p->>'targetOid' then raise exception 'Review changed' using errcode='40001';end if;
 v_proof:=jsonb_build_object('projectRevision',p->'projectRevision','issueRevision',p->'issueRevision',
  'repositoryRevision',v_repo->'revision','authority',v_repo->>'authority','digest',v_repo->>'digest',
  'pullId',p->>'pullId','reviewEpoch',p->'reviewEpoch','sourceOid',p->>'sourceOid','targetOid',p->>'targetOid');
 return studio_change_links_private.attach(p,v_project,v_repo,v_proof);
end $$;

create function studio_change_links_private.prepare(p jsonb) returns table(context jsonb,bundle bytea)
language plpgsql security definer set search_path='' set row_security=on as $$
declare v_actor uuid:=studio_git_collab_private.actor();v_action text:=p->>'action';v_org uuid;v_repository uuid;
 v_project jsonb;v_repo jsonb;v_link studio_change_links_private.links%rowtype;v_view jsonb;v_result jsonb;v_pull jsonb;
 v_context jsonb;v_bundle bytea;v_tip text;
begin
 perform studio_change_links_private.validate(p);
 if v_action='attachCommit' then
  v_result:=studio_change_links_private.replay(p);
  if v_result is not null then return query select jsonb_build_object('result',v_result),null::bytea;return;end if;
 end if;
 if v_action='resolve' then
  select n.* into v_link from studio_change_links_private.links n where n.id=(p->>'linkId')::uuid;
  if not found then raise exception 'Access denied' using errcode='42501';end if;
  v_org:=v_link.org_id;v_repository:=v_link.repository_id;
  perform studio_change_links_private.enter(v_org,false);
  perform studio_change_links_private.lock_links(array[v_link.id]);
  v_view:=studio_change_links_private.link_view(v_link.id);
  if v_view is null then raise exception 'Access denied' using errcode='42501';end if;
  if v_view->>'state'='removed' or v_link.kind='pull' then
   if v_view->>'state'='active' then v_pull:=studio_change_links_private.pull_candidate(v_repository,v_link.pull_id);end if;
   v_result:=jsonb_build_object('subjectId',v_actor,'link',v_view,'canOpenIssue',v_view->>'state'='active',
    'canOpenTarget',v_view->>'state'='active','commit',null,'pull',v_pull);
   return query select jsonb_build_object('result',v_result),null::bytea;return;
  end if;
  v_project:=studio_change_links_private.project_context(v_org,v_link.project_id,v_link.issue_id);
 else
  if v_action<>'attachCommit' and not(v_action='candidates' and p->>'kind'='commit')
  then raise exception 'Invalid arguments' using errcode='22023';end if;
  v_org:=(p->>'orgId')::uuid;v_repository:=(p->>'repositoryId')::uuid;
  perform studio_change_links_private.enter(v_org,false);
  v_project:=studio_change_links_private.project_context(v_org,(p->>'projectId')::uuid,(p->>'issueId')::uuid);
  perform studio_change_links_private.expect_scope(p,v_project);
 end if;
 v_repo:=studio_change_links_private.repository_context(v_repository,v_org);
 if v_repo is null then raise exception 'Access denied' using errcode='42501';end if;
 if v_action<>'resolve' then
  if v_repo->'revision' is distinct from p->'repositoryRevision' then raise exception 'Revision changed' using errcode='40001';end if;
  v_tip:=v_repo->'refs'->>(p->>'ref');
  if v_tip is null or (v_action='candidates' and v_tip is distinct from p->>'tipOid')
  then raise exception 'Ref changed' using errcode='40001';end if;
  if v_action='attachCommit' and (not(v_project->>'writer')::boolean
   or (v_project->'issue'->>'projectArchived')::boolean or (v_repo->>'archived')::boolean)
  then raise exception 'Access denied' using errcode='42501';end if;
 end if;
 select n.bundle into v_bundle from studio_git_private.repositories n where n.repository_id=v_repository;
 v_context:=jsonb_build_object('subjectId',v_actor,'action',v_action,'fingerprint',studio_change_links_private.fingerprint(p),
  'scope',v_project->'scope','project',v_project,'repository',v_repo,'link',v_view);
 return query select v_context,v_bundle;
end $$;
create function studio_change_links_private.publish(p jsonb,p_prepared jsonb,p_native jsonb) returns jsonb
language plpgsql security definer set search_path='' set row_security=on as $$
declare v_actor uuid:=studio_git_collab_private.actor();v_action text:=p->>'action';v_replayed jsonb;v_current jsonb;
 v_project jsonb;v_repo jsonb;v_org uuid;v_proof jsonb;v_item jsonb;v_next jsonb;v_commit jsonb;
begin
 perform studio_change_links_private.validate(p);
 if v_action='attachCommit' then
  v_replayed:=studio_change_links_private.replay(p);
  if v_replayed is not null then return v_replayed;end if;
 end if;
 if jsonb_typeof(p_prepared) is distinct from 'object' or p_prepared->>'subjectId' is distinct from v_actor::text
 or p_prepared->>'action' is distinct from v_action
 or p_prepared->>'fingerprint' is distinct from studio_change_links_private.fingerprint(p)
 then raise exception 'Invalid proof context' using errcode='42501';end if;
 if v_action='attachCommit' then
  v_org:=(p->>'orgId')::uuid;
  perform studio_change_links_private.enter(v_org,true);
  if exists(select from studio_change_links_private.events e where e.actor_id=v_actor and e.operation_id=(p->>'operationId')::uuid) then
   if exists(select from studio_change_links_private.events e where e.actor_id=v_actor and e.operation_id=(p->>'operationId')::uuid
    and e.fingerprint<>studio_change_links_private.fingerprint(p)) then raise exception 'Operation conflict' using errcode='40001';end if;
   return studio_change_links_private.replay(p);
  end if;
  v_project:=studio_change_links_private.project_context(v_org,(p->>'projectId')::uuid,(p->>'issueId')::uuid);
  v_repo:=studio_change_links_private.repository_context((p->>'repositoryId')::uuid,v_org);
  if v_repo is null then raise exception 'Access denied' using errcode='42501';end if;
  perform studio_change_links_private.expect_scope(p,v_project);
  if v_repo->'revision' is distinct from p->'repositoryRevision' then raise exception 'Revision changed' using errcode='40001';end if;
  v_current:=jsonb_build_object('scope',v_project->'scope','repository',v_repo);
 else
  if v_action<>'resolve' and not(v_action='candidates' and p->>'kind'='commit')
  then raise exception 'Invalid arguments' using errcode='22023';end if;
  select n.context into v_current from studio_change_links_private.prepare(p) n;
  if v_current?'result' then raise exception 'Selection changed' using errcode='40001';end if;
  v_project:=v_current->'project';v_repo:=v_current->'repository';
 end if;
 if v_current->'scope' is distinct from p_prepared->'scope'
 or v_repo is distinct from p_prepared->'repository'
 then raise exception 'Selection changed' using errcode='40001';end if;
 if v_action='attachCommit' then
  if jsonb_typeof(p_native) is distinct from 'object' or not(p_native?&array['oid','ref','tipOid'])
  or (p_native-array['oid','ref','tipOid'])<>'{}'::jsonb
  or p_native->>'oid' is distinct from p->>'oid' or p_native->>'ref' is distinct from p->>'ref'
  or p_native->>'tipOid' is distinct from v_repo->'refs'->>(p->>'ref')
  then raise exception 'Commit proof changed' using errcode='40001';end if;
  v_proof:=jsonb_build_object('projectRevision',p->'projectRevision','issueRevision',p->'issueRevision',
   'repositoryRevision',v_repo->'revision','authority',v_repo->>'authority','digest',v_repo->>'digest',
   'ref',p_native->>'ref','oid',p_native->>'oid','tipOid',p_native->>'tipOid');
  return studio_change_links_private.attach(p,v_project,v_repo,v_proof);
 end if;
 if v_action='candidates' then
  if jsonb_typeof(p_native) is distinct from 'object' or not(p_native?&array['commits','nextOffset'])
   or (p_native-array['commits','nextOffset'])<>'{}'::jsonb or jsonb_typeof(p_native->'commits') is distinct from 'array'
  then raise exception 'Invalid history proof' using errcode='22023';end if;
  if jsonb_array_length(p_native->'commits')>25 then raise exception 'Capacity reached' using errcode='54000';end if;
  for v_item in select value from jsonb_array_elements(p_native->'commits') loop
   if jsonb_typeof(v_item) is distinct from 'object' or not(v_item?&array['oid','subject']) or (v_item-array['oid','subject'])<>'{}'::jsonb
    or jsonb_typeof(v_item->'oid') is distinct from 'string' or (v_item->>'oid')!~'^[0-9a-f]{40}$'
    or jsonb_typeof(v_item->'subject') is distinct from 'string' or octet_length(v_item->>'subject')>256
    or (v_item->>'subject')~'[[:cntrl:]]'
   then raise exception 'Invalid history proof' using errcode='22023';end if;
  end loop;
  v_next:=p_native->'nextOffset';
  if v_next<>'null'::jsonb and (jsonb_typeof(v_next)<>'number' or jsonb_array_length(p_native->'commits')<>25
   or v_next is distinct from to_jsonb((p->>'offset')::integer+25))
  then raise exception 'Invalid history page' using errcode='22023';end if;
  return jsonb_build_object('subjectId',v_actor,'scope',v_project->'scope','canAttach',
   (v_project->>'writer')::boolean and not(v_project->'issue'->>'projectArchived')::boolean and not(v_repo->>'archived')::boolean,
   'repository',jsonb_build_object('repositoryId',v_repo->'repositoryId','revision',v_repo->'revision','ref',p->>'ref','tipOid',p->>'tipOid'),
   'commits',p_native->'commits','nextOffset',v_next);
 end if;
 if v_current->'link'->>'linkId' is distinct from p_prepared->'link'->>'linkId'
 or v_current->'link'->'revision' is distinct from p_prepared->'link'->'revision'
 then raise exception 'Link changed' using errcode='40001';end if;
 if p_native is not null and p_native<>'null'::jsonb then
  if jsonb_typeof(p_native) is distinct from 'object' or not(p_native?&array['oid','ref','tipOid'])
   or (p_native-array['oid','ref','tipOid'])<>'{}'::jsonb
   or p_native->>'oid' is distinct from v_current->'link'->'target'->>'oid'
   or not(coalesce(v_repo->'refs','{}'::jsonb)?coalesce(p_native->>'ref',''))
   or p_native->>'tipOid' is distinct from v_repo->'refs'->>(p_native->>'ref')
  then raise exception 'Commit proof changed' using errcode='40001';end if;
  v_commit:=p_native;
 end if;
 return jsonb_build_object('subjectId',v_actor,'link',v_current->'link','canOpenIssue',true,
  'canOpenTarget',v_commit is not null,'commit',v_commit,'pull',null);
end $$;
do $$ declare v_function regprocedure;begin
 for v_function in select p.oid::regprocedure from pg_proc p where p.pronamespace='studio_change_links_private'::regnamespace
  and p.oid<>'studio_change_links_private.project_context(uuid,uuid,uuid)'::regprocedure loop
  execute format('alter function %s owner to studio_git_collab_owner',v_function);
  execute format('revoke all on function %s from public,studio_git_runtime,studio_git_runtime_backend,studio_collab_runtime,studio_collab_runtime_backend',v_function);
 end loop;
end $$;
grant execute on function studio_change_links_private.command(jsonb),
 studio_change_links_private.prepare(jsonb),studio_change_links_private.publish(jsonb,jsonb,jsonb) to studio_git_runtime;
commit;
