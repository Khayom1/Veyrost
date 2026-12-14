-- Private-by-default developer profiles. No login, route or publication enabled.
begin;
set local lock_timeout='2s';
set local statement_timeout='15s';
do $guard$ begin
 if current_database()<>'veyrost_studio' or current_setting('server_version_num')::int<170000
 or to_regnamespace('auth') is not null or to_regprocedure('studio_collab_private.actor()') is null
 then raise exception 'Reviewed dedicated Studio identity/collaboration schema required'; end if;
end $guard$;
create schema studio_profile_private;
revoke all on schema studio_profile_private from public;
grant usage on schema studio_profile_private to studio_collab_owner,studio_collab_runtime;
create table studio_profile_private.profiles(
 subject_id uuid primary key references studio_identity_private.subjects(id) on delete restrict,
 username text not null unique check(username ~ '^[a-z][a-z0-9-]{1,30}[a-z0-9]$'
  and username not in ('account','admin','administrator','api','auth','billing','developer','developers','help','internal','login','moderator','oauth','privacy','profile','root','security','settings','staff','status','studio','support','system','veyrost','www')
  and username not like 'veyrost-%'),
 display_name text not null check(length(btrim(display_name)) between 1 and 80 and display_name !~ '[[:cntrl:]]'),
 biography text not null default '' check(length(biography)<=512 and regexp_replace(biography,E'[\n\r\t]','','g') !~ '[[:cntrl:]]'),
 revision integer not null default 1 check(revision between 1 and 257),
 published boolean not null default false,
 public_name text,
 public_biography text,
 created_at timestamptz not null default clock_timestamp(),
 check((not published and public_name is null and public_biography is null)
  or (published and public_name is not null and public_biography is not null
   and length(btrim(public_name)) between 1 and 80 and public_name !~ '[[:cntrl:]]'
   and length(public_biography)<=512 and regexp_replace(public_biography,E'[\n\r\t]','','g') !~ '[[:cntrl:]]'))
);
create table studio_profile_private.events(
 subject_id uuid not null references studio_profile_private.profiles(subject_id) on delete restrict,
 revision integer not null check(revision between 1 and 257),
 action text not null check(action in ('create','save','publish','withdraw')),
 occurred_at timestamptz not null default clock_timestamp(),
 primary key(subject_id,revision)
);
do $tables$ declare n text; begin
 foreach n in array array['profiles','events'] loop
  execute format('alter table studio_profile_private.%I owner to studio_collab_owner',n);
  execute format('alter table studio_profile_private.%I enable row level security',n);
  execute format('alter table studio_profile_private.%I force row level security',n);
  execute format('revoke all on studio_profile_private.%I from public,studio_collab_runtime,studio_collab_runtime_backend',n);
  execute format('create policy internal_command on studio_profile_private.%I for all to studio_collab_owner using(true) with check(true)',n);
 end loop;
end $tables$;
create function studio_profile_private.immutable() returns trigger
language plpgsql security invoker set search_path='' as $immutable$
begin
 if tg_op='DELETE' or (tg_table_name='events' and tg_op='UPDATE')
 then raise exception 'Reviewed retention process required' using errcode='42501'; end if;
 if tg_table_name='profiles' and (new.subject_id<>old.subject_id or new.username<>old.username or new.created_at<>old.created_at)
 then raise exception 'Immutable profile identity' using errcode='42501'; end if;
 return new;
end $immutable$;
create trigger profile_identity before update or delete on studio_profile_private.profiles
 for each row execute function studio_profile_private.immutable();
create trigger profile_audit before update or delete on studio_profile_private.events
 for each row execute function studio_profile_private.immutable();
create function studio_profile_private.text_arg(p jsonb,k text,lo integer,hi integer,multiline boolean default false) returns text
language plpgsql immutable security invoker set search_path='' as $text_arg$
declare v text:=p->>k;
begin
 if jsonb_typeof(p->k) is distinct from 'string' or length(v) not between lo and hi
 or (lo>0 and length(btrim(v))=0)
 or (not multiline and v ~ '[[:cntrl:]]')
 or (multiline and regexp_replace(v,E'[\n\r\t]','','g') ~ '[[:cntrl:]]')
 then raise exception 'Invalid arguments' using errcode='22023'; end if;
 return v;
