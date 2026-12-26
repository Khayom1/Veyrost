-- Additive shared work tracking; apply only to the dedicated private Studio DB.
-- This migration enables no login, HTTP route, production data transfer or job.
begin;
set local lock_timeout='2s';
set local statement_timeout='15s';
do $$ begin
 if current_database()<>'veyrost_studio' or current_setting('server_version_num')::int<170000
 or to_regnamespace('auth') is not null
 or to_regprocedure('studio_collab_private.command(text,jsonb)') is null
 then raise exception 'Reviewed organization schema required'; end if;
end $$;
create schema studio_project_private;
revoke all on schema studio_project_private from public;
grant usage on schema studio_project_private to studio_collab_owner,studio_collab_runtime;
create table studio_project_private.projects(
 id uuid primary key default gen_random_uuid(),
 org_id uuid not null references studio_collab_private.organizations(id) on delete restrict,
 name text not null check(length(btrim(name)) between 1 and 80 and name !~ '[[:cntrl:]]'),
 description text not null check(length(description)<=500 and description !~ '[[:cntrl:]]'),
 archived boolean not null default false,
 revision integer not null default 1 check(revision between 1 and 4096),
 next_issue integer not null default 1 check(next_issue between 1 and 129),
 created_by uuid not null references studio_identity_private.subjects(id) on delete restrict,
 created_at timestamptz not null default clock_timestamp(),
 unique(org_id,id)
);
create table studio_project_private.labels(
 id uuid primary key default gen_random_uuid(),
 org_id uuid not null,project_id uuid not null,
 name text not null check(length(btrim(name)) between 1 and 28 and name !~ '[[:cntrl:]]'),
 color text not null check(color ~ '^#[0-9a-f]{6}$'),
 unique(project_id,name),unique(org_id,project_id,id),
 foreign key(org_id,project_id) references studio_project_private.projects(org_id,id) on delete restrict
);
create table studio_project_private.milestones(
 id uuid primary key default gen_random_uuid(),
 org_id uuid not null,project_id uuid not null,
 title text not null check(length(btrim(title)) between 1 and 80 and title !~ '[[:cntrl:]]'),
 due_on date,closed boolean not null default false,
 unique(org_id,project_id,id),
 foreign key(org_id,project_id) references studio_project_private.projects(org_id,id) on delete restrict
);
create table studio_project_private.issues(
 id uuid primary key default gen_random_uuid(),
 org_id uuid not null,project_id uuid not null,
 number integer not null check(number between 1 and 128),
 title text not null check(length(btrim(title)) between 1 and 160 and title !~ '[[:cntrl:]]'),
 body text not null check(length(body)<=4000 and regexp_replace(body,E'[\n\r\t]','','g') !~ '[[:cntrl:]]'),
 status text not null check(status in ('backlog','active','review','done')),
 priority text not null check(priority in ('low','normal','high','urgent')),
 author uuid not null references studio_identity_private.subjects(id) on delete restrict,
 assignee uuid,
 milestone_id uuid,
 label_ids uuid[] not null default '{}' check(cardinality(label_ids)<=8),
 revision integer not null default 1 check(revision between 1 and 4096),
 created_at timestamptz not null default clock_timestamp(),
 updated_at timestamptz not null default clock_timestamp(),
 unique(project_id,number),unique(org_id,project_id,id),
 foreign key(org_id,project_id) references studio_project_private.projects(org_id,id) on delete restrict,
 foreign key(org_id,assignee) references studio_collab_private.memberships(org_id,subject_id) on delete restrict,
 foreign key(org_id,project_id,milestone_id) references studio_project_private.milestones(org_id,project_id,id) on delete restrict
);
create table studio_project_private.comments(
 org_id uuid not null,project_id uuid not null,issue_id uuid not null,
 number integer not null check(number between 1 and 64),
 author uuid not null references studio_identity_private.subjects(id) on delete restrict,
 body text not null check(length(btrim(body)) between 1 and 2000 and regexp_replace(body,E'[\n\r\t]','','g') !~ '[[:cntrl:]]'),
 revision integer not null default 1 check(revision between 1 and 4096),
 created_at timestamptz not null default clock_timestamp(),
 updated_at timestamptz not null default clock_timestamp(),
 primary key(issue_id,number),
 foreign key(org_id,project_id,issue_id) references studio_project_private.issues(org_id,project_id,id) on delete restrict
);
create table studio_project_private.events(
 org_id uuid not null,project_id uuid not null,
 revision integer not null check(revision between 1 and 4096),
 actor uuid not null references studio_identity_private.subjects(id) on delete restrict,
 action text not null check(action in ('create','settings','label','milestone','create_issue','edit_issue','comment','edit_comment')),
 issue_id uuid,
 occurred_at timestamptz not null default clock_timestamp(),
 primary key(project_id,revision),
 foreign key(org_id,project_id) references studio_project_private.projects(org_id,id) on delete restrict,
 foreign key(org_id,project_id,issue_id) references studio_project_private.issues(org_id,project_id,id) on delete restrict
);
do $$ declare n text; begin
 foreach n in array array['projects','labels','milestones','issues','comments','events'] loop
  execute format('alter table studio_project_private.%I owner to studio_collab_owner',n);
  execute format('alter table studio_project_private.%I enable row level security',n);
  execute format('alter table studio_project_private.%I force row level security',n);
  execute format('revoke all on studio_project_private.%I from public,studio_collab_runtime,studio_collab_runtime_backend',n);
  execute format('create policy internal_command on studio_project_private.%I for all to studio_collab_owner using(true) with check(true)',n);
 end loop;
