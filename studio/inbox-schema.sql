-- Private activity inbox: source metadata is read in place; no message/comment
-- body, email, provider token or public-profile data is copied here.
-- Apply after collaboration, projects and discussions, while the backend is off.
-- Rollback disables the inbox route and backend login; both tables are retained.
begin;
set local lock_timeout='2s';
set local statement_timeout='15s';
do $ begin
 if current_database()<>'veyrost_studio' or current_setting('server_version_num')::int<170000
  or to_regnamespace('auth') is not null
  or not exists(select from pg_roles where rolname='studio_collab_owner' and not(rolcanlogin or rolsuper or rolbypassrls))
  or to_regprocedure('studio_collab_private.command(text,jsonb)') is null
  or to_regprocedure('studio_project_private.command(text,jsonb)') is null
  or to_regprocedure('studio_discussion_private.command(text,jsonb)') is null
 then raise exception 'Separate prepared Studio database required'; end if;
end $$;
create schema studio_inbox_private authorization studio_collab_owner;
revoke all on schema studio_inbox_private from public,studio_collab_runtime,studio_collab_runtime_backend;
grant usage on schema studio_inbox_private to studio_collab_runtime;
create table studio_inbox_private.read_state(
 org_id uuid not null,
 subject_id uuid not null,
 kind text not null check(kind in('discussion','project')),
 source_id uuid not null,
 channel_id uuid generated always as(case when kind='discussion' then source_id end) stored,
 project_id uuid generated always as(case when kind='project' then source_id end) stored,
 position integer not null check(position between 1 and 4096 and (kind<>'discussion' or position<=128)),
 revision integer not null default 1 check(revision between 1 and 4096),
 created_at timestamptz not null default clock_timestamp(),
 updated_at timestamptz not null default clock_timestamp(),
 primary key(subject_id,kind,source_id),
 unique(org_id,subject_id,kind,source_id),
 foreign key(org_id,subject_id) references studio_collab_private.memberships(org_id,subject_id),
 foreign key(org_id,channel_id) references studio_discussion_private.channels(org_id,id),
 foreign key(org_id,project_id) references studio_project_private.projects(org_id,id)
);
create table studio_inbox_private.first_reads(
 org_id uuid not null,
 subject_id uuid not null,
 kind text not null,
 source_id uuid not null,
 initial_position integer not null check(initial_position between 1 and 4096),
 acknowledged_at timestamptz not null default clock_timestamp(),
 primary key(subject_id,kind,source_id),
 foreign key(org_id,subject_id,kind,source_id) references studio_inbox_private.read_state(org_id,subject_id,kind,source_id)
);
do $$ declare n text; begin
 foreach n in array array['read_state','first_reads'] loop
  execute format('alter table studio_inbox_private.%I owner to studio_collab_owner',n);
  execute format('alter table studio_inbox_private.%I enable row level security',n);
  execute format('alter table studio_inbox_private.%I force row level security',n);
  execute format('revoke all on studio_inbox_private.%I from public,studio_collab_runtime,studio_collab_runtime_backend',n);
  execute format('create policy private_command on studio_inbox_private.%I for all to studio_collab_owner using(true) with check(true)',n);
 end loop;
end $$;
create function studio_inbox_private.protect_state() returns trigger
language plpgsql set search_path='' set row_security=on as $$
begin
 if tg_op='DELETE' then raise exception 'Read evidence is retained' using errcode='42501'; end if;
 if (new.org_id,new.subject_id,new.kind,new.source_id,new.created_at) is distinct from
    (old.org_id,old.subject_id,old.kind,old.source_id,old.created_at)
  or new.position<=old.position or new.revision<>old.revision+1 or new.updated_at<old.updated_at
 then raise exception 'Read state is monotonic' using errcode='42501'; end if;
 return new;
end $$;
create trigger protect_state before update or delete on studio_inbox_private.read_state
 for each row execute function studio_inbox_private.protect_state();
create function studio_inbox_private.protect_receipt() returns trigger
language plpgsql set search_path='' set row_security=on as $$
begin raise exception 'First acknowledgement is immutable' using errcode='42501'; end $$;
create trigger protect_receipt before update or delete on studio_inbox_private.first_reads
 for each row execute function studio_inbox_private.protect_receipt();

