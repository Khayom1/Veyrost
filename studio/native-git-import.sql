-- Opt-in private canonical Git bundle imports. No role/login or runtime is enabled.
begin;
set local lock_timeout='2s';
set local statement_timeout='20s';
do $guard$ begin
 if current_database()<>'veyrost_studio' or current_setting('server_version_num')::int<170000
 or to_regnamespace('auth') is not null
 or to_regprocedure('studio_git_collab_private.actor()') is null
 or to_regprocedure('studio_git_private.reserve(uuid,bigint,integer)') is null
 then raise exception 'Reviewed dedicated native collaboration database required';end if;
end $guard$;
create schema studio_git_import_private authorization studio_git_collab_owner;
revoke all on schema studio_git_import_private from public,studio_git_runtime_backend;
grant usage on schema studio_git_import_private to studio_git_runtime;
create table studio_git_import_private.receipts(
 subject_id uuid not null references studio_identity_private.subjects(id) on delete restrict,
 request_id uuid not null,
 repository_id uuid not null unique,
 name text not null check(name=btrim(name) and length(name) between 1 and 60 and name !~ '[[:cntrl:]]'),
 digest text not null check(digest~'^[0-9a-f]{64}$'),
 bundle_bytes integer not null check(bundle_bytes between 32 and 4194304),
 objects integer not null check(objects between 1 and 2048),
 expanded_bytes integer not null check(expanded_bytes between 1 and 16777216),
 refs jsonb not null check(studio_git_private.valid_refs(refs) and octet_length(refs::text)<=4096),
 created_at timestamptz not null default clock_timestamp(),
 primary key(subject_id,request_id),
 foreign key(subject_id,repository_id) references studio_git_private.repositories(owner_id,repository_id) on delete restrict
);
alter table studio_git_import_private.receipts owner to studio_git_collab_owner;
alter table studio_git_import_private.receipts enable row level security;
alter table studio_git_import_private.receipts force row level security;
revoke all on studio_git_import_private.receipts from public,studio_git_runtime,studio_git_runtime_backend;
create policy internal_import on studio_git_import_private.receipts for all to studio_git_collab_owner using(true) with check(true);
create function studio_git_import_private.immutable() returns trigger
language plpgsql security invoker set search_path='' as $immutable$
begin raise exception 'Approved retention process required' using errcode='42501';end $immutable$;
create trigger retained_import before update or delete on studio_git_import_private.receipts
 for each row execute function studio_git_import_private.immutable();
create function studio_git_import_private.shape(r studio_git_import_private.receipts) returns jsonb
language sql stable security invoker set search_path='' as $shape$
 select jsonb_build_object('requestId',(r).request_id,'repositoryId',(r).repository_id,'name',(r).name,
  'digest',(r).digest,'bundleBytes',(r).bundle_bytes,'objects',(r).objects,'expandedBytes',(r).expanded_bytes,
  'refs',(r).refs,'createdAt',(r).created_at)
$shape$;
-- Reuse the unchanged global-then-owner native reservation helper. This grant
-- is only to an existing NOLOGIN definer that already owns native ACL commands
-- and has internal table privileges; runtime/backend receive no helper access.
grant execute on function studio_git_private.reserve(uuid,bigint,integer) to studio_git_collab_owner;
create function studio_git_import_private.command(a text,p jsonb,b bytea default null,f jsonb default null,proof jsonb default null) returns jsonb
language plpgsql security definer set search_path='' set row_security=on as $command$
declare who uuid:=studio_git_collab_private.actor();rid uuid;key uuid;n text;d text;
 saved studio_git_import_private.receipts%rowtype;
