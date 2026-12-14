-- Private organization/team discussions. No route, login or provider is enabled.
begin;
set local lock_timeout='2s';
set local statement_timeout='15s';
do $$ begin
 if current_database()<>'veyrost_studio' or current_setting('server_version_num')::int<170000
 or to_regnamespace('auth') is not null or to_regclass('studio_collab_private.memberships') is null
 then raise exception 'Dedicated Studio collaboration database required'; end if;
end $$;
create schema studio_discussion_private;
revoke all on schema studio_discussion_private from public;
grant usage on schema studio_discussion_private to studio_collab_owner,studio_collab_runtime;
create table studio_discussion_private.channels(
 id uuid primary key default gen_random_uuid(),
 org_id uuid not null references studio_collab_private.organizations(id) on delete restrict,
 -- A removed team must not turn its private channel into an organization channel.
 -- Retain the opaque ID; current team membership is checked on every operation.
 team_id uuid,
 slug text not null check(slug ~ '^[a-z][a-z0-9-]{2,38}[a-z0-9]$'),
 name text not null check(length(btrim(name)) between 1 and 80 and name !~ '[[:cntrl:]]'),
 revision integer not null default 1 check(revision between 1 and 66),
 archived boolean not null default false,
 next_seq integer not null default 0 check(next_seq between 0 and 128),
 created_by uuid not null references studio_identity_private.subjects(id) on delete restrict,
 created_at timestamptz not null default clock_timestamp(),
 unique(org_id,slug),unique(org_id,id)
);
create table studio_discussion_private.messages(
 id uuid primary key default gen_random_uuid(),
 org_id uuid not null,channel_id uuid not null,
 seq integer not null check(seq between 1 and 128),
 parent_id uuid,
 author uuid not null references studio_identity_private.subjects(id) on delete restrict,
 request_key uuid not null,
 request_hash text not null check(request_hash ~ '^[0-9a-f]{64}$'),
 body text not null check(octet_length(body) between 1 and 2048 and length(btrim(body))>0 and translate(body,chr(9)||chr(10)||chr(13),'') !~ '[[:cntrl:]]'),
 revision integer not null default 1 check(revision between 1 and 12),
 deleted boolean not null default false,
 created_at timestamptz not null default clock_timestamp(),
 updated_at timestamptz not null default clock_timestamp(),
 unique(channel_id,seq),unique(channel_id,id),unique(author,request_key),
 foreign key(org_id,channel_id) references studio_discussion_private.channels(org_id,id) on delete restrict,
 foreign key(channel_id,parent_id) references studio_discussion_private.messages(channel_id,id) on delete restrict
);
create index discussion_message_scope on studio_discussion_private.messages(org_id,author,created_at);
create table studio_discussion_private.reads(
 channel_id uuid not null references studio_discussion_private.channels(id) on delete restrict,
 subject_id uuid not null references studio_identity_private.subjects(id) on delete restrict,
 last_seq integer not null check(last_seq between 0 and 128),
 primary key(channel_id,subject_id)
);
create table studio_discussion_private.blocks(
 org_id uuid not null references studio_collab_private.organizations(id) on delete restrict,
 subject_id uuid not null references studio_identity_private.subjects(id) on delete restrict,
 blocked_id uuid not null references studio_identity_private.subjects(id) on delete restrict,
 active boolean not null default true,
 revision integer not null default 1 check(revision between 1 and 8),
 created_at timestamptz not null default clock_timestamp(),
 primary key(org_id,subject_id,blocked_id),
 check(subject_id<>blocked_id)
);
create table studio_discussion_private.reports(
 id uuid primary key default gen_random_uuid(),
 org_id uuid not null,channel_id uuid not null,
 message_id uuid not null,
 reporter uuid not null references studio_identity_private.subjects(id) on delete restrict,
 reason text not null check(reason in ('spam','harassment','other')),
 state text not null default 'pending' check(state in ('pending','resolved','dismissed')),
 created_at timestamptz not null default clock_timestamp(),
 resolved_at timestamptz,
 unique(message_id,reporter),
 foreign key(org_id,channel_id) references studio_discussion_private.channels(org_id,id) on delete restrict,
 foreign key(channel_id,message_id) references studio_discussion_private.messages(channel_id,id) on delete restrict
);
create table studio_discussion_private.audit(
 id bigint generated always as identity primary key,
 org_id uuid not null references studio_collab_private.organizations(id) on delete restrict,
 channel_id uuid references studio_discussion_private.channels(id) on delete restrict,
 actor uuid not null references studio_identity_private.subjects(id) on delete restrict,
 action text not null check(action in ('create_channel','channel_settings','post','edit','tombstone','block','unblock','report','resolve_report')),
 target uuid,
 occurred_at timestamptz not null default clock_timestamp()
);
create index discussion_audit_scope on studio_discussion_private.audit(org_id,actor,occurred_at);
do $$ declare n text; begin
 foreach n in array array['channels','messages','reads','blocks','reports','audit'] loop
  execute format('alter table studio_discussion_private.%I owner to studio_collab_owner',n);
  execute format('alter table studio_discussion_private.%I enable row level security',n);
  execute format('alter table studio_discussion_private.%I force row level security',n);
  execute format('revoke all on studio_discussion_private.%I from public,studio_collab_runtime,studio_collab_runtime_backend',n);
  execute format('create policy private_command on studio_discussion_private.%I for all to studio_collab_owner using(true) with check(true)',n);
 end loop;
