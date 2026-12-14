-- Explicit immutable public Git snapshots. Default roles remain NOLOGIN.
-- No routes, hosted databases, DNS records or production accounts are enabled.
begin;
set local lock_timeout='2s';
set local statement_timeout='20s';
do $guard$ begin
 if current_database()<>'veyrost_studio' or current_setting('server_version_num')::int<170000
 or to_regnamespace('auth') is not null
 or to_regprocedure('studio_git_collab_private.authority(uuid,uuid)') is null
 or to_regclass('studio_profile_private.profiles') is null
 then raise exception 'Reviewed dedicated Studio collaboration and profiles required'; end if;
end $guard$;
create role studio_git_public_owner nologin noinherit nobypassrls;
create role studio_git_public_reader nologin noinherit nobypassrls;
create role studio_git_public_reader_backend nologin noinherit nobypassrls connection limit 2;
grant studio_git_public_reader to studio_git_public_reader_backend with inherit false, set true;
grant connect on database veyrost_studio to studio_git_public_reader_backend;
alter role studio_git_public_reader_backend set search_path=pg_catalog;
create schema studio_git_public_private;
revoke all on schema studio_git_public_private from public;
grant usage on schema studio_git_public_private to studio_git_public_owner,studio_git_public_reader,
 studio_git_collab_owner,studio_collab_owner,studio_git_runtime;
create table studio_git_public_private.namespaces(
 name text primary key references studio_profile_private.profiles(username) on delete restrict,
 subject_id uuid not null unique references studio_identity_private.subjects(id) on delete restrict,
 created_at timestamptz not null default clock_timestamp(),
 check(name~'^[a-z][a-z0-9-]{1,30}[a-z0-9]$' and name not like 'veyrost-%'
  and name not in ('account','admin','administrator','api','auth','billing','developer','developers','help','internal','login','moderator','oauth','privacy','profile','root','security','settings','staff','status','studio','support','system','veyrost','www'))
);
create table studio_git_public_private.publications(
 id uuid primary key default gen_random_uuid(),
 repository_id uuid not null references studio_git_private.repositories(repository_id) on delete restrict,
 namespace text not null references studio_git_public_private.namespaces(name) on delete restrict,
 slug text not null check(slug~'^[a-z][a-z0-9-]{1,46}[a-z0-9]$'),
 title text not null check(length(btrim(title)) between 1 and 80 and title !~ '[[:cntrl:]]'),
 publisher uuid not null references studio_identity_private.subjects(id) on delete restrict,
 revision integer not null default 0 check(revision between 0 and 65),
 active boolean not null default false,
 current_snapshot uuid,
 created_at timestamptz not null default clock_timestamp(),
 unique(namespace,slug),check(not active or current_snapshot is not null)
);
create table studio_git_public_private.snapshots(
 id uuid primary key default gen_random_uuid(),
 publication_id uuid not null references studio_git_public_private.publications(id) on delete restrict,
 number integer not null check(number between 1 and 8),
 bundle bytea not null check(octet_length(bundle) between 32 and 4194304),
 refs jsonb not null check(jsonb_typeof(refs)='object' and octet_length(refs::text)<=4096),
 digest text not null check(digest~'^[0-9a-f]{64}$' and digest=encode(sha256(bundle),'hex')),
 source_revision integer not null check(source_revision between 1 and 128),
 source_authority text not null,
 scan_version text not null check(scan_version='literal-object-v1'),
 scan_objects integer not null check(scan_objects between 1 and 2048),
 scan_bytes integer not null check(scan_bytes between 1 and 16777216),
 created_at timestamptz not null default clock_timestamp(),
 unique(publication_id,number),unique(id,publication_id)
);
alter table studio_git_public_private.publications add constraint current_publication_snapshot
 foreign key(current_snapshot,id) references studio_git_public_private.snapshots(id,publication_id) on delete restrict;
