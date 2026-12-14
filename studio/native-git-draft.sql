-- Optional actor-private, explicitly uncommitted canonical Git drafts.
-- Requires native Git collaboration. No login, route or hosted resource is enabled.
begin;
set local lock_timeout='2s';
set local statement_timeout='20s';
do $draft_gate$ begin
 if current_database()<>'veyrost_studio' or current_setting('server_version_num')::int<170000
 or to_regnamespace('auth') is not null
 or to_regprocedure('studio_git_collab_private.write_bundle(uuid,integer,text,text,text,text,bytea,jsonb,uuid,text)') is null
 then raise exception 'Dedicated reviewed native collaboration database required';end if;
end $draft_gate$;
create schema studio_git_draft_private authorization studio_git_collab_owner;
revoke all on schema studio_git_draft_private from public;
grant usage on schema studio_git_draft_private to studio_git_runtime;
create table studio_git_draft_private.drafts(
 id uuid primary key default gen_random_uuid(),
 actor uuid not null references studio_identity_private.subjects(id) on delete restrict,
 repository_id uuid not null references studio_git_private.repositories(repository_id) on delete restrict,
 ref text not null,
 base_oid text not null check(base_oid~'^[0-9a-f]{40}$'),
 git_revision integer not null check(git_revision between 1 and 128),
 authority text not null check(authority~'^(private|acl:[1-9][0-9]{0,2}:org:[0-9]{1,4})$'),
 revision integer not null default 1 check(revision between 1 and 256),
 state text not null default 'active' check(state in('active','discarded')),
 changes jsonb not null default '[]' check(jsonb_typeof(changes)='array' and jsonb_array_length(changes)<=16),
 bytes integer not null default 0 check(bytes between 0 and 131072),
 created_at timestamptz not null default clock_timestamp(),
 updated_at timestamptz not null default clock_timestamp()
);
create unique index draft_active_branch on studio_git_draft_private.drafts(actor,repository_id,ref) where state='active';
create table studio_git_draft_private.budget(
 singleton boolean primary key check(singleton),
 lifetime integer not null default 0 check(lifetime between 0 and 256),
 active integer not null default 0 check(active between 0 and 32),
 bytes integer not null default 0 check(bytes between 0 and 2097152),
 events integer not null default 0 check(events between 0 and 4352),
 event_bytes integer not null default 0 check(event_bytes between 0 and 1572864)
);
insert into studio_git_draft_private.budget(singleton) values(true);
create table studio_git_draft_private.events(
 sequence integer primary key check(sequence between 1 and 4352),
 draft_id uuid not null references studio_git_draft_private.drafts(id) on delete restrict,
 actor uuid not null references studio_identity_private.subjects(id) on delete restrict,
 action text not null check(action in('open','save','stage','refresh','commit','discard')),
 details jsonb not null,
 created_at timestamptz not null default clock_timestamp()
);
do $draft_tables$ declare n text;begin
 foreach n in array array['drafts','budget','events'] loop
  execute format('alter table studio_git_draft_private.%I owner to studio_git_collab_owner',n);
  execute format('alter table studio_git_draft_private.%I enable row level security',n);
  execute format('alter table studio_git_draft_private.%I force row level security',n);
  execute format('revoke all on table studio_git_draft_private.%I from public,studio_git_runtime,studio_git_runtime_backend',n);
  execute format('create policy internal_owner on studio_git_draft_private.%I for all to studio_git_collab_owner using(true) with check(true)',n);
 end loop;
end $draft_tables$;
create function studio_git_draft_private.path_ok(p text) returns boolean
language sql immutable security invoker set search_path='' as $$
 select coalesce(length(p) between 1 and 512 and p!~'[[:cntrl:]]' and position(chr(92) in p)=0
  and cardinality(string_to_array(p,'/'))<=32
  and not exists(select from unnest(string_to_array(p,'/')) part where part in('','.','..') or lower(part)='.git'),false)