end $$;
revoke all on all sequences in schema studio_discussion_private from public,studio_collab_runtime,studio_collab_runtime_backend;

create function studio_discussion_private.command(act text,p jsonb) returns jsonb
language plpgsql security definer set search_path='' set row_security=on as $$
declare
 who uuid:=studio_collab_private.actor(); needed text[]; o uuid; ch uuid; target uuid; team uuid;
 actor_role text; team_role text; manager boolean; writable boolean; mutation boolean;
 c studio_discussion_private.channels%rowtype; m studio_discussion_private.messages%rowtype;
 rep studio_discussion_private.reports%rowtype; data jsonb; result jsonb; detail text;
 n integer; cursor_value integer; rev integer; flag boolean; thread uuid; req_key uuid; req_hash text;
begin
 needed:=case act
 when 'channels' then array['orgId']
 when 'create_channel' then array['orgId','teamId','slug','name']
 when 'blocks' then array['orgId']
 when 'block' then array['orgId','subjectId']
 when 'unblock' then array['orgId','subjectId']
 when 'messages' then array['channelId','cursor','threadId']
 when 'search' then array['channelId','cursor','query']
 when 'post' then array['channelId','parentId','body','idempotencyKey']
 when 'edit' then array['channelId','messageId','revision','body']
 when 'tombstone' then array['channelId','messageId','revision']
 when 'mark_read' then array['channelId','cursor']
 when 'channel_settings' then array['channelId','revision','name','archived']
 when 'report' then array['channelId','messageId','reason']
 when 'reports' then array['channelId','cursor']
 when 'resolve_report' then array['channelId','reportId','state']
 when 'audit' then array['channelId']
 else null end;
 if needed is null or jsonb_typeof(p) is distinct from 'object' or not(p ?& needed)
 or exists(select from jsonb_object_keys(p) key where not(key=any(needed)))
 then raise exception 'Invalid arguments' using errcode='22023'; end if;
 mutation:=act not in ('channels','blocks','messages','search','reports','audit');
 if mutation then perform pg_advisory_xact_lock(87125906,1); end if;
 if act in ('channels','create_channel','blocks','block','unblock') then
  o:=studio_collab_private.arg_uuid(p,'orgId');
 else
  ch:=studio_collab_private.arg_uuid(p,'channelId');
  select org_id into o from studio_discussion_private.channels where id=ch;
 end if;
 if o is null then raise exception 'Access denied' using errcode='42501'; end if;
 -- Membership and team writers in collaboration take FOR UPDATE on this row.
 perform id from studio_collab_private.organizations where id=o for share;
 select role into actor_role from studio_collab_private.memberships where org_id=o and subject_id=who and state='active';
 if not found then raise exception 'Access denied' using errcode='42501'; end if;
 manager:=actor_role in ('owner','administrator');
 if ch is not null then
  if mutation then select * into c from studio_discussion_private.channels where id=ch and org_id=o for update;
  else select * into c from studio_discussion_private.channels where id=ch and org_id=o; end if;
  if not found then raise exception 'Access denied' using errcode='42501'; end if;
  if c.team_id is not null then
   select tm.role into team_role from studio_collab_private.team_members tm join studio_collab_private.teams t
    on t.org_id=tm.org_id and t.id=tm.team_id where tm.org_id=o and tm.team_id=c.team_id and tm.subject_id=who;
   if not manager and team_role is null then raise exception 'Access denied' using errcode='42501'; end if;
   manager:=manager or (actor_role<>'readonly' and team_role='maintainer');
  end if;
  writable:=actor_role<>'readonly' and (c.team_id is null or actor_role in ('owner','administrator') or team_role<>'readonly') and not c.archived;
 end if;
 if act='channels' then
  return jsonb_build_object('subjectId',who,'organizationId',o,'manage',manager,'channels',coalesce((select jsonb_agg(x order by x->>'slug') from (
   select jsonb_build_object('id',d.id,'slug',d.slug,'name',d.name,'teamId',d.team_id,'archived',d.archived,'revision',d.revision,'latestSeq',d.next_seq,
    'manage',manager or actor_role<>'readonly' and exists(select from studio_collab_private.team_members t where t.org_id=o and t.team_id=d.team_id and t.subject_id=who and t.role='maintainer'),
    'writable',actor_role<>'readonly' and not d.archived and (d.team_id is null or manager or exists(select from studio_collab_private.team_members t where t.org_id=o and t.team_id=d.team_id and t.subject_id=who and t.role<>'readonly')),
    'unread',(select count(*) from studio_discussion_private.messages msg where msg.channel_id=d.id and not msg.deleted and msg.author<>who
     and msg.seq>coalesce((select last_seq from studio_discussion_private.reads rd where rd.channel_id=d.id and rd.subject_id=who),0)
     and not exists(select from studio_discussion_private.blocks b where b.org_id=o and b.subject_id=who and b.blocked_id=msg.author and b.active))) x
   from studio_discussion_private.channels d where d.org_id=o and (d.team_id is null or manager or exists(
    select from studio_collab_private.team_members t join studio_collab_private.teams tm on tm.org_id=t.org_id and tm.id=t.team_id
    where t.org_id=o and t.team_id=d.team_id and t.subject_id=who))) q),'[]'::jsonb));
 end if;
 if act='blocks' then
  return jsonb_build_object('subjectId',who,'blocks',coalesce((select jsonb_agg(blocked_id order by blocked_id)
   from studio_discussion_private.blocks where org_id=o and subject_id=who and active),'[]'::jsonb));
 end if;
 if act in ('messages','search','mark_read','reports') then
  if jsonb_typeof(p->'cursor') is distinct from 'number' or (p->>'cursor') !~ '^(0|[1-9][0-9]{0,2})$'
   or (p->>'cursor')::int>128 then raise exception 'Invalid arguments' using errcode='22023'; end if;
  cursor_value:=(p->>'cursor')::int;
 end if;
 if act in ('messages','search') then
  if act='messages' then
   if p->'threadId'<>'null'::jsonb then
    thread:=studio_collab_private.arg_uuid(p,'threadId');
    if not exists(select from studio_discussion_private.messages where id=thread and channel_id=ch and parent_id is null)
    then raise exception 'Access denied' using errcode='42501'; end if;
   end if;
  else detail:=studio_collab_private.arg_text(p,'query',2,80); end if;
  select coalesce(jsonb_agg(x order by (x->>'seq')::int),'[]'::jsonb) into data from (
   select jsonb_build_object('id',msg.id,'seq',msg.seq,'parentId',msg.parent_id,'author',msg.author,
    'body',case when msg.deleted then null else msg.body end,'deleted',msg.deleted,'revision',msg.revision,'at',msg.created_at,'updatedAt',msg.updated_at,
    'editable',msg.author=who and writable and not msg.deleted and msg.revision<11,'removable',(msg.author=who or manager) and not msg.deleted) x
   from studio_discussion_private.messages msg where msg.channel_id=ch and msg.seq>cursor_value
    and (thread is null or msg.id=thread or msg.parent_id=thread)
    and not exists(select from studio_discussion_private.blocks b where b.org_id=o and b.subject_id=who and b.blocked_id=msg.author and b.active)
    and (act<>'search' or not msg.deleted and position(lower(detail) in lower(msg.body))>0)
   order by msg.seq limit 20) q;
  return jsonb_build_object('subjectId',who,'channelId',ch,'latestSeq',c.next_seq,'messages',data,
   'nextCursor',coalesce((select max((v->>'seq')::int) from jsonb_array_elements(data) v),c.next_seq));
 end if;
 if act='reports' then
  select coalesce(jsonb_agg(x order by x->>'at',x->>'id'),'[]'::jsonb) into data from(
   select jsonb_build_object('id',r.id,'messageId',r.message_id,'reason',r.reason,'state',r.state,'at',r.created_at,
    'reporter',r.reporter,'author',msg.author,'body',case when msg.deleted then null else msg.body end) x
   from studio_discussion_private.reports r join studio_discussion_private.messages msg on msg.id=r.message_id
   where r.channel_id=ch and (manager or r.reporter=who)
   order by r.created_at,r.id limit 20 offset cursor_value) q;
  return jsonb_build_object('subjectId',who,'reports',data,'manage',manager,'nextCursor',cursor_value+jsonb_array_length(data),
   'more',exists(select from studio_discussion_private.reports r where r.channel_id=ch and (manager or r.reporter=who)
    order by r.created_at,r.id offset cursor_value+jsonb_array_length(data) limit 1));
 end if;
 if act='audit' then
  if not manager then raise exception 'Access denied' using errcode='42501'; end if;
  return jsonb_build_object('subjectId',who,'audit',coalesce((select jsonb_agg(x order by (x->>'id')::bigint desc) from(
   select jsonb_build_object('id',e.id,'actor',e.actor,'action',e.action,'target',e.target,'at',e.occurred_at) x
   from studio_discussion_private.audit e where e.channel_id=ch order by e.id desc limit 50) q),'[]'::jsonb));
 end if;
 if act='mark_read' then
  if cursor_value>c.next_seq then raise exception 'Invalid arguments' using errcode='22023'; end if;
  insert into studio_discussion_private.reads(channel_id,subject_id,last_seq) values(ch,who,cursor_value)
   on conflict(channel_id,subject_id) do update set last_seq=greatest(studio_discussion_private.reads.last_seq,excluded.last_seq);
  return jsonb_build_object('subjectId',who,'lastSeq',(select last_seq from studio_discussion_private.reads where channel_id=ch and subject_id=who));
 end if;
 if act='post' then
  if not writable then raise exception 'Access denied' using errcode='42501'; end if;
  req_key:=studio_collab_private.arg_uuid(p,'idempotencyKey');
  if p->'parentId'<>'null'::jsonb then thread:=studio_collab_private.arg_uuid(p,'parentId'); end if;
  if jsonb_typeof(p->'body') is distinct from 'string' then raise exception 'Invalid arguments' using errcode='22023'; end if;
  req_hash:=encode(sha256(convert_to(jsonb_build_object('channel',ch,'parent',thread,'body',p->>'body')::text,'UTF8')),'hex');
  select * into m from studio_discussion_private.messages msg where msg.author=who and msg.request_key=req_key;
  if found then
   if m.request_hash<>req_hash then raise exception 'Idempotency conflict' using errcode='40001'; end if;
   return jsonb_build_object('subjectId',who,'messageId',m.id,'revision',m.revision,'seq',m.seq,'deleted',m.deleted);
  end if;
 end if;
 -- Ordinary changes have a bounded history. The reserved tail can only reduce
 -- authority or close existing objects; there is no pruning to free quota.
 select count(*) into n from studio_discussion_private.audit where org_id=o;
 if n>=4096 or (n>=2048 and not (act in ('block','unblock','tombstone','resolve_report') or act='channel_settings' and p->'archived'='true'::jsonb and not c.archived))
 or (select count(*) from studio_discussion_private.audit)>=65536
 or ((select count(*) from studio_discussion_private.audit)>=32768 and not (act in ('block','unblock','tombstone','resolve_report') or act='channel_settings' and p->'archived'='true'::jsonb and not c.archived))
 then raise exception 'Capacity reached' using errcode='54000'; end if;
 if act='create_channel' then
  if actor_role='readonly' then raise exception 'Access denied' using errcode='42501'; end if;
  if p->'teamId'<>'null'::jsonb then
   team:=studio_collab_private.arg_uuid(p,'teamId');
   if not exists(select from studio_collab_private.teams where org_id=o and id=team)
    then raise exception 'Access denied' using errcode='42501'; end if;
   if not manager and not exists(select from studio_collab_private.team_members where org_id=o and team_id=team and subject_id=who and role='maintainer')
    then raise exception 'Access denied' using errcode='42501'; end if;
  elsif not manager then raise exception 'Access denied' using errcode='42501'; end if;
  if (select count(*) from studio_discussion_private.channels where org_id=o)>=8
   or (select count(*) from studio_discussion_private.channels)>=256 then raise exception 'Capacity reached' using errcode='54000'; end if;
  insert into studio_discussion_private.channels(org_id,team_id,slug,name,created_by)
   values(o,team,studio_collab_private.arg_text(p,'slug',4,40),btrim(studio_collab_private.arg_text(p,'name',1,80)),who) returning id into ch;
  target:=ch;result:=jsonb_build_object('channelId',ch);
 elsif act='channel_settings' then
  if not manager then raise exception 'Access denied' using errcode='42501'; end if;
  rev:=studio_collab_private.arg_revision(p);
  if rev<>c.revision then raise exception 'Revision conflict' using errcode='40001'; end if;
  if jsonb_typeof(p->'archived') is distinct from 'boolean' then raise exception 'Invalid arguments' using errcode='22023'; end if;
  if c.revision>=65 and not ((p->>'archived')::boolean and not c.archived and c.revision=65) then raise exception 'Capacity reached' using errcode='54000'; end if;
  update studio_discussion_private.channels set name=btrim(studio_collab_private.arg_text(p,'name',1,80)),archived=(p->>'archived')::boolean,revision=revision+1 where id=ch;
  target:=ch;result:=jsonb_build_object('revision',c.revision+1);
 elsif act in ('block','unblock') then
  target:=studio_collab_private.arg_uuid(p,'subjectId');
  if target=who then raise exception 'Invalid arguments' using errcode='22023'; end if;
  if act='block' and not exists(select from studio_collab_private.memberships where org_id=o and subject_id=target and state='active')
    then raise exception 'Access denied' using errcode='42501'; end if;
  select revision,active into rev,flag from studio_discussion_private.blocks where org_id=o and subject_id=who and blocked_id=target;
  if found then
   if flag=(act='block') then return jsonb_build_object('subjectId',who,'blocked',flag); end if;
   if rev>=8 then raise exception 'Capacity reached' using errcode='54000'; end if;
   update studio_discussion_private.blocks set active=(act='block'),revision=revision+1 where org_id=o and subject_id=who and blocked_id=target;
  elsif act='unblock' then return jsonb_build_object('subjectId',who,'blocked',false);
  else
   if (select count(*) from studio_discussion_private.blocks where org_id=o)>=128
    or (select count(*) from studio_discussion_private.blocks)>=2048 then raise exception 'Capacity reached' using errcode='54000'; end if;
   insert into studio_discussion_private.blocks(org_id,subject_id,blocked_id) values(o,who,target);
  end if;
  result:=jsonb_build_object('blocked',act='block');
 elsif act='post' then
  if not writable then raise exception 'Access denied' using errcode='42501'; end if;
  if c.next_seq>=128 or (select count(*) from studio_discussion_private.messages where org_id=o)>=256
   or (select count(*) from studio_discussion_private.messages)>=4096
   or (select count(*) from studio_discussion_private.messages where org_id=o and author=who and created_at>clock_timestamp()-interval '1 minute')>=6
   or (select count(*) from studio_discussion_private.messages where org_id=o and author=who and created_at>clock_timestamp()-interval '1 day')>=30
   then raise exception 'Capacity reached' using errcode='54000'; end if;
  if p->'parentId'<>'null'::jsonb then
   thread:=studio_collab_private.arg_uuid(p,'parentId');
   if not exists(select from studio_discussion_private.messages where id=thread and channel_id=ch and parent_id is null and not deleted)
    then raise exception 'Access denied' using errcode='42501'; end if;
  end if;
  if jsonb_typeof(p->'body') is distinct from 'string' then raise exception 'Invalid arguments' using errcode='22023'; end if;
  insert into studio_discussion_private.messages(org_id,channel_id,seq,parent_id,author,request_key,request_hash,body)
   values(o,ch,c.next_seq+1,thread,who,req_key,req_hash,p->>'body') returning id into target;
  update studio_discussion_private.channels set next_seq=next_seq+1 where id=ch;
  result:=jsonb_build_object('messageId',target,'revision',1,'seq',c.next_seq+1);
 elsif act in ('edit','tombstone','report') then
  target:=studio_collab_private.arg_uuid(p,'messageId');
  select * into m from studio_discussion_private.messages where id=target and channel_id=ch for update;
  if not found then raise exception 'Access denied' using errcode='42501'; end if;
  if act='report' then
   if m.author=who then raise exception 'Invalid arguments' using errcode='22023'; end if;
   select * into rep from studio_discussion_private.reports where message_id=target and reporter=who;
   if found then return jsonb_build_object('subjectId',who,'reportId',rep.id,'state',rep.state); end if;
   if (select count(*) from studio_discussion_private.reports where org_id=o)>=128
    or (select count(*) from studio_discussion_private.reports)>=8192
    or (select count(*) from studio_discussion_private.reports where org_id=o and reporter=who and created_at>clock_timestamp()-interval '1 day')>=8
    then raise exception 'Capacity reached' using errcode='54000'; end if;
   insert into studio_discussion_private.reports(org_id,channel_id,message_id,reporter,reason)
    values(o,ch,target,who,studio_collab_private.arg_text(p,'reason',1,20)) returning id into target;
   result:=jsonb_build_object('reportId',target,'state','pending');
  else
   rev:=studio_collab_private.arg_revision(p);
   if act='edit' and (m.author<>who or not writable) or act='tombstone' and (m.author<>who and not manager)
    then raise exception 'Access denied' using errcode='42501'; end if;
   if m.deleted and act='tombstone' then return jsonb_build_object('subjectId',who,'deleted',true,'revision',m.revision); end if;
   if rev<>m.revision then raise exception 'Revision conflict' using errcode='40001'; end if;
   if m.deleted then raise exception 'Access denied' using errcode='42501'; end if;
   if act='edit' then
    if m.revision>=11 or (select count(*) from studio_discussion_private.audit where org_id=o and actor=who and action='edit' and occurred_at>clock_timestamp()-interval '1 minute')>=12
     then raise exception 'Capacity reached' using errcode='54000'; end if;
    if jsonb_typeof(p->'body') is distinct from 'string' then raise exception 'Invalid arguments' using errcode='22023'; end if;
    update studio_discussion_private.messages set body=p->>'body',revision=revision+1,updated_at=clock_timestamp() where id=m.id;
   else update studio_discussion_private.messages set deleted=true,revision=revision+1,updated_at=clock_timestamp() where id=m.id; end if;
   result:=jsonb_build_object('messageId',m.id,'revision',m.revision+1,'deleted',act='tombstone');
  end if;
 elsif act='resolve_report' then
  if not manager then raise exception 'Access denied' using errcode='42501'; end if;
  target:=studio_collab_private.arg_uuid(p,'reportId');
  detail:=studio_collab_private.arg_text(p,'state',1,20);
  if detail not in ('resolved','dismissed') then raise exception 'Invalid arguments' using errcode='22023'; end if;
  select * into rep from studio_discussion_private.reports where id=target and channel_id=ch for update;
  if not found then raise exception 'Access denied' using errcode='42501'; end if;
  if rep.state<>'pending' then return jsonb_build_object('subjectId',who,'state',rep.state); end if;
  update studio_discussion_private.reports set state=detail,resolved_at=clock_timestamp() where id=target;
  result:=jsonb_build_object('state',detail);
 else raise exception 'Invalid arguments' using errcode='22023';
 end if;
 insert into studio_discussion_private.audit(org_id,channel_id,actor,action,target) values(o,ch,who,act,target);
 return result||jsonb_build_object('subjectId',who);
end $$;
alter function studio_discussion_private.command(text,jsonb) owner to studio_collab_owner;
revoke all on function studio_discussion_private.command(text,jsonb) from public,studio_collab_runtime,studio_collab_runtime_backend;
grant execute on function studio_discussion_private.command(text,jsonb) to studio_collab_runtime;
commit;
