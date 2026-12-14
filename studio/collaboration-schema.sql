-- Opt-in collaboration for dedicated Studio PostgreSQL 17. No login or route
-- is enabled. Apply only after private recovery, review and release approval.
begin;
set local lock_timeout='2s';
set local statement_timeout='15s';
do $$ begin
 if current_database()<>'veyrost_studio' or current_setting('server_version_num')::int<170000
 or to_regnamespace('auth') is not null or to_regclass('studio_identity_private.subjects') is null
 then raise exception 'Dedicated Studio database required'; end if;
end $$;
create role studio_collab_owner nologin noinherit nobypassrls;
create role studio_collab_runtime nologin noinherit nobypassrls;
create role studio_collab_runtime_backend nologin noinherit nobypassrls connection limit 2;
grant studio_collab_runtime to studio_collab_runtime_backend with inherit false,set true,admin false;
grant connect on database veyrost_studio to studio_collab_runtime_backend;
alter role studio_collab_runtime_backend set search_path=pg_catalog;
create schema studio_collab_private;
revoke all on schema studio_collab_private from public;
grant usage on schema studio_collab_private to studio_collab_owner,studio_collab_runtime;
create table studio_collab_private.organizations(
 id uuid primary key default gen_random_uuid(),
 slug text not null unique check(slug ~ '^[a-z][a-z0-9-]{2,38}[a-z0-9]$' and slug not in
  ('account','admin','api','auth','billing','git','help','internal','organizations','root','security','settings','studio','support','system','veyrost','www')),
 name text not null check(length(btrim(name)) between 1 and 80 and name !~ '[[:cntrl:]]'),
 description text not null default '' check(length(description)<=500 and description !~ '[[:cntrl:]]'),
 revision integer not null default 1 check(revision between 1 and 4096),
 created_by uuid not null references studio_identity_private.subjects(id) on delete restrict,
 created_at timestamptz not null default clock_timestamp()
);
create table studio_collab_private.memberships(
 org_id uuid not null references studio_collab_private.organizations(id) on delete restrict,
 subject_id uuid not null references studio_identity_private.subjects(id) on delete restrict,
 role text not null check(role in ('owner','administrator','maintainer','developer','reviewer','readonly')),
 state text not null check(state in ('active','revoked')),
 joined_at timestamptz not null default clock_timestamp(),
 primary key(org_id,subject_id)
);
create table studio_collab_private.teams(
 id uuid primary key default gen_random_uuid(),
 org_id uuid not null references studio_collab_private.organizations(id) on delete restrict,
 slug text not null check(slug ~ '^[a-z][a-z0-9-]{2,38}[a-z0-9]$'),
 name text not null check(length(btrim(name)) between 1 and 80 and name !~ '[[:cntrl:]]'),
 unique(org_id,slug),unique(org_id,id)
);
create table studio_collab_private.team_members(
 org_id uuid not null,team_id uuid not null,subject_id uuid not null,
 role text not null check(role in ('maintainer','developer','reviewer','readonly')),
 primary key(org_id,team_id,subject_id),
 foreign key(org_id,team_id) references studio_collab_private.teams(org_id,id) on delete restrict,
 foreign key(org_id,subject_id) references studio_collab_private.memberships(org_id,subject_id) on delete restrict
);
create table studio_collab_private.invitations(
 id uuid primary key,
 org_id uuid not null references studio_collab_private.organizations(id) on delete restrict,
 recipient uuid not null references studio_identity_private.subjects(id) on delete restrict,
 role text not null check(role in ('administrator','maintainer','developer','reviewer','readonly')),
 token_hash text not null check(token_hash ~ '^[0-9a-f]{64}$'),
 created_by uuid not null references studio_identity_private.subjects(id) on delete restrict,
 created_at timestamptz not null default clock_timestamp(),
 expires_at timestamptz not null,
 state text not null default 'pending' check(state in ('pending','accepted','declined','revoked','expired')),
 consumed_at timestamptz,
 check(expires_at>created_at and expires_at<=created_at+interval '7 days')
);
create unique index one_pending_invitation on studio_collab_private.invitations(org_id,recipient) where state='pending';
create table studio_collab_private.audit(
 org_id uuid not null references studio_collab_private.organizations(id) on delete restrict,
 revision integer not null,
 actor uuid not null references studio_identity_private.subjects(id) on delete restrict,
 action text not null check(action in ('create','settings','invite','accept','decline','revoke_invitation','member_role','remove_member','leave','create_team','team_settings','team_member','remove_team_member','delete_team')),
 target uuid,
 details jsonb not null default '{}' check(jsonb_typeof(details)='object' and octet_length(details::text)<=1024),
 occurred_at timestamptz not null default clock_timestamp(),
 primary key(org_id,revision)
);
-- Runtime has no direct table or sequence access. A narrowly scoped definer
-- command enforces membership and permissions; it never accepts an actor ID.
-- The non-login table owner is not a member of the runtime role.
do $$ declare n text; begin
 foreach n in array array['organizations','memberships','teams','team_members','invitations','audit'] loop
  execute format('alter table studio_collab_private.%I owner to studio_collab_owner',n);
  execute format('alter table studio_collab_private.%I enable row level security',n);
  execute format('alter table studio_collab_private.%I force row level security',n);
  execute format('revoke all on studio_collab_private.%I from public,studio_collab_runtime,studio_collab_runtime_backend',n);
  execute format('create policy internal_command on studio_collab_private.%I for all to studio_collab_owner using(true) with check(true)',n);
 end loop;