-- Invoker-only helper. Only the definer command may invoke this projection.
-- Organization owners/administrators retain the existing discussion moderation
-- scope; every other member must still belong to the current private team.
create function studio_inbox_private.visible_events(scope_id uuid,viewer uuid,viewer_role text)
returns table(kind text,source_id uuid,event_no integer,target_id uuid,action text,title text,context text,occurred_at timestamptz)
language sql stable set search_path='' set row_security=on as $$
 select 'discussion'::text,d.id,m.seq,m.id,
  case when m.parent_id is null then 'post' else 'reply' end,d.name,d.name,m.created_at
 from studio_discussion_private.channels d join studio_discussion_private.messages m
  on m.org_id=d.org_id and m.channel_id=d.id
 where d.org_id=scope_id and not m.deleted and m.author<>viewer
  and (d.team_id is null or viewer_role in('owner','administrator') or exists(
   select from studio_collab_private.team_members tm join studio_collab_private.teams t
    on t.org_id=tm.org_id and t.id=tm.team_id
   where tm.org_id=scope_id and tm.team_id=d.team_id and tm.subject_id=viewer))
  and not exists(select from studio_discussion_private.blocks b where b.org_id=scope_id
   and b.subject_id=viewer and b.blocked_id=m.author and b.active)
 union all
 select 'project'::text,p.id,e.revision,e.issue_id,e.action,coalesce(i.title,p.name),p.name,e.occurred_at
 from studio_project_private.events e join studio_project_private.projects p
  on p.org_id=e.org_id and p.id=e.project_id
 left join studio_project_private.issues i on i.org_id=e.org_id and i.project_id=e.project_id and i.id=e.issue_id
 where e.org_id=scope_id and e.actor<>viewer
  and not exists(select from studio_discussion_private.blocks b where b.org_id=scope_id
   and b.subject_id=viewer and b.blocked_id=e.actor and b.active)
$$;
create function studio_inbox_private.command(act text,p jsonb) returns jsonb
language plpgsql security definer set search_path='' set row_security=on as $$
declare
 who uuid:=studio_collab_private.actor(); needed text[]; scope_id uuid; actor_role text;
 source uuid; item_kind text; pos integer; expected uuid; saved studio_inbox_private.read_state%rowtype;
 filter_kind text; query_text text; unread_only boolean; cursor_time timestamptz; cursor_kind text;
 cursor_source uuid; cursor_pos integer; data jsonb; result jsonb; total integer; next_value jsonb;