end $$;
create function studio_project_private.text_arg(p jsonb,k text,lo integer,hi integer,multiline boolean default false) returns text
language plpgsql immutable security invoker set search_path='' as $$
declare v text:=p->>k;
begin
 if jsonb_typeof(p->k) is distinct from 'string' or length(v) not between lo and hi
 or (lo>0 and length(btrim(v))=0)
 or (not multiline and v ~ '[[:cntrl:]]')
 or (multiline and regexp_replace(v,E'[\n\r\t]','','g') ~ '[[:cntrl:]]')
 then raise exception 'Invalid arguments' using errcode='22023'; end if;
 return v;
end $$;
create function studio_project_private.int_arg(p jsonb,k text,lo integer,hi integer) returns integer
language plpgsql immutable security invoker set search_path='' as $$
declare v text:=p->>k;
begin
 if jsonb_typeof(p->k) is distinct from 'number' or v !~ '^(0|[1-9][0-9]{0,4})$'
 or v::integer not between lo and hi then raise exception 'Invalid arguments' using errcode='22023'; end if;
 return v::integer;
end $$;
create function studio_project_private.stored_bytes() returns bigint
language sql volatile security invoker set search_path='' as $stored_bytes$
 select coalesce((select sum(octet_length(x.title)+octet_length(x.body)) from studio_project_private.issues x),0)
 +coalesce((select sum(octet_length(x.body)) from studio_project_private.comments x),0)
 +coalesce((select sum(octet_length(x.name)+octet_length(x.description)) from studio_project_private.projects x),0)
 +coalesce((select sum(octet_length(x.name)+octet_length(x.color)) from studio_project_private.labels x),0)
 +coalesce((select sum(octet_length(x.title)) from studio_project_private.milestones x),0)
$stored_bytes$;
create function studio_project_private.command(act text,p jsonb) returns jsonb
language plpgsql security definer set search_path='' set row_security=on as $$
declare
 needed text[]; who uuid:=studio_collab_private.actor(); o uuid; project uuid; item uuid;
 permission jsonb; role_name text; manager boolean; writer boolean; commenter boolean;
 r studio_project_private.projects%rowtype; issue studio_project_private.issues%rowtype;
 note studio_project_private.comments%rowtype;
 target uuid; assignee_value uuid; milestone_value uuid; label_values uuid[]; entry jsonb;
 title_value text; body_value text; status_value text; priority_value text; color_value text; due_value date;
 next_revision integer; result jsonb; page_after integer; query_value text; total integer;
 board_filter jsonb; assignment_filter text:=''; priority_filter text:=''; label_filter uuid; milestone_filter uuid;