$$;
create function studio_git_draft_private.changes_ok(items jsonb) returns boolean
language plpgsql immutable security invoker set search_path='' as $$
declare c jsonb;ids text[]:='{}';paths text[]:='{}';body text;
begin
 if jsonb_typeof(items) is distinct from 'array' or jsonb_array_length(items)>16 or octet_length(items::text)>131072 then return false;end if;
 for c in select value from jsonb_array_elements(items) loop
  if jsonb_typeof(c)<>'object' or not c ?& array['id','kind','path','target','content','mode','baseOid','staged']
   or (select count(*) from jsonb_object_keys(c))<>8 or jsonb_typeof(c->'staged')<>'boolean'
   or exists(select from unnest(array['id','kind','path','mode']) key where jsonb_typeof(c->key) is distinct from 'string')
   or c->>'id' !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
   or c->>'id'=any(ids) or c->>'path'=any(paths)
   or not studio_git_draft_private.path_ok(c->>'path')
   or c->>'kind' not in('create','write','remove','rename') or c->>'mode' not in('100644','100755')
  then return false;end if;
  if c->>'kind'='create' then
   if c->'baseOid'<>'null'::jsonb or c->>'mode'<>'100644' then return false;end if;
  elsif c->>'baseOid' !~ '^[0-9a-f]{40}$' or jsonb_typeof(c->'baseOid')<>'string' then return false;end if;
  if c->>'kind'='rename' then
   if jsonb_typeof(c->'target') is distinct from 'string' or not studio_git_draft_private.path_ok(c->>'target') or c->>'target'=c->>'path' then return false;end if;
  elsif c->'target'<>'null'::jsonb then return false;end if;
  if c->>'kind'='remove' then
   if c->'content'<>'null'::jsonb then return false;end if;
  elsif c->>'kind' in('create','write') or c->'content'<>'null'::jsonb then
   body:=c->>'content';
   if jsonb_typeof(c->'content')<>'string' or octet_length(body)>16384 or translate(body,E'\n\r\t','')~'[[:cntrl:]]' then return false;end if;
  end if;
  ids:=array_append(ids,c->>'id');paths:=array_append(paths,c->>'path');
 end loop;
 return true;
exception when others then return false;
end $$;
create function studio_git_draft_private.access(r uuid,ref_name text) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare a jsonb;
begin
 a:=studio_git_collab_private.authority(r,studio_git_collab_private.actor());
 if a is null or not ((a->'permissions')?'write') or ref_name='refs/heads/main' or (a->'protectedRefs')?ref_name
 then raise exception 'Draft access denied' using errcode='42501';end if;
 return a;
end $$;
create function studio_git_draft_private.emit(d uuid,op text,detail jsonb) returns void
language plpgsql security invoker set search_path='' as $$
declare charge integer;n integer;who uuid:=studio_git_collab_private.actor();security_tail boolean:=op='discard';
begin
 charge:=octet_length(jsonb_build_object('actor',who,'action',op,'draft',d,'details',detail)::text);
 update studio_git_draft_private.budget set events=events+1,event_bytes=event_bytes+charge
 where singleton and events<case when security_tail then 4352 else 4096 end
 and event_bytes+charge<=case when security_tail then 1572864 else 1048576 end
 returning events into n;
 if not found then raise exception 'Draft audit capacity' using errcode='54000';end if;
 insert into studio_git_draft_private.events(sequence,draft_id,actor,action,details) values(n,d,who,op,detail);
end $$;
create function studio_git_draft_private.view(d studio_git_draft_private.drafts,is_stale boolean) returns jsonb
language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('draftId',d.id,'repositoryId',d.repository_id,'ref',d.ref,'baseOid',d.base_oid,
  'gitRevision',d.git_revision,'authority',d.authority,'revision',d.revision,'state',d.state,
  'changes',d.changes,'stale',is_stale,'updatedAt',d.updated_at,
  'audit',coalesce((select jsonb_agg(jsonb_build_object('sequence',e.sequence,'action',e.action,'details',e.details,'createdAt',e.created_at) order by e.sequence desc)
   from(select * from studio_git_draft_private.events where draft_id=d.id order by sequence desc limit 16)e),'[]'::jsonb))