create table studio_git_public_private.events(
 publication_id uuid not null references studio_git_public_private.publications(id) on delete restrict,
 revision integer not null check(revision between 1 and 65),
 actor uuid not null references studio_identity_private.subjects(id) on delete restrict,
 action text not null check(action in ('publish','withdraw','report_reviewed')),
 snapshot_id uuid references studio_git_public_private.snapshots(id) on delete restrict,
 source_revision integer,
 occurred_at timestamptz not null default clock_timestamp(),
 primary key(publication_id,revision)
);
create table studio_git_public_private.reports(
 id uuid primary key default gen_random_uuid(),
 publication_id uuid not null references studio_git_public_private.publications(id) on delete restrict,
 request_id uuid not null,
 reason text not null check(reason in ('security','malware','copyright','abuse','other')),
 message text not null check(length(btrim(message)) between 1 and 512 and regexp_replace(message,E'[\n\r\t]','','g') !~ '[[:cntrl:]]'),
 state text not null default 'pending' check(state in ('pending','reviewed')),
 created_at timestamptz not null default clock_timestamp(),
 reviewed_at timestamptz,
 unique(publication_id,request_id)
);

do $tables$ declare n text; begin
 foreach n in array array['namespaces','publications','snapshots','events','reports'] loop
  execute format('alter table studio_git_public_private.%I owner to studio_git_public_owner',n);
  execute format('alter table studio_git_public_private.%I enable row level security',n);
  execute format('alter table studio_git_public_private.%I force row level security',n);
  execute format('revoke all on studio_git_public_private.%I from public,studio_git_public_reader,studio_git_public_reader_backend,studio_git_runtime,studio_git_runtime_backend',n);
  execute format('grant select,insert,update on studio_git_public_private.%I to studio_git_collab_owner',n);
  execute format('create policy private_commands on studio_git_public_private.%I for all to studio_git_public_owner,studio_git_collab_owner using(true) with check(true)',n);
 end loop;
end $tables$;
create function studio_git_public_private.immutable() returns trigger
language plpgsql security invoker set search_path='' as $immutable$
begin
 if tg_op='DELETE' or tg_table_name in ('namespaces','snapshots','events')
 then raise exception 'Approved retention process required' using errcode='42501'; end if;
 if tg_table_name='publications' then
  if new.id<>old.id or new.repository_id<>old.repository_id or new.namespace<>old.namespace
   or new.slug<>old.slug or new.publisher<>old.publisher or new.created_at<>old.created_at
  then raise exception 'Immutable publication binding' using errcode='42501';end if;
 elsif tg_table_name='reports' then
  if new.id<>old.id or new.publication_id<>old.publication_id or new.request_id<>old.request_id
   or new.reason<>old.reason or new.message<>old.message or new.created_at<>old.created_at
  then raise exception 'Immutable abuse report' using errcode='42501';end if;
 end if;
 return new;
end $immutable$;
do $triggers$ declare n text; begin
 foreach n in array array['namespaces','publications','snapshots','events','reports'] loop
  execute format('create trigger retained_publication before update or delete on studio_git_public_private.%I for each row execute function studio_git_public_private.immutable()',n);
 end loop;
end $triggers$;
create function studio_git_public_private.alias_allowed(n text,subject uuid) returns boolean
language plpgsql security definer set search_path='' set row_security=on as $alias_allowed$
begin
 if studio_collab_private.actor() is distinct from subject then raise exception 'Access denied' using errcode='42501'; end if;
 return exists(select from studio_profile_private.profiles where username=n and subject_id=subject);