end $$;
create function studio_collab_private.actor() returns uuid
language plpgsql security invoker set search_path='' as $$
declare who uuid; sid uuid; expires bigint; mfa bigint; now_ms bigint:=floor(extract(epoch from clock_timestamp())*1000);
begin
 who:=nullif(current_setting('studio_collab.subject_id',true),'')::uuid;
 sid:=nullif(current_setting('studio_collab.session_id',true),'')::uuid;
 expires:=nullif(current_setting('studio_collab.expires_at',true),'')::bigint;
 mfa:=nullif(current_setting('studio_collab.mfa_at',true),'')::bigint;
 if who is null or sid is null or expires is null or mfa is null or expires<=now_ms
 or mfa>now_ms or mfa+300000<=now_ms then raise exception 'Access denied' using errcode='42501'; end if;
 return who;
end $$;
create function studio_collab_private.arg_text(p jsonb,k text,lo integer,hi integer) returns text
language plpgsql immutable security invoker set search_path='' as $$
declare v text:=p->>k;
begin
 if jsonb_typeof(p->k) is distinct from 'string' or length(v) not between lo and hi or v ~ '[[:cntrl:]]'
 then raise exception 'Invalid arguments' using errcode='22023'; end if;
 return v;
end $$;
create function studio_collab_private.arg_uuid(p jsonb,k text) returns uuid
language plpgsql immutable security invoker set search_path='' as $$
declare v text:=studio_collab_private.arg_text(p,k,36,36);
begin
 if v !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then raise exception 'Invalid arguments' using errcode='22023'; end if;
 return v::uuid;
end $$;
create function studio_collab_private.arg_revision(p jsonb) returns integer
language plpgsql immutable security invoker set search_path='' as $$
begin
 if jsonb_typeof(p->'revision') is distinct from 'number' or (p->>'revision') !~ '^[1-9][0-9]{0,3}$'
 or (p->>'revision')::int>4096 then raise exception 'Invalid arguments' using errcode='22023'; end if;
 return (p->>'revision')::int;
end $$;
create function studio_collab_private.command(act text,p jsonb) returns jsonb
language plpgsql security definer set search_path='' set row_security=on as $$
declare
 who uuid:=studio_collab_private.actor(); needed text[]; o uuid; r studio_collab_private.organizations%rowtype;
 invitation studio_collab_private.invitations%rowtype; actor_role text; target_role text; chosen_role text;
 target uuid; team uuid; invite_id uuid; next_revision integer; data jsonb:='{}'; result jsonb; manager boolean;
 name_value text; description_value text; slug_value text; expires timestamptz;