$$;
create function studio_git_draft_private.command(op text,input jsonb) returns jsonb
language plpgsql security definer set search_path='' set row_security=on as $$
declare who uuid:=studio_git_collab_private.actor();d studio_git_draft_private.drafts%rowtype;
 repo studio_git_private.repositories%rowtype;rid uuid;did uuid;a jsonb;is_stale boolean;items jsonb;c jsonb;old_c jsonb;
 size integer;result jsonb:='[]';editing boolean:=op not in('list','get');
begin
 if op not in('list','open','get','save','stage','refresh','discard') or jsonb_typeof(input) is distinct from 'object'
 then raise exception 'Invalid draft action' using errcode='22023';end if;
 perform pg_advisory_xact_lock_shared(87125904,1);
 if op='list' then
  perform singleton from studio_git_draft_private.budget where singleton for share;
  if not found then raise exception 'Missing draft budget' using errcode='42501';end if;
  for d in select * from studio_git_draft_private.drafts where actor=who and state='active' order by created_at,id limit 4 loop
   a:=studio_git_collab_private.authority(d.repository_id,who);
   if a is not null and (a->'permissions')?'write' then
    result:=result||jsonb_build_array(jsonb_build_object('draftId',d.id,'repositoryId',d.repository_id,'ref',d.ref,'revision',d.revision,'updatedAt',d.updated_at));
   end if;
  end loop;
  return jsonb_build_object('drafts',result);
 end if;
 if op='open' then
  rid:=(input->>'repositoryId')::uuid;
  if input->>'ref' is null or input->>'ref' !~ '^refs/heads/[A-Za-z0-9][A-Za-z0-9._/-]{0,119}$'
  then raise exception 'Invalid branch' using errcode='22023';end if;
  a:=studio_git_draft_private.access(rid,input->>'ref');
 else
  did:=(input->>'draftId')::uuid;
  select * into d from studio_git_draft_private.drafts where id=did and actor=who and state='active';
  if not found then raise exception 'Draft access denied' using errcode='42501';end if;
  rid:=d.repository_id;
  -- Owner-only discard is a data-removal action and returns no repository/source
  -- information. It remains available after organization or repository revocation.
  if op<>'discard' then a:=studio_git_draft_private.access(rid,d.ref);end if;
 end if;
 if editing then perform singleton from studio_git_draft_private.budget where singleton for update;
 else perform singleton from studio_git_draft_private.budget where singleton for share;end if;
 if not found then raise exception 'Missing draft budget' using errcode='42501';end if;
 if op<>'discard' then
  select * into repo from studio_git_private.repositories where repository_id=rid for share;
  if not found or repo.archived then raise exception 'Draft access denied' using errcode='42501';end if;
 end if;
 if op='open' then
  if repo.revision is distinct from (input->>'gitRevision')::integer or repo.refs->>(input->>'ref') is distinct from input->>'baseOid'
   or a->>'authority' is distinct from input->>'authority' then raise exception 'Draft base changed' using errcode='40001';end if;
  if repo.revision>=128 or (select count(*) from studio_git_draft_private.drafts where actor=who and state='active')>=4
  then raise exception 'Draft capacity' using errcode='54000';end if;
  update studio_git_draft_private.budget set lifetime=lifetime+1,active=active+1 where singleton and lifetime<256 and active<32;
  if not found then raise exception 'Draft capacity' using errcode='54000';end if;
  insert into studio_git_draft_private.drafts(actor,repository_id,ref,base_oid,git_revision,authority)
   values(who,rid,input->>'ref',input->>'baseOid',repo.revision,a->>'authority') returning * into d;
  perform studio_git_draft_private.emit(d.id,'open',jsonb_build_object('ref',d.ref,'baseOid',d.base_oid,'gitRevision',d.git_revision));
 else
  if editing then select * into d from studio_git_draft_private.drafts where id=did and actor=who and state='active' for update;
  else select * into d from studio_git_draft_private.drafts where id=did and actor=who and state='active' for share;end if;
  if not found then raise exception 'Draft access denied' using errcode='42501';end if;
  if editing and d.revision is distinct from (input->>'revision')::integer then raise exception 'Draft version conflict' using errcode='40001';end if;
  if op='discard' then
   update studio_git_draft_private.budget set bytes=bytes-d.bytes,active=active-1 where singleton;
   update studio_git_draft_private.drafts set changes='[]',bytes=0,state='discarded',revision=revision+1,updated_at=clock_timestamp() where id=did;
   perform studio_git_draft_private.emit(d.id,'discard',jsonb_build_object('revision',d.revision+1));
   return jsonb_build_object('discarded',true);
  end if;
  is_stale:=repo.revision<>d.git_revision or a->>'authority'<>d.authority or repo.refs->>d.ref is distinct from d.base_oid;
  if editing then
   if d.revision>=255 or repo.revision>=128 then raise exception 'Draft history capacity' using errcode='54000';end if;
   if op='refresh' then
    if repo.refs->>d.ref is distinct from d.base_oid then raise exception 'Branch changed; explicit recovery required' using errcode='40001';end if;
    update studio_git_draft_private.drafts set git_revision=repo.revision,authority=a->>'authority',
     revision=revision+1,updated_at=clock_timestamp() where id=did returning * into d;
   else
    if is_stale then raise exception 'Draft base changed' using errcode='40001';end if;
    if op='save' then
     items:=input->'changes';
     if not studio_git_draft_private.changes_ok(items) then raise exception 'Invalid draft changes' using errcode='22023';end if;
     for c in select value from jsonb_array_elements(items) loop
      if (c->>'staged')::boolean then
       select value into old_c from jsonb_array_elements(d.changes) where value->>'id'=c->>'id';
       if old_c is null or not(old_c->>'staged')::boolean or (old_c-'staged') is distinct from (c-'staged')
       then raise exception 'Changed content must be staged again' using errcode='42501';end if;
      end if;
     end loop;
    elsif op='stage' then
     if jsonb_typeof(input->'staged') is distinct from 'boolean' or not exists(select from jsonb_array_elements(d.changes) where value->>'id'=input->>'changeId')
     then raise exception 'Invalid staging target' using errcode='22023';end if;
     select coalesce(jsonb_agg(case when value->>'id'=input->>'changeId' then jsonb_set(value,'{staged}',input->'staged') else value end order by ord),'[]'::jsonb)
      into items from jsonb_array_elements(d.changes) with ordinality e(value,ord);
    else raise exception 'Invalid draft action' using errcode='22023';end if;
    size:=case when jsonb_array_length(items)=0 then 0 else octet_length(items::text) end;
    update studio_git_draft_private.budget set bytes=bytes-d.bytes+size where singleton and bytes-d.bytes+size between 0 and 2097152;
    if not found then raise exception 'Draft bytes capacity' using errcode='54000';end if;
    update studio_git_draft_private.drafts set changes=items,bytes=size,revision=revision+1,updated_at=clock_timestamp() where id=did returning * into d;
   end if;
   perform studio_git_draft_private.emit(d.id,op,jsonb_build_object('revision',d.revision,'changes',jsonb_array_length(d.changes),'gitRevision',d.git_revision));
  end if;
 end if;
 is_stale:=repo.revision<>d.git_revision or a->>'authority'<>d.authority or repo.refs->>d.ref is distinct from d.base_oid;
 return jsonb_build_object('draft',studio_git_draft_private.view(d,is_stale),
  'repository',jsonb_build_object('repositoryId',repo.repository_id,'name',repo.name,'archived',repo.archived,'revision',repo.revision,'refs',repo.refs)||a);