end $alias_allowed$;
alter function studio_git_public_private.alias_allowed(text,uuid) owner to studio_collab_owner;
revoke all on function studio_git_public_private.alias_allowed(text,uuid) from public;
grant execute on function studio_git_public_private.alias_allowed(text,uuid) to studio_git_collab_owner;
create function studio_git_public_private.text_arg(p jsonb,k text,lo integer,hi integer,multiline boolean default false) returns text
language plpgsql immutable security invoker set search_path='' as $text_arg$
declare v text:=p->>k;
begin
 if jsonb_typeof(p->k) is distinct from 'string' or length(v) not between lo and hi
 or (lo>0 and length(btrim(v))=0)
 or (not multiline and v~'[[:cntrl:]]')
 or (multiline and regexp_replace(v,E'[\n\r\t]','','g')~'[[:cntrl:]]')
 then raise exception 'Invalid arguments' using errcode='22023'; end if;
 return v;
end $text_arg$;
create function studio_git_public_private.shape(p studio_git_public_private.publications) returns jsonb
language sql stable security invoker set search_path='' as $shape$
 select jsonb_build_object('publicationId',(p).id,'repositoryId',(p).repository_id,
  'namespace',(p).namespace,'slug',(p).slug,'title',(p).title,'revision',(p).revision,
  'active',(p).active,'snapshotId',(p).current_snapshot,
  'snapshots',(select count(*) from studio_git_public_private.snapshots s where s.publication_id=(p).id),
  'pendingReports',(select count(*) from studio_git_public_private.reports r where r.publication_id=(p).id and r.state='pending'))
$shape$;

create function studio_git_public_private.publisher_name(subject uuid) returns text
language plpgsql security definer set search_path='' set row_security=on as $publisher_name$
begin
 if studio_collab_private.actor() is distinct from subject then raise exception 'Access denied' using errcode='42501'; end if;
 return (select username from studio_profile_private.profiles where subject_id=subject);
end $publisher_name$;
alter function studio_git_public_private.publisher_name(uuid) owner to studio_collab_owner;
revoke all on function studio_git_public_private.publisher_name(uuid) from public;
grant execute on function studio_git_public_private.publisher_name(uuid) to studio_git_collab_owner;


create function studio_git_public_private.can_publish(r uuid,subject uuid,a jsonb) returns boolean
language plpgsql security invoker set search_path='' as $can_publish$
declare ctx jsonb;
begin
 if subject is distinct from studio_git_collab_private.actor() or a is null or not(a->'permissions' ? 'manage') then return false;end if;
 if a->>'orgId' is null then return exists(select from studio_git_private.repositories where repository_id=r and owner_id=subject);end if;
 ctx:=studio_git_collab_private.org_context((a->>'orgId')::uuid,subject);
 return coalesce(ctx->>'role'='owner',false);
end $can_publish$;

create function studio_git_public_private.command(a text,p jsonb) returns jsonb
language plpgsql security definer set search_path='' set row_security=on as $command$
declare who uuid:=studio_git_collab_private.actor();r uuid;pid uuid;entry studio_git_public_private.publications%rowtype;
 repo studio_git_private.repositories%rowtype;access jsonb;allowed uuid[]:='{}';selected uuid;oldrev integer;
 n text;desired_slug text;desired_title text;confirmation text;ns text;info jsonb;rows jsonb;receipt jsonb;expected text[];
 item record;sn uuid;count_snap integer;scan jsonb;reportid uuid;