begin
 needed:=case act
 when 'list' then array['orgId']
 when 'create' then array['orgId','name','description']
 when 'board' then array['orgId','projectId','after','query','status'] || case when p ? 'filters' then array['filters'] else array[]::text[] end
 when 'issue' then array['orgId','projectId','issueId','after']
 when 'settings' then array['orgId','projectId','revision','name','description','archived']
 when 'label' then array['orgId','projectId','revision','labelId','name','color']
 when 'milestone' then array['orgId','projectId','revision','milestoneId','title','dueOn','closed']
 when 'create_issue' then array['orgId','projectId','revision','title','body','status','priority','assignee','milestoneId','labelIds']
 when 'edit_issue' then array['orgId','projectId','revision','issueId','issueRevision','title','body','status','priority','assignee','milestoneId','labelIds']
 when 'comment' then array['orgId','projectId','revision','issueId','body']
 when 'edit_comment' then array['orgId','projectId','revision','issueId','number','commentRevision','body']
 else null end;
 if needed is null or jsonb_typeof(p) is distinct from 'object' or not(p ?& needed)
 or exists(select from jsonb_object_keys(p) k where not(k=any(needed)))
 then raise exception 'Invalid arguments' using errcode='22023'; end if;
 o:=studio_collab_private.arg_uuid(p,'orgId');
 -- This obtains the organization row lock and rechecks active membership in the
 -- same transaction. Revocation waits for admitted reads/writes; subsequent
 -- commands are denied. Never substitute an organization owner for the actor.
 permission:=studio_collab_private.command('get',jsonb_build_object('orgId',o));
 role_name:=permission->'organization'->>'role';
 manager:=role_name in ('owner','administrator','maintainer');
 writer:=manager or role_name='developer';
 commenter:=writer or role_name='reviewer';
 if act='list' then
  return jsonb_build_object('subjectId',who,'orgId',o,'role',role_name,'projects',coalesce((
   select jsonb_agg(jsonb_build_object('id',x.id,'name',x.name,'description',x.description,'archived',x.archived,'revision',x.revision) order by x.created_at,x.id)
   from studio_project_private.projects x where x.org_id=o),'[]'::jsonb));
 end if;
 if act not in ('list','board','issue') then
  if (act in ('create','settings','label','milestone') and not manager)
   or (act in ('create_issue','edit_issue') and not writer)
   or (act in ('comment','edit_comment') and not commenter)
  then raise exception 'Access denied' using errcode='42501'; end if;
  -- Independent project lock: never requests the collaboration mutation lock
  -- or upgrades the organization SHARE lock. It serializes global free-tier
  -- budgets across backend replicas, before any project row lock.
  perform pg_advisory_xact_lock(87125905,1);
 end if;
 if act='create' then
  if not manager then raise exception 'Access denied' using errcode='42501'; end if;
  if (select count(*) from studio_project_private.projects where org_id=o)>=16
   or (select count(*) from studio_project_private.projects)>=128
   or (select count(*) from studio_project_private.events)>=32768
  then raise exception 'Capacity reached' using errcode='54000'; end if;
  insert into studio_project_private.projects(org_id,name,description,created_by)
   values(o,studio_project_private.text_arg(p,'name',1,80),studio_project_private.text_arg(p,'description',0,500),who)
   returning id into project;
  if studio_project_private.stored_bytes()>8388608 then raise exception 'Capacity reached' using errcode='54000'; end if;
  insert into studio_project_private.events(org_id,project_id,revision,actor,action) values(o,project,1,who,act);
  return jsonb_build_object('projectId',project,'revision',1);
 end if;
 project:=studio_collab_private.arg_uuid(p,'projectId');
 if act in ('board','issue') then
  select * into r from studio_project_private.projects where org_id=o and id=project for share;
 else
  select * into r from studio_project_private.projects where org_id=o and id=project for update;
 end if;
 if not found then raise exception 'Access denied' using errcode='42501'; end if;
 if act='board' then
  page_after:=studio_project_private.int_arg(p,'after',0,128);
  query_value:=studio_project_private.text_arg(p,'query',0,80);
  status_value:=studio_project_private.text_arg(p,'status',0,16);
  if status_value not in ('','backlog','active','review','done') then raise exception 'Invalid arguments' using errcode='22023'; end if;
  if p ? 'filters' then
   board_filter:=p->'filters';
   if jsonb_typeof(board_filter) is distinct from 'object' or not(board_filter ?& array['priority','assignment','labelId','milestoneId']) then
    raise exception 'Invalid arguments' using errcode='22023';
   end if;
   if exists(select from jsonb_object_keys(board_filter) as k where k not in ('priority','assignment','labelId','milestoneId')) then
    raise exception 'Invalid arguments' using errcode='22023';
   end if;
   assignment_filter:=studio_project_private.text_arg(board_filter,'assignment',0,10);
   priority_filter:=studio_project_private.text_arg(board_filter,'priority',0,6);
   if assignment_filter not in ('','mine','unassigned') or priority_filter not in ('','low','normal','high','urgent') then
    raise exception 'Invalid arguments' using errcode='22023';
   end if;
   if board_filter->'labelId' <> 'null'::jsonb then label_filter:=studio_collab_private.arg_uuid(board_filter,'labelId'); end if;
   if board_filter->'milestoneId' <> 'null'::jsonb then milestone_filter:=studio_collab_private.arg_uuid(board_filter,'milestoneId'); end if;
  end if;
  return jsonb_build_object('subjectId',who,'role',role_name,'members',permission->'members',
   'project',jsonb_build_object('id',r.id,'orgId',o,'name',r.name,'description',r.description,'archived',r.archived,'revision',r.revision),
   'labels',coalesce((select jsonb_agg(jsonb_build_object('id',l.id,'name',l.name,'color',l.color) order by l.name,l.id) from studio_project_private.labels l where l.org_id=o and l.project_id=project),'[]'::jsonb),
   'milestones',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'title',m.title,'dueOn',m.due_on,'closed',m.closed) order by m.title,m.id) from studio_project_private.milestones m where m.org_id=o and m.project_id=project),'[]'::jsonb),
   'issues',coalesce((select jsonb_agg(x order by (x->>'number')::int) from (
    select jsonb_build_object('id',i.id,'number',i.number,'title',i.title,'status',i.status,'priority',i.priority,'author',i.author,'assignee',i.assignee,'milestoneId',i.milestone_id,'labelIds',i.label_ids,'revision',i.revision) x
    from studio_project_private.issues i where i.org_id=o and i.project_id=project and i.number>page_after
     and (status_value='' or i.status=status_value) and (query_value='' or strpos(lower(i.title||E'\n'||i.body),lower(query_value))>0)
     and (priority_filter='' or i.priority=priority_filter)
     and (assignment_filter='' or (assignment_filter='mine' and i.assignee=who) or (assignment_filter='unassigned' and i.assignee is null))
     and (label_filter is null or label_filter=any(i.label_ids)) and (milestone_filter is null or i.milestone_id=milestone_filter)
    order by i.number limit 33) q),'[]'::jsonb),
   'events',coalesce((select jsonb_agg(x order by (x->>'revision')::int desc) from (
    select jsonb_build_object('revision',e.revision,'actor',e.actor,'action',e.action,'issueId',e.issue_id,'at',e.occurred_at) x
    from studio_project_private.events e where e.org_id=o and e.project_id=project order by e.revision desc limit 50) q),'[]'::jsonb));
 end if;
 if act='issue' then
  item:=studio_collab_private.arg_uuid(p,'issueId');
  select * into issue from studio_project_private.issues where org_id=o and project_id=project and id=item;
  if not found then raise exception 'Access denied' using errcode='42501'; end if;
  page_after:=studio_project_private.int_arg(p,'after',0,64);
  return jsonb_build_object('projectRevision',r.revision,'issue',jsonb_build_object('id',issue.id,'number',issue.number,'title',issue.title,'body',issue.body,'status',issue.status,'priority',issue.priority,'author',issue.author,'assignee',issue.assignee,'milestoneId',issue.milestone_id,'labelIds',issue.label_ids,'revision',issue.revision),
   'comments',coalesce((select jsonb_agg(x order by (x->>'number')::int) from (
    select jsonb_build_object('number',c.number,'author',c.author,'body',c.body,'revision',c.revision,'createdAt',c.created_at,'updatedAt',c.updated_at) x
    from studio_project_private.comments c where c.org_id=o and c.project_id=project and c.issue_id=item and c.number>page_after order by c.number limit 17) q),'[]'::jsonb));
 end if;
 if r.revision<>studio_project_private.int_arg(p,'revision',1,4096) then raise exception 'Revision changed' using errcode='40001'; end if;
 if r.revision>=4096 or ((r.revision>=4000 or (select count(*) from studio_project_private.events)>=32768)
  and not(act='settings' and not r.archived and p->'archived'='true'::jsonb and p->>'name'=r.name and p->>'description'=r.description))
 then raise exception 'Capacity reached' using errcode='54000'; end if;
 if r.archived and act<>'settings' then raise exception 'Archived project' using errcode='42501'; end if;
 next_revision:=r.revision+1;
 if act='settings' then
  if not manager then raise exception 'Access denied' using errcode='42501'; end if;
  if jsonb_typeof(p->'archived') is distinct from 'boolean' then raise exception 'Invalid arguments' using errcode='22023'; end if;
  update studio_project_private.projects set name=studio_project_private.text_arg(p,'name',1,80),
   description=studio_project_private.text_arg(p,'description',0,500),archived=(p->>'archived')::boolean where id=project;
 elsif act='label' then
  if not manager then raise exception 'Access denied' using errcode='42501'; end if;
  title_value:=studio_project_private.text_arg(p,'name',1,28);
  color_value:=studio_project_private.text_arg(p,'color',7,7);
  if color_value !~ '^#[0-9a-f]{6}$' then raise exception 'Invalid arguments' using errcode='22023'; end if;
  if p->'labelId'='null'::jsonb then
   if (select count(*) from studio_project_private.labels where project_id=project)>=32 then raise exception 'Capacity reached' using errcode='54000'; end if;
   insert into studio_project_private.labels(org_id,project_id,name,color) values(o,project,title_value,color_value) returning id into target;
  else
   target:=studio_collab_private.arg_uuid(p,'labelId');
   update studio_project_private.labels set name=title_value,color=color_value where org_id=o and project_id=project and id=target;
   if not found then raise exception 'Access denied' using errcode='42501'; end if;
  end if;
 elsif act='milestone' then
  if not manager then raise exception 'Access denied' using errcode='42501'; end if;
  title_value:=studio_project_private.text_arg(p,'title',1,80);
  if jsonb_typeof(p->'closed') is distinct from 'boolean' then raise exception 'Invalid arguments' using errcode='22023'; end if;
  if p->'dueOn'<>'null'::jsonb then
   body_value:=studio_project_private.text_arg(p,'dueOn',10,10);
   if body_value !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'Invalid arguments' using errcode='22023'; end if;
   due_value:=body_value::date;
   if due_value not between date '2000-01-01' and date '2100-12-31' then raise exception 'Invalid arguments' using errcode='22023'; end if;
  end if;
  if p->'milestoneId'='null'::jsonb then
   if (select count(*) from studio_project_private.milestones where project_id=project)>=32 then raise exception 'Capacity reached' using errcode='54000'; end if;
   insert into studio_project_private.milestones(org_id,project_id,title,due_on,closed) values(o,project,title_value,due_value,(p->>'closed')::boolean) returning id into target;
  else
   target:=studio_collab_private.arg_uuid(p,'milestoneId');
   update studio_project_private.milestones set title=title_value,due_on=due_value,closed=(p->>'closed')::boolean where org_id=o and project_id=project and id=target;
   if not found then raise exception 'Access denied' using errcode='42501'; end if;
  end if;
 elsif act in ('create_issue','edit_issue') then
  if not writer then raise exception 'Access denied' using errcode='42501'; end if;
  if act='edit_issue' then
   item:=studio_collab_private.arg_uuid(p,'issueId');
   select * into issue from studio_project_private.issues where org_id=o and project_id=project and id=item;
   if not found then raise exception 'Access denied' using errcode='42501'; end if;
  end if;
  title_value:=studio_project_private.text_arg(p,'title',1,160);
  body_value:=studio_project_private.text_arg(p,'body',0,4000,true);
  status_value:=studio_project_private.text_arg(p,'status',1,16);
  priority_value:=studio_project_private.text_arg(p,'priority',1,16);
  if status_value not in ('backlog','active','review','done') or priority_value not in ('low','normal','high','urgent')
  or jsonb_typeof(p->'labelIds') is distinct from 'array' or jsonb_array_length(p->'labelIds')>8 then raise exception 'Invalid arguments' using errcode='22023'; end if;
  label_values:='{}';
  for entry in select value from jsonb_array_elements(p->'labelIds') loop
   target:=studio_collab_private.arg_uuid(jsonb_build_object('id',entry),'id');
   if target=any(label_values) or not exists(select from studio_project_private.labels where org_id=o and project_id=project and id=target)
   then raise exception 'Access denied' using errcode='42501'; end if;
   label_values:=array_append(label_values,target);
  end loop;
  if p->'assignee'<>'null'::jsonb then
   assignee_value:=studio_collab_private.arg_uuid(p,'assignee');
   if not exists(select from studio_collab_private.memberships where org_id=o and subject_id=assignee_value and state='active')
    and not(act='edit_issue' and issue.assignee is not distinct from assignee_value)
   then raise exception 'Access denied' using errcode='42501'; end if;
  end if;
  if p->'milestoneId'<>'null'::jsonb then
   milestone_value:=studio_collab_private.arg_uuid(p,'milestoneId');
   if not exists(select from studio_project_private.milestones where org_id=o and project_id=project and id=milestone_value)
   then raise exception 'Access denied' using errcode='42501'; end if;
  end if;
  if act='create_issue' then
   if r.next_issue>128 or (select count(*) from studio_project_private.issues)>=1024 then raise exception 'Capacity reached' using errcode='54000'; end if;
   insert into studio_project_private.issues(org_id,project_id,number,title,body,status,priority,author,assignee,milestone_id,label_ids)
    values(o,project,r.next_issue,title_value,body_value,status_value,priority_value,who,assignee_value,milestone_value,label_values) returning id into item;
   update studio_project_private.projects set next_issue=next_issue+1 where id=project;
  else
   item:=studio_collab_private.arg_uuid(p,'issueId');
   select * into issue from studio_project_private.issues where org_id=o and project_id=project and id=item;
   if not found then raise exception 'Access denied' using errcode='42501'; end if;
   if issue.revision<>studio_project_private.int_arg(p,'issueRevision',1,4096) then raise exception 'Revision changed' using errcode='40001'; end if;
   update studio_project_private.issues set title=title_value,body=body_value,status=status_value,priority=priority_value,
    assignee=assignee_value,milestone_id=milestone_value,label_ids=label_values,revision=revision+1,updated_at=clock_timestamp() where id=item;
  end if;
 else
  if not commenter then raise exception 'Access denied' using errcode='42501'; end if;
  item:=studio_collab_private.arg_uuid(p,'issueId');
  if not exists(select from studio_project_private.issues where org_id=o and project_id=project and id=item)
  then raise exception 'Access denied' using errcode='42501'; end if;
  body_value:=studio_project_private.text_arg(p,'body',1,2000,true);
  if act='comment' then
   select count(*)::int into total from studio_project_private.comments where issue_id=item;
   if total>=64 or (select count(*) from studio_project_private.comments)>=2048 then raise exception 'Capacity reached' using errcode='54000'; end if;
   insert into studio_project_private.comments(org_id,project_id,issue_id,number,author,body) values(o,project,item,total+1,who,body_value);
  else
   select * into note from studio_project_private.comments where issue_id=item and number=studio_project_private.int_arg(p,'number',1,64);
   if not found or note.author<>who then raise exception 'Access denied' using errcode='42501'; end if;
   if note.revision<>studio_project_private.int_arg(p,'commentRevision',1,4096) then raise exception 'Revision changed' using errcode='40001'; end if;
   update studio_project_private.comments set body=body_value,revision=revision+1,updated_at=clock_timestamp() where issue_id=item and number=note.number;
  end if;
 end if;
 if not(act='settings' and not r.archived and p->'archived'='true'::jsonb and p->>'name'=r.name and p->>'description'=r.description)
 and studio_project_private.stored_bytes()>8388608
 then raise exception 'Capacity reached' using errcode='54000'; end if;
 update studio_project_private.projects set revision=next_revision where id=project;
 insert into studio_project_private.events(org_id,project_id,revision,actor,action,issue_id) values(o,project,next_revision,who,act,item);
 perform studio_collab_private.actor();
 result:=jsonb_build_object('projectId',project,'revision',next_revision);
 if item is not null then result:=result||jsonb_build_object('issueId',item); end if;
 if target is not null and act in ('label','milestone') then result:=result||jsonb_build_object('id',target); end if;
 return result;
end $$;
do $$ declare f regprocedure; begin
 for f in select oid::regprocedure from pg_proc where pronamespace='studio_project_private'::regnamespace loop
  execute format('alter function %s owner to studio_collab_owner',f);
  execute format('revoke all on function %s from public,studio_collab_runtime,studio_collab_runtime_backend',f);
 end loop;
end $$;
grant execute on function studio_project_private.command(text,jsonb) to studio_collab_runtime;
commit;