begin
 needed:=case act
  when 'list' then array[]::text[] when 'inbox' then array[]::text[]
  when 'get' then array['orgId']
  when 'create' then array['slug','name','description']
  when 'settings' then array['orgId','revision','name','description']
  when 'invite' then array['orgId','revision','recipient','role','inviteId','tokenHash','expiresAt']
  when 'accept' then array['inviteId','tokenHash']
  when 'decline' then array['inviteId']
  when 'revoke_invitation' then array['orgId','revision','inviteId']
  when 'member_role' then array['orgId','revision','subjectId','role','confirmation']
  when 'remove_member' then array['orgId','revision','subjectId']
  when 'leave' then array['orgId','revision']
  when 'create_team' then array['orgId','revision','slug','name']
  when 'team_settings' then array['orgId','revision','teamId','name']
  when 'team_member' then array['orgId','revision','teamId','subjectId','role']
  when 'remove_team_member' then array['orgId','revision','teamId','subjectId']
  when 'delete_team' then array['orgId','revision','teamId']
  else null end;
 if needed is null or jsonb_typeof(p) is distinct from 'object' or not(p ?& needed)
 or exists(select from jsonb_object_keys(p) key where not(key=any(needed)))
 then raise exception 'Invalid arguments' using errcode='22023'; end if;
 if act in ('list','inbox') then
  -- Membership/invitation writers use the matching exclusive lock. Keep the
  -- whole READ COMMITTED response snapshot stable through final verification.
  perform pg_advisory_xact_lock_shared(87125904,1);
 end if;
 if act='list' then
  -- Holding the organization locks until the final live-session check gives
  -- reads and membership revocation a single ordering across backend replicas.
  perform org.id from studio_collab_private.organizations org
   join studio_collab_private.memberships m on m.org_id=org.id and m.subject_id=who and m.state='active'
   order by org.id for share of org;
  return jsonb_build_object('subjectId',who,'organizations',coalesce((select jsonb_agg(x order by x->>'slug') from (
   select jsonb_build_object('id',org.id,'slug',org.slug,'name',org.name,'description',org.description,'revision',org.revision,'role',m.role) x
   from studio_collab_private.organizations org join studio_collab_private.memberships m on m.org_id=org.id
   where m.subject_id=who and m.state='active') q),'[]'::jsonb));
 end if;
 if act='inbox' then
  return jsonb_build_object('invitations',coalesce((select jsonb_agg(x order by x->>'expiresAt') from (
   select jsonb_build_object('id',i.id,'orgId',i.org_id,'slug',org.slug,'name',org.name,'role',i.role,'expiresAt',i.expires_at) x
   from studio_collab_private.invitations i join studio_collab_private.organizations org on org.id=i.org_id
   where i.recipient=who and i.state='pending' and i.expires_at>clock_timestamp()
   order by i.expires_at,i.id limit 100) q),'[]'::jsonb));
 end if;
 if act='get' then
  o:=studio_collab_private.arg_uuid(p,'orgId');
  select * into r from studio_collab_private.organizations where id=o for share;
  select role into actor_role from studio_collab_private.memberships where org_id=o and subject_id=who and state='active';
  if not found then raise exception 'Access denied' using errcode='42501'; end if;
  manager:=actor_role in ('owner','administrator');
  return jsonb_build_object('organization',jsonb_build_object('id',r.id,'slug',r.slug,'name',r.name,'description',r.description,'revision',r.revision,'role',actor_role),
   'permissions',jsonb_build_object('manage',manager,'owners',actor_role='owner'),
   'members',coalesce((select jsonb_agg(jsonb_build_object('subjectId',subject_id,'role',role) order by subject_id)
    from studio_collab_private.memberships where org_id=o and state='active'),'[]'::jsonb),
   'teams',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'slug',t.slug,'name',t.name,
    'manage',manager or exists(select from studio_collab_private.team_members tm where tm.org_id=o and tm.team_id=t.id and tm.subject_id=who and tm.role='maintainer'),
    'members',coalesce((select jsonb_agg(jsonb_build_object('subjectId',tm.subject_id,'role',tm.role) order by tm.subject_id) from studio_collab_private.team_members tm
     join studio_collab_private.memberships m on m.org_id=tm.org_id and m.subject_id=tm.subject_id and m.state='active'
     where tm.org_id=o and tm.team_id=t.id),'[]'::jsonb)) order by t.slug) from studio_collab_private.teams t where t.org_id=o),'[]'::jsonb),
   'invitations',case when manager then coalesce((select jsonb_agg(jsonb_build_object('id',id,'recipient',recipient,'role',role,
    'state',case when state='pending' and expires_at<=clock_timestamp() then 'expired' else state end,'expiresAt',expires_at)
    order by created_at desc,id) from studio_collab_private.invitations where org_id=o),'[]'::jsonb) else '[]'::jsonb end,
   'audit',case when manager then coalesce((select jsonb_agg(x order by (x->>'revision')::integer desc) from (
    select jsonb_build_object('revision',ae.revision,'actor',ae.actor,'action',ae.action,'target',ae.target,'details',ae.details,'at',ae.occurred_at) x
    from studio_collab_private.audit ae where ae.org_id=o order by ae.revision desc limit 100) q),'[]'::jsonb) else '[]'::jsonb end);
 end if;
 -- Bounded pilot serialization also makes global/subject quotas race-safe.
 -- All mutations acquire this before any org/team/invitation lock.
 perform pg_advisory_xact_lock(87125904,1);
 if act='create' then
  slug_value:=studio_collab_private.arg_text(p,'slug',4,40);
  name_value:=btrim(studio_collab_private.arg_text(p,'name',1,80));
  description_value:=studio_collab_private.arg_text(p,'description',0,500);
  if (select count(*) from studio_collab_private.organizations)>=100
  or (select count(*) from studio_collab_private.memberships where subject_id=who and state='active')>=32
  or (select count(*) from studio_collab_private.memberships where subject_id=who and state='active' and role='owner')>=8
  then raise exception 'Capacity reached' using errcode='54000'; end if;
  insert into studio_collab_private.organizations(slug,name,description,created_by) values(slug_value,name_value,description_value,who) returning id into o;
  insert into studio_collab_private.memberships(org_id,subject_id,role,state) values(o,who,'owner','active');
  insert into studio_collab_private.audit(org_id,revision,actor,action) values(o,1,who,act);
  return jsonb_build_object('orgId',o,'revision',1);
 end if;
 if act in ('accept','decline') then
  invite_id:=studio_collab_private.arg_uuid(p,'inviteId');
  select org_id into o from studio_collab_private.invitations where id=invite_id and recipient=who;
  if not found then raise exception 'Access denied' using errcode='42501'; end if;
 else o:=studio_collab_private.arg_uuid(p,'orgId'); end if;
 select * into r from studio_collab_private.organizations where id=o for update;
 if not found then raise exception 'Access denied' using errcode='42501'; end if;
  next_revision:=r.revision+1;
 if act in ('accept','decline') then
  select * into invitation from studio_collab_private.invitations where id=invite_id and org_id=o and recipient=who for update;
  if invitation.state is distinct from 'pending' or invitation.expires_at<=clock_timestamp()
  then raise exception 'Invitation unavailable' using errcode='42501'; end if;
  if r.revision>=4096 or (r.revision>=2048 and act not in ('decline','revoke_invitation','remove_member','leave','remove_team_member','delete_team'))
 then raise exception 'Capacity reached' using errcode='54000'; end if;
  if act='accept' then
   if studio_collab_private.arg_text(p,'tokenHash',64,64) is distinct from invitation.token_hash
   then raise exception 'Access denied' using errcode='42501'; end if;
   select role into actor_role from studio_collab_private.memberships where org_id=o and subject_id=invitation.created_by and state='active';
   if actor_role is null or actor_role not in ('owner','administrator') or (invitation.role='administrator' and actor_role<>'owner')
   then raise exception 'Invitation unavailable' using errcode='42501'; end if;
   if exists(select from studio_collab_private.memberships where org_id=o and subject_id=who and state='active')
   then raise exception 'Membership conflict' using errcode='40001'; end if;
   if (select count(*) from studio_collab_private.memberships where org_id=o and state='active')>=64
   or (select count(*) from studio_collab_private.memberships where subject_id=who and state='active')>=32
   or (select count(*) from studio_collab_private.memberships where org_id=o)>=128 and
      not exists(select from studio_collab_private.memberships where org_id=o and subject_id=who)
   then raise exception 'Capacity reached' using errcode='54000'; end if;
   insert into studio_collab_private.memberships(org_id,subject_id,role,state) values(o,who,invitation.role,'active')
    on conflict(org_id,subject_id) do update set role=excluded.role,state='active',joined_at=clock_timestamp();
   data:=jsonb_build_object('role',invitation.role);
  end if;
  update studio_collab_private.invitations set state=case act when 'accept' then 'accepted' else 'declined' end,consumed_at=clock_timestamp() where id=invite_id;
  target:=who;
 else
  select role into actor_role from studio_collab_private.memberships where org_id=o and subject_id=who and state='active';
  if not found then raise exception 'Access denied' using errcode='42501'; end if;
  if r.revision>=4096 or (r.revision>=2048 and act not in ('decline','revoke_invitation','remove_member','leave','remove_team_member','delete_team'))
 then raise exception 'Capacity reached' using errcode='54000'; end if;
  if studio_collab_private.arg_revision(p)<>r.revision then raise exception 'Revision conflict' using errcode='40001'; end if;
  manager:=actor_role in ('owner','administrator');
  if act='leave' then target:=who;
  elsif act in ('member_role','remove_member','team_member','remove_team_member') then target:=studio_collab_private.arg_uuid(p,'subjectId');
  end if;
  if act in ('settings','invite','revoke_invitation','member_role','remove_member','create_team','delete_team') and not manager
  then raise exception 'Access denied' using errcode='42501'; end if;
  if act='settings' then
   name_value:=btrim(studio_collab_private.arg_text(p,'name',1,80));
   description_value:=studio_collab_private.arg_text(p,'description',0,500);
   update studio_collab_private.organizations set name=name_value,description=description_value where id=o;
  elsif act='invite' then
   target:=studio_collab_private.arg_uuid(p,'recipient');
   chosen_role:=studio_collab_private.arg_text(p,'role',1,20);
   if chosen_role not in ('administrator','maintainer','developer','reviewer','readonly') or (chosen_role='administrator' and actor_role<>'owner')
   then raise exception 'Access denied' using errcode='42501'; end if;
   if target=who or exists(select from studio_collab_private.memberships where org_id=o and subject_id=target and state='active')
   then raise exception 'Membership conflict' using errcode='40001'; end if;
   if (select count(*) from studio_collab_private.invitations where org_id=o)>=128
   then raise exception 'Capacity reached' using errcode='54000'; end if;
   invite_id:=studio_collab_private.arg_uuid(p,'inviteId');
   if jsonb_typeof(p->'expiresAt') is distinct from 'number' or (p->>'expiresAt') !~ '^[0-9]{13}$'
   then raise exception 'Invalid arguments' using errcode='22023'; end if;
   expires:=to_timestamp((p->>'expiresAt')::bigint/1000.0);
   if expires<=clock_timestamp()+interval '5 minutes' or expires>clock_timestamp()+interval '7 days'
   then raise exception 'Invalid arguments' using errcode='22023'; end if;
   update studio_collab_private.invitations set state='expired',consumed_at=clock_timestamp() where org_id=o and recipient=target and state='pending' and expires_at<=clock_timestamp();
   insert into studio_collab_private.invitations(id,org_id,recipient,role,token_hash,created_by,expires_at)
    values(invite_id,o,target,chosen_role,studio_collab_private.arg_text(p,'tokenHash',64,64),who,expires);
   data:=jsonb_build_object('role',chosen_role,'inviteId',invite_id);
  elsif act='revoke_invitation' then
   invite_id:=studio_collab_private.arg_uuid(p,'inviteId');
   select * into invitation from studio_collab_private.invitations where id=invite_id and org_id=o for update;
   if not found or invitation.state<>'pending' then raise exception 'Access denied' using errcode='42501'; end if;
   if invitation.role='administrator' and actor_role<>'owner' then raise exception 'Access denied' using errcode='42501'; end if;
   update studio_collab_private.invitations set state='revoked',consumed_at=clock_timestamp() where id=invite_id;
   target:=invitation.recipient;
  elsif act in ('member_role','remove_member','leave') then
   select role into target_role from studio_collab_private.memberships where org_id=o and subject_id=target and state='active';
   if not found then raise exception 'Access denied' using errcode='42501'; end if;
   if act='member_role' then
    chosen_role:=studio_collab_private.arg_text(p,'role',1,20);
    if chosen_role not in ('owner','administrator','maintainer','developer','reviewer','readonly')
    then raise exception 'Invalid arguments' using errcode='22023'; end if;
    if studio_collab_private.arg_text(p,'confirmation',4,40)<>r.slug then raise exception 'Confirmation required' using errcode='42501'; end if;
   end if;
   if act<>'leave' and actor_role<>'owner' and (target_role in ('owner','administrator') or chosen_role in ('owner','administrator'))
   then raise exception 'Access denied' using errcode='42501'; end if;
   if target_role='owner' and (act<>'member_role' or chosen_role<>'owner')
    and (select count(*) from studio_collab_private.memberships where org_id=o and role='owner' and state='active')<=1
   then raise exception 'Last owner must remain' using errcode='23514'; end if;
   if act='member_role' then
    if chosen_role='owner' and target_role<>'owner' and (select count(*) from studio_collab_private.memberships where subject_id=target and role='owner' and state='active')>=8
    then raise exception 'Capacity reached' using errcode='54000'; end if;
    update studio_collab_private.memberships set role=chosen_role where org_id=o and subject_id=target;
    data:=jsonb_build_object('role',chosen_role);
   else
    update studio_collab_private.memberships set state='revoked' where org_id=o and subject_id=target;
    delete from studio_collab_private.team_members where org_id=o and subject_id=target;
   end if;
   -- Role changes and removal invalidate invitations issued under old powers.
   update studio_collab_private.invitations set state='revoked',consumed_at=clock_timestamp()
    where org_id=o and state='pending' and (created_by=target or recipient=target);
  elsif act='create_team' then
   if (select count(*) from studio_collab_private.teams where org_id=o)>=16 then raise exception 'Capacity reached' using errcode='54000'; end if;
   insert into studio_collab_private.teams(org_id,slug,name) values(o,studio_collab_private.arg_text(p,'slug',4,40),btrim(studio_collab_private.arg_text(p,'name',1,80))) returning id into team;
   data:=jsonb_build_object('teamId',team);
  elsif act in ('team_settings','team_member','remove_team_member','delete_team') then
   team:=studio_collab_private.arg_uuid(p,'teamId');
   if not exists(select from studio_collab_private.teams where org_id=o and id=team) then raise exception 'Access denied' using errcode='42501'; end if;
   if not manager and not exists(select from studio_collab_private.team_members where org_id=o and team_id=team and subject_id=who and role='maintainer')
   then raise exception 'Access denied' using errcode='42501'; end if;
   if act='team_settings' then
    update studio_collab_private.teams set name=btrim(studio_collab_private.arg_text(p,'name',1,80)) where org_id=o and id=team;
   elsif act='delete_team' then
    delete from studio_collab_private.team_members where org_id=o and team_id=team;
    delete from studio_collab_private.teams where org_id=o and id=team;
   else
    if not exists(select from studio_collab_private.memberships where org_id=o and subject_id=target and state='active')
    then raise exception 'Access denied' using errcode='42501'; end if;
    select role into target_role from studio_collab_private.team_members where org_id=o and team_id=team and subject_id=target;
    if act='team_member' then
     chosen_role:=studio_collab_private.arg_text(p,'role',1,20);
     if chosen_role not in ('maintainer','developer','reviewer','readonly') then raise exception 'Invalid arguments' using errcode='22023'; end if;
     if not manager and (chosen_role='maintainer' or target_role='maintainer') then raise exception 'Access denied' using errcode='42501'; end if;
     if target_role is null and (select count(*) from studio_collab_private.team_members where org_id=o and team_id=team)>=32
     then raise exception 'Capacity reached' using errcode='54000'; end if;
     insert into studio_collab_private.team_members(org_id,team_id,subject_id,role) values(o,team,target,chosen_role)
      on conflict(org_id,team_id,subject_id) do update set role=excluded.role;
     data:=jsonb_build_object('role',chosen_role,'teamId',team);
    else
     if target_role is null or (not manager and target_role='maintainer') then raise exception 'Access denied' using errcode='42501'; end if;
     delete from studio_collab_private.team_members where org_id=o and team_id=team and subject_id=target;
    end if;
   end if;
   if data='{}'::jsonb then data:=jsonb_build_object('teamId',team); end if;
  else raise exception 'Invalid action' using errcode='22023';
  end if;
 end if;
 update studio_collab_private.organizations set revision=next_revision where id=o;
 insert into studio_collab_private.audit(org_id,revision,actor,action,target,details) values(o,next_revision,who,act,target,data);
 result:=jsonb_build_object('orgId',o,'revision',next_revision);
 if act='invite' then result:=result||jsonb_build_object('inviteId',invite_id); end if;
 if act='create_team' then result:=result||jsonb_build_object('teamId',team); end if;
 return result;
end $$;
do $$ declare f regprocedure; begin
 for f in select oid::regprocedure from pg_proc where pronamespace='studio_collab_private'::regnamespace loop
  execute format('alter function %s owner to studio_collab_owner',f);
  execute format('revoke all on function %s from public,studio_collab_runtime,studio_collab_runtime_backend',f);
 end loop;
end $$;
grant execute on function studio_collab_private.command(text,jsonb) to studio_collab_runtime;
commit;