end $$;
create function studio_git_draft_private.publish(did uuid,expected integer,new_oid text,b bytea,refs jsonb) returns jsonb
language plpgsql security definer set search_path='' set row_security=on as $$
declare who uuid:=studio_git_collab_private.actor();d studio_git_draft_private.drafts%rowtype;
 repo studio_git_private.repositories%rowtype;a jsonb;outcome jsonb;remaining jsonb;size integer;
begin
 perform pg_advisory_xact_lock_shared(87125904,1);
 select * into d from studio_git_draft_private.drafts where id=did and actor=who and state='active';
 if not found then raise exception 'Draft access denied' using errcode='42501';end if;
 a:=studio_git_draft_private.access(d.repository_id,d.ref);
 perform singleton from studio_git_draft_private.budget where singleton for update;
 if not found then raise exception 'Missing draft budget' using errcode='42501';end if;
 -- Preserve the reviewed native writer order before taking any repository row.
 if (a->>'shared')::boolean then
  perform singleton from studio_git_collab_private.budget where singleton for update;
  if not found then raise exception 'Missing collaboration budget' using errcode='42501';end if;
 end if;
 select * into repo from studio_git_private.repositories where repository_id=d.repository_id for update;
 select * into d from studio_git_draft_private.drafts where id=did and actor=who and state='active' for update;
 if not found or repo.repository_id is null or repo.archived then raise exception 'Draft access denied' using errcode='42501';end if;
 if d.revision is distinct from expected or repo.revision<>d.git_revision or a->>'authority'<>d.authority or repo.refs->>d.ref is distinct from d.base_oid
 then raise exception 'Draft or branch changed' using errcode='40001';end if;
 if d.revision>=255 then raise exception 'Draft history capacity' using errcode='54000';end if;
 if not exists(select from jsonb_array_elements(d.changes) where (value->>'staged')::boolean)
 then raise exception 'No staged changes' using errcode='22023';end if;
 outcome:=studio_git_collab_private.write_bundle(d.repository_id,d.git_revision,d.authority,d.ref,d.base_oid,new_oid,b,refs);
 select coalesce(jsonb_agg(value order by ord),'[]'::jsonb) into remaining
  from jsonb_array_elements(d.changes) with ordinality e(value,ord) where not(value->>'staged')::boolean;
 size:=case when jsonb_array_length(remaining)=0 then 0 else octet_length(remaining::text) end;
 update studio_git_draft_private.budget set bytes=bytes-d.bytes+size where singleton;
 update studio_git_draft_private.drafts set base_oid=new_oid,git_revision=(outcome->>'revision')::integer,
  changes=remaining,bytes=size,revision=revision+1,updated_at=clock_timestamp() where id=did returning * into d;
 perform studio_git_draft_private.emit(did,'commit',jsonb_build_object('revision',d.revision,'gitRevision',d.git_revision,'oid',new_oid,'ref',d.ref));
 select * into repo from studio_git_private.repositories where repository_id=d.repository_id;
 return jsonb_build_object('draft',studio_git_draft_private.view(d,false),'committedOid',new_oid,'gitRevision',d.git_revision,
  'repository',jsonb_build_object('repositoryId',repo.repository_id,'name',repo.name,'archived',repo.archived,'revision',repo.revision,'refs',repo.refs)||a);
end $$;
do $draft_functions$ declare f regprocedure;begin
 for f in select oid::regprocedure from pg_proc where pronamespace='studio_git_draft_private'::regnamespace loop
  execute format('alter function %s owner to studio_git_collab_owner',f);
  execute format('revoke all on function %s from public,studio_git_runtime,studio_git_runtime_backend',f);
 end loop;
end $draft_functions$;
grant execute on function studio_git_draft_private.command(text,jsonb),
 studio_git_draft_private.publish(uuid,integer,text,bytea,jsonb) to studio_git_runtime;
commit;