begin
 if jsonb_typeof(p) is distinct from 'object' or a is null or a not in ('check','list','create')
 then raise exception 'Invalid import command' using errcode='22023';end if;
 perform pg_advisory_xact_lock_shared(87125904,1);
 if a in ('check','list') then
  if p<>'{}'::jsonb or b is not null or f is not null or proof is not null
  then raise exception 'Invalid import command' using errcode='22023';end if;
  if a='check' then return jsonb_build_object('ready',true);end if;
  perform pg_advisory_xact_lock_shared(87125910,1);
  return jsonb_build_object('imports',coalesce((select jsonb_agg(studio_git_import_private.shape(r) order by r.created_at desc,r.request_id)
   from studio_git_import_private.receipts r where r.subject_id=who),'[]'::jsonb));
 end if;
 if (select count(*) from jsonb_object_keys(p))<>5 or not p ?& array['requestId','expectedSubject','name','digest','confirmation']
  or jsonb_typeof(p->'requestId') is distinct from 'string' or (p->>'requestId')!~'^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
  or jsonb_typeof(p->'expectedSubject') is distinct from 'string' or (p->>'expectedSubject')!~'^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
  or jsonb_typeof(p->'name') is distinct from 'string' or length(p->>'name') not between 1 and 60
  or (p->>'name')<>btrim(p->>'name') or (p->>'name')~'[[:cntrl:]]'
  or jsonb_typeof(p->'digest') is distinct from 'string' or (p->>'digest')!~'^[0-9a-f]{64}$'
  or jsonb_typeof(p->'confirmation') is distinct from 'string' or (p->>'confirmation') is distinct from 'IMPORT PRIVATE '||(p->>'name')
  or b is null or octet_length(b) not between 32 and 4194304 or studio_git_private.valid_refs(f) is not true
  or octet_length(f::text)>4096
 then raise exception 'Invalid import' using errcode='22023';end if;
 if (p->>'expectedSubject')::uuid is distinct from who then raise exception 'Account identity changed' using errcode='42501';end if;
 key:=(p->>'requestId')::uuid;n:=p->>'name';d:=encode(sha256(b),'hex');
 if d is distinct from p->>'digest' then raise exception 'Bundle changed' using errcode='40001';end if;
 if jsonb_typeof(proof) is distinct from 'object' or (select count(*) from jsonb_object_keys(proof))<>2
  or not proof ?& array['objects','expandedBytes']
  or jsonb_typeof(proof->'objects') is distinct from 'number' or (proof->>'objects')!~'^[1-9][0-9]{0,3}$'
  or (proof->>'objects')::integer>2048
  or jsonb_typeof(proof->'expandedBytes') is distinct from 'number' or (proof->>'expandedBytes')!~'^[1-9][0-9]{0,7}$'
  or (proof->>'expandedBytes')::integer>16777216
 then raise exception 'Invalid import verification' using errcode='22023';end if;
 -- Import never acquires this lock while holding a native budget or repo row.
 -- Native creates/writes never wait on the import boundary.
 perform pg_advisory_xact_lock(87125910,1);
 select * into saved from studio_git_import_private.receipts where subject_id=who and request_id=key;
 if found then
  if saved.name<>n or saved.digest<>d or saved.bundle_bytes<>octet_length(b) or saved.refs<>f
   or saved.objects<>(proof->>'objects')::integer or saved.expanded_bytes<>(proof->>'expandedBytes')::integer
  then raise exception 'Import request already used' using errcode='40001';end if;
  return jsonb_build_object('import',studio_git_import_private.shape(saved),'replayed',true);
 end if;
 -- The existing per-owner8/global100 native lifetime repository limits also
 -- bound this immutable one-per-repository receipt ledger.
 perform studio_git_private.reserve(who,octet_length(b),1);
 insert into studio_git_private.repositories(owner_id,name,bundle,refs,digest)
  values(who,n,b,f,d) returning repository_id into rid;
 insert into studio_git_private.audit(owner_id,repository_id,revision,digest,refs)
  values(who,rid,1,d,f);
 insert into studio_git_import_private.receipts(subject_id,request_id,repository_id,name,digest,bundle_bytes,objects,expanded_bytes,refs)
  values(who,key,rid,n,d,octet_length(b),(proof->>'objects')::integer,(proof->>'expandedBytes')::integer,f) returning * into saved;
 return jsonb_build_object('import',studio_git_import_private.shape(saved),'replayed',false);
end $command$;
do $functions$ declare f regprocedure;begin
 for f in select oid::regprocedure from pg_proc where pronamespace='studio_git_import_private'::regnamespace loop
  execute format('alter function %s owner to studio_git_collab_owner',f);
  execute format('revoke all on function %s from public,studio_git_runtime,studio_git_runtime_backend',f);
 end loop;
end $functions$;
grant execute on function studio_git_import_private.command(text,jsonb,bytea,jsonb,jsonb) to studio_git_runtime;
commit;