begin
 if jsonb_typeof(p) is distinct from 'object' then raise exception 'Invalid arguments' using errcode='22023'; end if;
 expected:=case a when 'list' then array[]::text[]
  when 'status' then array['repositoryId']
  when 'publish' then array['repositoryId','revision','authority','digest','namespace','slug','title','publicationRevision','confirmation','scan']
  when 'withdraw' then array['publicationId','revision']
  when 'reports' then array['publicationId']
  when 'reportReviewed' then array['publicationId','revision','reportId']
  else null end;
 if expected is null or (select count(*) from jsonb_object_keys(p))<>cardinality(expected)
 or not p ?& expected then raise exception 'Invalid arguments' using errcode='22023'; end if;
 perform pg_advisory_xact_lock_shared(87125904,1);
 if a='list' then
  -- Resolve authority before the publication boundary. Organization writers
  -- require the exclusive collaboration boundary and cannot revoke mid-read.
  for item in select id,repository_id,publisher from studio_git_public_private.publications loop
   if item.publisher=who then allowed:=array_append(allowed,item.id);
   else
    access:=studio_git_collab_private.authority(item.repository_id,who);
    if access->'permissions' ? 'manage' then allowed:=array_append(allowed,item.id);end if;
   end if;
  end loop;
  perform pg_advisory_xact_lock_shared(87125908,1);
  return jsonb_build_object('namespace',studio_git_public_private.publisher_name(who),
   'publications',coalesce((select jsonb_agg(studio_git_public_private.shape(x) order by x.namespace,x.slug)
    from studio_git_public_private.publications x where x.id=any(allowed)),'[]'::jsonb));
 end if;
 if a in ('status','publish') then
  r:=studio_git_public_private.text_arg(p,'repositoryId',36,36)::uuid;
  access:=studio_git_collab_private.authority(r,who);
  if access is null or not(access->'permissions' ? 'manage') then raise exception 'Access denied' using errcode='42501';end if;
 else
  pid:=studio_git_public_private.text_arg(p,'publicationId',36,36)::uuid;
  select * into entry from studio_git_public_private.publications where id=pid;
  if not found then raise exception 'Access denied' using errcode='42501';end if;
  if entry.publisher<>who then
   access:=studio_git_collab_private.authority(entry.repository_id,who);
   if access is null or not(access->'permissions' ? 'manage') then raise exception 'Access denied' using errcode='42501';end if;
  end if;
  r:=entry.repository_id;
 end if;
 if a in ('status','reports') then perform pg_advisory_xact_lock_shared(87125908,1);
 else perform pg_advisory_xact_lock(87125908,1);end if;
 if a='status' then
  return jsonb_build_object('canPublish',studio_git_public_private.can_publish(r,who,access),'namespace',studio_git_public_private.publisher_name(who),
   'publications',coalesce((select jsonb_agg(studio_git_public_private.shape(x) order by x.namespace,x.slug)
    from studio_git_public_private.publications x where x.repository_id=r),'[]'::jsonb));
 end if;
 if a='reports' then
  select * into entry from studio_git_public_private.publications where id=pid;
  return jsonb_build_object('publication',studio_git_public_private.shape(entry),
   'reports',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'reason',x.reason,'message',x.message,'state',x.state,'createdAt',x.created_at)
    order by x.created_at,x.id) from studio_git_public_private.reports x where x.publication_id=pid),'[]'::jsonb),
   'events',coalesce((select jsonb_agg(jsonb_build_object('revision',e.revision,'action',e.action,'snapshotId',e.snapshot_id,'sourceRevision',e.source_revision,'at',e.occurred_at)
    order by e.revision) from studio_git_public_private.events e where e.publication_id=pid),'[]'::jsonb));
 end if;
 if a='publish' then
  if studio_git_public_private.can_publish(r,who,access) is not true then raise exception 'Repository owner approval required' using errcode='42501';end if;
  n:=studio_git_public_private.text_arg(p,'namespace',3,32);
  desired_slug:=studio_git_public_private.text_arg(p,'slug',3,48);
  desired_title:=studio_git_public_private.text_arg(p,'title',1,80);
  confirmation:=studio_git_public_private.text_arg(p,'confirmation',27,101);
  if not studio_git_public_private.alias_allowed(n,who) or confirmation<>'PUBLISH ALL HISTORY '||n||'/'||desired_slug
  then raise exception 'Publication consent rejected' using errcode='42501';end if;
  if jsonb_typeof(p->'revision') is distinct from 'number' or (p->>'revision')!~'^[1-9][0-9]{0,2}$'
   or jsonb_typeof(p->'publicationRevision') is distinct from 'number' or (p->>'publicationRevision')!~'^(0|[1-9][0-9]?)$'
   or (p->>'publicationRevision')::integer>64 then raise exception 'Invalid revision' using errcode='22023';end if;
  select * into repo from studio_git_private.repositories where repository_id=r for share;
  if not found or repo.archived or repo.revision<>(p->>'revision')::integer
   or access->>'authority' is distinct from studio_git_public_private.text_arg(p,'authority',7,40)
   or repo.digest is distinct from studio_git_public_private.text_arg(p,'digest',64,64)
  then raise exception 'Source changed' using errcode='40001';end if;
  scan:=p->'scan';
  if jsonb_typeof(scan) is distinct from 'object' or (select count(*) from jsonb_object_keys(scan))<>6
   or not scan ?& array['version','objects','expandedBytes','bundleBytes','digest','findings']
   or scan->>'version' is distinct from 'literal-object-v1' or scan->'findings' is distinct from '[]'::jsonb
   or scan->>'digest' is distinct from repo.digest or jsonb_typeof(scan->'objects') is distinct from 'number'
   or jsonb_typeof(scan->'expandedBytes') is distinct from 'number' or jsonb_typeof(scan->'bundleBytes') is distinct from 'number'
   or (scan->>'objects')!~'^[1-9][0-9]{0,3}$' or (scan->>'objects')::integer>2048
   or (scan->>'expandedBytes')!~'^[1-9][0-9]{0,7}$' or (scan->>'expandedBytes')::integer>16777216
   or (scan->>'bundleBytes')!~'^[1-9][0-9]{0,6}$' or (scan->>'bundleBytes')::integer<>octet_length(repo.bundle)
  then raise exception 'Publication preflight rejected' using errcode='42501';end if;
  select * into entry from studio_git_public_private.publications where namespace=n and publications.slug=desired_slug for update;
  if found then
   if entry.publisher<>who or entry.repository_id<>r or entry.revision<>(p->>'publicationRevision')::integer
   then raise exception 'Publication changed' using errcode='40001';end if;
  else
   if (p->>'publicationRevision')::integer<>0 then raise exception 'Publication changed' using errcode='40001';end if;
   if (select count(*) from studio_git_public_private.publications)>=32
    or (select count(*) from studio_git_public_private.publications where publisher=who)>=8
    or (select count(*) from studio_git_public_private.publications where repository_id=r)>=4
   then raise exception 'Publication capacity' using errcode='54000';end if;
   if not exists(select from studio_git_public_private.namespaces where name=n and subject_id=who) then
    if (select count(*) from studio_git_public_private.namespaces)>=16 then raise exception 'Namespace capacity' using errcode='54000';end if;
    insert into studio_git_public_private.namespaces(name,subject_id) values(n,who);
   end if;
   insert into studio_git_public_private.publications(repository_id,namespace,slug,title,publisher)
    values(r,n,desired_slug,desired_title,who) returning * into entry;
  end if;
  if entry.revision>=64 or (select count(*) from studio_git_public_private.events)>=2048
   or (select count(*) from studio_git_public_private.events where actor=who and action<>'withdraw' and occurred_at>clock_timestamp()-interval '1 hour')>=10
  then raise exception 'Publication capacity' using errcode='54000';end if;
  select count(*) into count_snap from studio_git_public_private.snapshots where publication_id=entry.id;
  if count_snap>=8 or (select count(*) from studio_git_public_private.snapshots)>=64
   or (select coalesce(sum(octet_length(bundle)),0) from studio_git_public_private.snapshots)+octet_length(repo.bundle)>16777216
  then raise exception 'Snapshot capacity' using errcode='54000';end if;
  insert into studio_git_public_private.snapshots(publication_id,number,bundle,refs,digest,source_revision,source_authority,scan_version,scan_objects,scan_bytes)
   values(entry.id,count_snap+1,repo.bundle,repo.refs,repo.digest,repo.revision,access->>'authority','literal-object-v1',
    (scan->>'objects')::integer,(scan->>'expandedBytes')::integer) returning id into sn;
  update studio_git_public_private.publications set title=desired_title,revision=revision+1,active=true,current_snapshot=sn
   where id=entry.id returning * into entry;
  insert into studio_git_public_private.events(publication_id,revision,actor,action,snapshot_id,source_revision)
   values(entry.id,entry.revision,who,'publish',sn,repo.revision);
  return jsonb_build_object('publication',studio_git_public_private.shape(entry));
 end if;
 select * into entry from studio_git_public_private.publications where id=pid for update;
 if jsonb_typeof(p->'revision') is distinct from 'number' or (p->>'revision')!~'^[1-9][0-9]?$'
  or entry.revision<>(p->>'revision')::integer then raise exception 'Publication changed' using errcode='40001';end if;
 if a='withdraw' then
  if not entry.active then return jsonb_build_object('publication',studio_git_public_private.shape(entry));end if;
  if entry.revision>=65 or (select count(*) from studio_git_public_private.events)>=2080
  then raise exception 'Withdrawal capacity' using errcode='54000';end if;
  update studio_git_public_private.publications set active=false,revision=revision+1 where id=pid returning * into entry;
  insert into studio_git_public_private.events(publication_id,revision,actor,action,snapshot_id)
   values(pid,entry.revision,who,'withdraw',entry.current_snapshot);
  return jsonb_build_object('publication',studio_git_public_private.shape(entry));
 end if;
 if entry.revision>=64 or (select count(*) from studio_git_public_private.events)>=2048
  or (select count(*) from studio_git_public_private.events where actor=who and action<>'withdraw' and occurred_at>clock_timestamp()-interval '1 hour')>=10
 then raise exception 'Publication capacity' using errcode='54000';end if;
 reportid:=studio_git_public_private.text_arg(p,'reportId',36,36)::uuid;
 update studio_git_public_private.reports set state='reviewed',reviewed_at=clock_timestamp()
  where id=reportid and publication_id=pid and state='pending';
 if not found then raise exception 'Report changed' using errcode='40001';end if;
 update studio_git_public_private.publications set revision=revision+1 where id=pid returning * into entry;
 insert into studio_git_public_private.events(publication_id,revision,actor,action,snapshot_id)
  values(pid,entry.revision,who,'report_reviewed',entry.current_snapshot);
 return jsonb_build_object('publication',studio_git_public_private.shape(entry));