end $text_arg$;
create function studio_profile_private.public_shape(p studio_profile_private.profiles) returns jsonb
language sql immutable security invoker set search_path='' as $public_shape$
 select jsonb_build_object('username',(p).username,'displayName',(p).public_name,'biography',(p).public_biography)
$public_shape$;
create function studio_profile_private.private_shape(p studio_profile_private.profiles) returns jsonb
language sql immutable security invoker set search_path='' as $private_shape$
 select jsonb_build_object('username',(p).username,'displayName',(p).display_name,'biography',(p).biography,
  'revision',(p).revision,'published',(p).published,
  'publicProfile',case when (p).published then studio_profile_private.public_shape(p) else null end)
$private_shape$;
create function studio_profile_private.stored_bytes() returns bigint
language sql volatile security invoker set search_path='' as $stored_bytes$
 select coalesce(sum(octet_length(username)+octet_length(display_name)+octet_length(biography)
  +coalesce(octet_length(public_name),0)+coalesce(octet_length(public_biography),0)),0)
 from studio_profile_private.profiles
$stored_bytes$;
create function studio_profile_private.command(act text,p jsonb) returns jsonb
language plpgsql security definer set search_path='' set row_security=on as $command$
declare who uuid:=studio_collab_private.actor(); needed text[]; r studio_profile_private.profiles%rowtype;
 revision_value integer; username_value text; event_action text;
begin
 needed:=case act when 'get' then array[]::text[]
  when 'create' then array['username','displayName','biography']
  when 'save' then array['revision','expectedUsername','displayName','biography']
  when 'publish' then array['revision','confirmation']
  when 'withdraw' then array['revision','expectedUsername'] else null end;
 if needed is null or jsonb_typeof(p) is distinct from 'object' or not(p ?& needed)
 or exists(select from jsonb_object_keys(p) k where not(k=any(needed)))
 then raise exception 'Invalid arguments' using errcode='22023'; end if;
 if act='get' then
  perform pg_advisory_xact_lock_shared(87125907,1);
  select * into r from studio_profile_private.profiles where subject_id=who for share;
  if not found then return jsonb_build_object('profile',null,'events','[]'::jsonb); end if;
 else
  perform pg_advisory_xact_lock(87125907,1);
  select * into r from studio_profile_private.profiles where subject_id=who for update;
  if act='create' then
   if found then raise exception 'Profile exists' using errcode='40001'; end if;
   if (select count(*) from studio_profile_private.profiles)>=256
    or (select count(*) from studio_profile_private.events)>=8192
   then raise exception 'Capacity reached' using errcode='54000'; end if;
   username_value:=studio_profile_private.text_arg(p,'username',3,32);
   insert into studio_profile_private.profiles(subject_id,username,display_name,biography)
    values(who,username_value,studio_profile_private.text_arg(p,'displayName',1,80),studio_profile_private.text_arg(p,'biography',0,512,true))
    returning * into r;
   event_action:='create';
  else
   if not found then raise exception 'Profile unavailable' using errcode='42501'; end if;
   if jsonb_typeof(p->'revision') is distinct from 'number' or (p->>'revision') !~ '^[1-9][0-9]{0,2}$'
    or (p->>'revision')::integer>257 then raise exception 'Invalid arguments' using errcode='22023'; end if;
   if act in ('save','withdraw') and studio_profile_private.text_arg(p,'expectedUsername',3,32) is distinct from r.username
   then raise exception 'Profile changed' using errcode='40001'; end if;
   revision_value:=(p->>'revision')::integer;
   if revision_value<>r.revision then raise exception 'Revision changed' using errcode='40001'; end if;
   if act='withdraw' and not r.published then
    return jsonb_build_object('profile',studio_profile_private.private_shape(r),'events','[]'::jsonb);
   end if;
   if r.revision>=257 or (act<>'withdraw' and (r.revision>=256
    or (select count(*) from studio_profile_private.events)>=8192
    or (select count(*) from studio_profile_private.events where subject_id=who and occurred_at>clock_timestamp()-interval '1 hour')>=24))
   then raise exception 'Capacity reached' using errcode='54000'; end if;
   if act='save' then
    update studio_profile_private.profiles set display_name=studio_profile_private.text_arg(p,'displayName',1,80),
     biography=studio_profile_private.text_arg(p,'biography',0,512,true),revision=revision+1 where subject_id=who returning * into r;
   elsif act='publish' then
    if studio_profile_private.text_arg(p,'confirmation',11,40)<>('PUBLISH '||r.username)
    then raise exception 'Confirmation required' using errcode='22023'; end if;
    update studio_profile_private.profiles set published=true,public_name=display_name,public_biography=biography,
     revision=revision+1 where subject_id=who returning * into r;
   else
    update studio_profile_private.profiles set published=false,public_name=null,public_biography=null,
     revision=revision+1 where subject_id=who returning * into r;
   end if;
   event_action:=act;
  end if;
  if act<>'withdraw' and studio_profile_private.stored_bytes()>262144
  then raise exception 'Capacity reached' using errcode='54000'; end if;
  insert into studio_profile_private.events(subject_id,revision,action) values(who,r.revision,event_action);
  perform studio_collab_private.actor();
 end if;
 return jsonb_build_object('profile',studio_profile_private.private_shape(r),'events',coalesce((
  select jsonb_agg(x order by (x->>'revision')::integer desc) from(
   select jsonb_build_object('revision',e.revision,'action',e.action,'at',e.occurred_at) x
   from studio_profile_private.events e where e.subject_id=who order by e.revision desc limit 50) q),'[]'::jsonb));