begin
 needed:=case act when 'organizations' then array[]::text[]
  when 'list' then array['orgId','kind','query','unreadOnly','cursor']
  when 'mark' then array['orgId','kind','sourceId','position','expectedSubject']
  else null end;
 if needed is null or jsonb_typeof(p) is distinct from 'object' or not(p ?& needed)
  or exists(select from jsonb_object_keys(p) k where not(k=any(needed)))
 then raise exception 'Invalid arguments' using errcode='22023'; end if;
 -- Exact cross-module order:
 -- collaboration shared -> discussion shared -> organization SHARE ->
 -- project shared -> inbox shared/exclusive. Locks last through final live proof.
 -- Existing collaboration writers: collaboration exclusive -> organization UPDATE.
 -- Existing discussion writers: discussion exclusive -> organization SHARE.
 -- Existing project writers: organization SHARE -> project exclusive.
 perform pg_advisory_xact_lock_shared(87125904,1);
 if act='organizations' then
  perform o.id from studio_collab_private.organizations o join studio_collab_private.memberships m
   on m.org_id=o.id and m.subject_id=who and m.state='active' order by o.id for share of o;
  return jsonb_build_object('subjectId',who,'organizations',coalesce((select jsonb_agg(
   jsonb_build_object('id',o.id,'name',o.name,'slug',o.slug) order by o.slug,o.id)
   from studio_collab_private.organizations o join studio_collab_private.memberships m
    on m.org_id=o.id and m.subject_id=who and m.state='active'),'[]'::jsonb));
 end if;
 scope_id:=studio_collab_private.arg_uuid(p,'orgId');
 perform pg_advisory_xact_lock_shared(87125906,1);
 perform o.id from studio_collab_private.organizations o where o.id=scope_id for share;
 select m.role into actor_role from studio_collab_private.memberships m
  where m.org_id=scope_id and m.subject_id=who and m.state='active';
 if not found then raise exception 'Access denied' using errcode='42501'; end if;
 perform pg_advisory_xact_lock_shared(87125905,1);
 if act='list' then
  perform pg_advisory_xact_lock_shared(87125916,1);
  filter_kind:=studio_collab_private.arg_text(p,'kind',3,10);
  if filter_kind not in('all','discussion','project') or jsonb_typeof(p->'unreadOnly') is distinct from 'boolean'
   or jsonb_typeof(p->'query') is distinct from 'string' or char_length(p->>'query')>80
   or (p->>'query')~'[[:cntrl:]]' then raise exception 'Invalid arguments' using errcode='22023'; end if;
  query_text:=p->>'query';unread_only:=(p->>'unreadOnly')::boolean;
  if p->'cursor'<>'null'::jsonb then
   if jsonb_typeof(p->'cursor') is distinct from 'object'
    or not((p->'cursor') ?& array['at','kind','sourceId','position'])
    or exists(select from jsonb_object_keys(p->'cursor') k where not(k=any(array['at','kind','sourceId','position'])))
    or jsonb_typeof(p->'cursor'->'at') is distinct from 'string'
    or (p->'cursor'->>'at') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}[.][0-9]{6}Z$'
    or jsonb_typeof(p->'cursor'->'kind') is distinct from 'string'
    or (p->'cursor'->>'kind') not in('discussion','project')
    or jsonb_typeof(p->'cursor'->'position') is distinct from 'number'
    or (p->'cursor'->>'position') !~ '^[1-9][0-9]{0,3}$'
    or (p->'cursor'->>'position')::integer>4096
    or ((p->'cursor'->>'kind')='discussion' and (p->'cursor'->>'position')::integer>128)
   then raise exception 'Invalid arguments' using errcode='22023'; end if;
   begin cursor_time:=(p->'cursor'->>'at')::timestamptz;
    exception when datetime_field_overflow or invalid_datetime_format then raise exception 'Invalid arguments' using errcode='22023'; end;
   cursor_kind:=p->'cursor'->>'kind';cursor_source:=studio_collab_private.arg_uuid(p->'cursor','sourceId');
   cursor_pos:=(p->'cursor'->>'position')::integer;
  end if;
  with visible as materialized(select e.*,coalesce(r.position,0)>=e.event_no as was_read
   from studio_inbox_private.visible_events(scope_id,who,actor_role) e
   left join studio_inbox_private.read_state r on r.org_id=scope_id and r.subject_id=who and r.kind=e.kind and r.source_id=e.source_id),
  page as(select v.* from visible v where (filter_kind='all' or v.kind=filter_kind)
   and (not unread_only or not v.was_read)
   and (query_text='' or position(lower(query_text) in lower(v.title))>0 or position(lower(query_text) in lower(v.context))>0)
   and (cursor_time is null or (v.occurred_at,v.kind,v.source_id,v.event_no)<(cursor_time,cursor_kind,cursor_source,cursor_pos))
   order by v.occurred_at desc,v.kind desc,v.source_id desc,v.event_no desc limit 21)
  select (select count(*) from visible where not was_read),
   coalesce((select jsonb_agg(jsonb_build_object('kind',q.kind,'sourceId',q.source_id,'position',q.event_no,
    'targetId',q.target_id,'action',q.action,'title',q.title,'context',q.context,
    'at',to_char(q.occurred_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),'read',q.was_read)
    order by q.occurred_at desc,q.kind desc,q.source_id desc,q.event_no desc)
    from(select * from page order by occurred_at desc,kind desc,source_id desc,event_no desc limit 20) q),'[]'::jsonb),
   case when (select count(*) from page)>20 then (select jsonb_build_object(
    'at',to_char(q.occurred_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
    'kind',q.kind,'sourceId',q.source_id,'position',q.event_no)
    from page q order by q.occurred_at desc,q.kind desc,q.source_id desc,q.event_no desc offset 19 limit 1) else null end
   into total,data,next_value;
  return jsonb_build_object('subjectId',who,'organizationId',scope_id,'items',data,'unreadCount',total,'nextCursor',next_value);
 end if;
 -- Expected subject is only a stale-browser comparison. It never selects an
 -- owner and must equal the independently verified actor before any write.
 expected:=studio_collab_private.arg_uuid(p,'expectedSubject');
 if expected<>who then raise exception 'Identity changed' using errcode='40001'; end if;
 item_kind:=studio_collab_private.arg_text(p,'kind',7,10);
 source:=studio_collab_private.arg_uuid(p,'sourceId');
 if item_kind not in('discussion','project') or jsonb_typeof(p->'position') is distinct from 'number'
  or (p->>'position') !~ '^[1-9][0-9]{0,3} then raise exception 'Invalid arguments' using errcode='22023'; end if;
 pos:=(p->>'position')::integer;
 if not exists(select from studio_inbox_private.visible_events(scope_id,who,actor_role) e
  where e.kind=item_kind and e.source_id=source and e.event_no=pos)
 then raise exception 'Access denied' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(87125916,1);
 select * into saved from studio_inbox_private.read_state r
  where r.subject_id=who and r.kind=item_kind and r.source_id=source for update;
 if found then
  if pos>saved.position then
   update studio_inbox_private.read_state r set position=pos,revision=r.revision+1,updated_at=clock_timestamp()
    where r.subject_id=who and r.kind=item_kind and r.source_id=source returning * into saved;
  end if;
 else
  if (select count(*) from studio_inbox_private.read_state r where r.subject_id=who)>=384
   or (select count(*) from studio_inbox_private.read_state)>=32768
  then raise exception 'Capacity reached' using errcode='54000'; end if;
  insert into studio_inbox_private.read_state(org_id,subject_id,kind,source_id,position)
   values(scope_id,who,item_kind,source,pos) returning * into saved;
  insert into studio_inbox_private.first_reads(org_id,subject_id,kind,source_id,initial_position)
   values(scope_id,who,item_kind,source,pos);
 end if;
 return jsonb_build_object('subjectId',who,'kind',saved.kind,'sourceId',saved.source_id,
  'position',saved.position,'revision',saved.revision,'firstAcknowledgedAt',(select f.acknowledged_at from studio_inbox_private.first_reads f
   where f.subject_id=who and f.kind=item_kind and f.source_id=source),'updatedAt',saved.updated_at);
end $$;
alter function studio_inbox_private.protect_state() owner to studio_collab_owner;
alter function studio_inbox_private.protect_receipt() owner to studio_collab_owner;
alter function studio_inbox_private.visible_events(uuid,uuid,text) owner to studio_collab_owner;
alter function studio_inbox_private.command(text,jsonb) owner to studio_collab_owner;
revoke all on all functions in schema studio_inbox_private from public,studio_collab_runtime,studio_collab_runtime_backend;
grant execute on function studio_inbox_private.command(text,jsonb) to studio_collab_runtime;
commit;
 or (p->>'position')::integer>4096
  or (item_kind='discussion' and (p->>'position')::integer>128)
 then raise exception 'Invalid arguments' using errcode='22023'; end if;
 pos:=(p->>'position')::integer;
 if not exists(select from studio_inbox_private.visible_events(scope_id,who,actor_role) e
  where e.kind=item_kind and e.source_id=source and e.event_no=pos)
 then raise exception 'Access denied' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(87125916,1);
 select * into saved from studio_inbox_private.read_state r
  where r.subject_id=who and r.kind=item_kind and r.source_id=source for update;
 if found then
  if pos>saved.position then
   update studio_inbox_private.read_state r set position=pos,revision=r.revision+1,updated_at=clock_timestamp()
    where r.subject_id=who and r.kind=item_kind and r.source_id=source returning * into saved;
  end if;
 else
  if (select count(*) from studio_inbox_private.read_state r where r.subject_id=who)>=384
   or (select count(*) from studio_inbox_private.read_state)>=32768
  then raise exception 'Capacity reached' using errcode='54000'; end if;
  insert into studio_inbox_private.read_state(org_id,subject_id,kind,source_id,position)
   values(scope_id,who,item_kind,source,pos) returning * into saved;
  insert into studio_inbox_private.first_reads(org_id,subject_id,kind,source_id,initial_position)
   values(scope_id,who,item_kind,source,pos);
 end if;
 return jsonb_build_object('subjectId',who,'kind',saved.kind,'sourceId',saved.source_id,
  'position',saved.position,'revision',saved.revision,'firstAcknowledgedAt',(select f.acknowledged_at from studio_inbox_private.first_reads f
   where f.subject_id=who and f.kind=item_kind and f.source_id=source),'updatedAt',saved.updated_at);
end $$;
alter function studio_inbox_private.protect_state() owner to studio_collab_owner;
alter function studio_inbox_private.protect_receipt() owner to studio_collab_owner;
alter function studio_inbox_private.visible_events(uuid,uuid,text) owner to studio_collab_owner;
alter function studio_inbox_private.command(text,jsonb) owner to studio_collab_owner;
revoke all on all functions in schema studio_inbox_private from public,studio_collab_runtime,studio_collab_runtime_backend;
grant execute on function studio_inbox_private.command(text,jsonb) to studio_collab_runtime;
commit;