end $command$;

-- The reader role has no privilege on private Git, Account identity or profile
-- tables. Its functions expose only an explicitly active, approved snapshot.
create function studio_git_public_private.public_shape(p studio_git_public_private.publications,s studio_git_public_private.snapshots) returns jsonb
language sql stable security invoker set search_path='' as $public_shape$
 select jsonb_build_object('publicationId',(p).id,'snapshotId',(s).id,'revision',(p).revision,
  'namespace',(p).namespace,'slug',(p).slug,'title',(p).title,'digest',(s).digest,'publishedAt',(s).created_at)
$public_shape$;
create function studio_git_public_private.public_lookup(n text,g text) returns table(metadata jsonb,bundle bytea,refs jsonb)
language plpgsql security definer set search_path='' set row_security=on as $public_lookup$
begin
 if n!~'^[a-z][a-z0-9-]{1,30}[a-z0-9]$' or g!~'^[a-z][a-z0-9-]{1,46}[a-z0-9]$'
 then raise exception 'Invalid namespace' using errcode='22023';end if;
 perform pg_advisory_xact_lock_shared(87125908,1);
 return query select studio_git_public_private.public_shape(p,s),s.bundle,s.refs
  from studio_git_public_private.publications p
  join studio_git_public_private.snapshots s on s.id=p.current_snapshot and s.publication_id=p.id
  where p.namespace=n and p.slug=g and p.active;