end $command$;
create function studio_profile_private.public_command(act text,p jsonb) returns jsonb
language plpgsql security definer set search_path='' set row_security=on as $public_command$
declare needed text[]; r studio_profile_private.profiles%rowtype; username_value text; query_value text; cursor_value text;
begin
 needed:=case act when 'lookup' then array['username'] when 'search' then array['query','after'] else null end;
 if needed is null or jsonb_typeof(p) is distinct from 'object' or not(p ?& needed)
 or exists(select from jsonb_object_keys(p) k where not(k=any(needed)))
 then raise exception 'Invalid arguments' using errcode='22023'; end if;
 perform pg_advisory_xact_lock_shared(87125907,1);
 if act='lookup' then
  username_value:=studio_profile_private.text_arg(p,'username',3,32);
  if username_value !~ '^[a-z][a-z0-9-]{1,30}[a-z0-9]$'
  then raise exception 'Invalid arguments' using errcode='22023'; end if;
  select * into r from studio_profile_private.profiles where username=username_value and published for share;
  return jsonb_build_object('profile',case when found then studio_profile_private.public_shape(r) else null end);
 end if;
 query_value:=studio_profile_private.text_arg(p,'query',0,80);
 cursor_value:=studio_profile_private.text_arg(p,'after',0,32);
 if cursor_value<>'' and cursor_value !~ '^[a-z][a-z0-9-]{1,30}[a-z0-9]$'
 then raise exception 'Invalid arguments' using errcode='22023'; end if;
 return jsonb_build_object('profiles',coalesce((
  select jsonb_agg(x order by x->>'username') from (
   select studio_profile_private.public_shape(v) x from studio_profile_private.profiles v
    where v.published and v.username>cursor_value
     and (query_value='' or strpos(lower(v.username||' '||v.public_name),lower(query_value))>0)
    order by v.username limit 11) q),'[]'::jsonb));
end $public_command$;
do $functions$ declare f regprocedure; begin
 for f in select oid::regprocedure from pg_proc where pronamespace='studio_profile_private'::regnamespace loop
  execute format('alter function %s owner to studio_collab_owner',f);
  execute format('revoke all on function %s from public,studio_collab_runtime,studio_collab_runtime_backend',f);
 end loop;
end $functions$;
grant execute on function studio_profile_private.command(text,jsonb),studio_profile_private.public_command(text,jsonb) to studio_collab_runtime;
commit;