end $public_lookup$;
create function studio_git_public_private.public_search(q text,c text) returns jsonb
language plpgsql security definer set search_path='' set row_security=on as $public_search$
begin
 if q is null or length(q)>80 or q~'[[:cntrl:]]' or c is null or
  (c<>'' and c!~'^[a-z][a-z0-9-]{1,30}[a-z0-9]/[a-z][a-z0-9-]{1,46}[a-z0-9]$')
 then raise exception 'Invalid search' using errcode='22023';end if;
 perform pg_advisory_xact_lock_shared(87125908,1);
 return jsonb_build_object('repositories',coalesce((select jsonb_agg(x.item order by x.namespace,x.slug)
  from (select p.namespace,p.slug,studio_git_public_private.public_shape(p,s) as item
   from studio_git_public_private.publications p
   join studio_git_public_private.snapshots s on s.id=p.current_snapshot and s.publication_id=p.id
   where p.active and p.namespace||'/'||p.slug>c
   and (position(lower(q) in lower(p.namespace||'/'||p.slug))>0 or position(lower(q) in lower(p.title))>0)
   order by p.namespace,p.slug limit 11) x),'[]'::jsonb));
end $public_search$;
create function studio_git_public_private.public_report(n text,g text,p jsonb) returns jsonb
language plpgsql security definer set search_path='' set row_security=on as $public_report$
declare pid uuid;rid uuid;reason text;message text;entry studio_git_public_private.reports%rowtype;
begin
 if n is null or n!~'^[a-z][a-z0-9-]{1,30}[a-z0-9]$' or g is null or g!~'^[a-z][a-z0-9-]{1,46}[a-z0-9]$'
  or jsonb_typeof(p) is distinct from 'object' or (select count(*) from jsonb_object_keys(p))<>3
  or not p ?& array['requestId','reason','message'] then raise exception 'Invalid report' using errcode='22023';end if;
 rid:=studio_git_public_private.text_arg(p,'requestId',36,36)::uuid;
 reason:=studio_git_public_private.text_arg(p,'reason',4,16);
 message:=studio_git_public_private.text_arg(p,'message',1,512,true);
 perform pg_advisory_xact_lock(87125908,1);
 select id into pid from studio_git_public_private.publications where namespace=n and slug=g and active;
 if pid is null then raise exception 'Not found' using errcode='42501';end if;
 select * into entry from studio_git_public_private.reports where publication_id=pid and request_id=rid;
 if found then
  if entry.reason<>reason or entry.message<>message then raise exception 'Report changed' using errcode='40001';end if;
  return jsonb_build_object('accepted',true);
 end if;
 if (select count(*) from studio_git_public_private.reports)>=512
  or (select count(*) from studio_git_public_private.reports where publication_id=pid)>=16
 then raise exception 'Report capacity' using errcode='54000';end if;
 insert into studio_git_public_private.reports(publication_id,request_id,reason,message) values(pid,rid,reason,message);
 return jsonb_build_object('accepted',true);
end $public_report$;

do $functions$ declare f record; begin
 for f in select p.oid::regprocedure as name,p.proname from pg_proc p where p.pronamespace='studio_git_public_private'::regnamespace loop
  execute format('revoke all on function %s from public,studio_git_runtime,studio_git_runtime_backend,studio_git_public_reader,studio_git_public_reader_backend',f.name);
  if f.proname not in ('alias_allowed','publisher_name') then
   execute format('alter function %s owner to %I',f.name,case when f.proname in ('command','can_publish') then 'studio_git_collab_owner' else 'studio_git_public_owner' end);
  end if;
 end loop;
end $functions$;
grant execute on function studio_git_public_private.text_arg(jsonb,text,integer,integer,boolean),
 studio_git_public_private.shape(studio_git_public_private.publications),
 studio_git_public_private.alias_allowed(text,uuid),studio_git_public_private.publisher_name(uuid)
 to studio_git_collab_owner;
grant execute on function studio_git_public_private.command(text,jsonb) to studio_git_runtime;
grant execute on function studio_git_public_private.public_lookup(text,text),
 studio_git_public_private.public_search(text,text),studio_git_public_private.public_report(text,text,jsonb)
 to studio_git_public_reader;
commit;
