import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const pins={
  "studio/cloud-repository-candidate.sql": "44eb859b25e26ba64fa430092b31e97bef1f244f",
  "studio/pages-candidate.sql": "56a50b6356fb4fe270b8b844d6279b0bccf63e0c",
  "studio/resource-reservations.sql": "faa93e8a6e434d12f600ae0d949c55a5e32f17c2"
};
const blobHash=text=>createHash('sha1').update('blob '+Buffer.byteLength(text)+'\0').update(text).digest('hex');
export function composeStandalonePlan(database,sources){
 if(typeof database!=="string"||!/^[a-z][a-z0-9_]{0,62}$/.test(database))throw Error("Invalid dedicated database name");
 if(!Array.isArray(sources)||sources.length!==3)throw Error("Expected three pinned candidates");
 const unwrap=s=>{
  if((s.match(/^begin;$/gm)||[]).length!==1||(s.match(/^commit;$/gm)||[]).length!==1||!/^((?:--[^\n]*\n|\s*\n)*)begin;\n/.test(s)||!/\ncommit;\s*$/.test(s))throw Error("Unexpected transaction envelope");
  return s.replace(/^((?:--[^\n]*\n|\s*\n)*)begin;\n/,"$1").replace(/\ncommit;\s*$/,"\n");
 };
 const once=(s,a,b)=>{if(s.split(a).length!==2)throw Error("Unexpected candidate marker");return s.replace(a,()=>b);};
 let [repository,pages,resources]=sources.map(unwrap);
 if(repository.split("references auth.users(id)").length!==3)throw Error("Unexpected identity foreign keys");
 repository=repository.replaceAll("references auth.users(id)","references studio_identity_private.subjects(id)");
 repository=once(repository,"create role studio_repo_runtime nologin noinherit nobypassrls;","create role studio_repo_runtime nologin noinherit nobypassrls;\ngrant studio_repo_owner to current_user with inherit true, set true;\ngrant studio_repo_runtime to current_user with inherit false, set true;");
 repository=once(repository,"grant usage on schema studio_repo_private to studio_repo_owner, studio_repo_runtime;","grant usage on schema studio_repo_private to studio_repo_owner, studio_repo_runtime;\ngrant create on schema studio_repo_private to studio_repo_owner;");
 pages=once(pages,"create role studio_pages_edge nologin noinherit nobypassrls;","create role studio_pages_edge nologin noinherit nobypassrls;\ngrant studio_pages_reader to current_user with inherit true, set true;\ngrant studio_pages_edge to current_user with inherit false, set true;");
 pages=once(pages,"grant usage on schema studio_repo_private to studio_pages_reader,studio_pages_edge;","grant usage on schema studio_repo_private to studio_pages_reader,studio_pages_edge;\ngrant create on schema studio_repo_private to studio_pages_reader;");
 const prelude=`-- Dedicated empty development database, never the existing Account database.
do $gate$
begin
 if current_database()<>'${database}' or current_setting('server_version_num')::integer<170000
 or exists(select 1 from pg_namespace where nspname in ('auth','studio_identity_private','studio_repo_private'))
 or exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind in ('r','p','v','m','f'))
 or exists(select 1 from pg_roles where rolname in ('anon','authenticated','studio_identity_owner','studio_repo_owner','studio_repo_runtime','studio_pages_reader','studio_pages_edge'))
 then raise exception 'Requires an empty dedicated PostgreSQL 17+ database'; end if;
end $gate$;
set local lock_timeout='3s';
set local statement_timeout='20s';
-- ACL deny targets only. These are not Auth accounts.
create role anon nologin noinherit nobypassrls;
create role authenticated nologin noinherit nobypassrls;
create role studio_identity_owner nologin noinherit nobypassrls;
grant studio_identity_owner to current_user with inherit true, set true;
create schema studio_identity_private;
revoke all on schema studio_identity_private from public,anon,authenticated;
grant usage,create on schema studio_identity_private to studio_identity_owner;
create table studio_identity_private.authority(singleton boolean primary key default true check(singleton),issuer text not null unique check(length(issuer)<=255 and issuer ~ '^https://[a-z0-9.-]+/auth/v1$'));
create table studio_identity_private.subjects(id uuid primary key,issuer text not null references studio_identity_private.authority(issuer) on update restrict on delete restrict,enrolled_at timestamptz not null default clock_timestamp());
alter table studio_identity_private.authority owner to studio_identity_owner;
alter table studio_identity_private.subjects owner to studio_identity_owner;
alter table studio_identity_private.authority enable row level security;
alter table studio_identity_private.authority force row level security;
alter table studio_identity_private.subjects enable row level security;
alter table studio_identity_private.subjects force row level security;
create policy trusted_identity_admin on studio_identity_private.authority for all to studio_identity_owner using(true) with check(true);
create policy trusted_identity_admin on studio_identity_private.subjects for all to studio_identity_owner using(true) with check(true);
revoke all on studio_identity_private.authority,studio_identity_private.subjects from public,anon,authenticated;
revoke create on schema studio_identity_private from studio_identity_owner;
`;
 const postlude=`-- No serving login or enrollment is installed.
revoke create on schema studio_repo_private from studio_repo_owner,studio_pages_reader;
alter table studio_repo_private.global_budget enable row level security;
alter table studio_repo_private.global_budget force row level security;
create policy budget_internal on studio_repo_private.global_budget for all to studio_repo_owner using(true) with check(true);
do $catalog$
begin
 if (select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('studio_identity_private','studio_repo_private') and c.relkind in ('r','p') and c.relrowsecurity and c.relforcerowsecurity)<>16
 or (select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('studio_identity_private','studio_repo_private') and c.relkind in ('r','p'))<>16
 or (select count(*) from pg_roles where rolname in ('studio_identity_owner','studio_repo_owner','studio_repo_runtime','studio_pages_reader','studio_pages_edge') and not(rolsuper or rolbypassrls or rolcreaterole or rolcreatedb or rolreplication or rolcanlogin or rolinherit))<>5
 or pg_has_role('studio_repo_runtime','studio_repo_owner','MEMBER')
 or pg_has_role('studio_repo_runtime','studio_identity_owner','MEMBER')
 or pg_has_role('studio_pages_edge','studio_repo_runtime','MEMBER')
 or has_schema_privilege('anon','studio_repo_private','USAGE')
 or has_schema_privilege('authenticated','studio_repo_private','USAGE')
 or has_schema_privilege('studio_repo_runtime','studio_identity_private','USAGE')
 or has_schema_privilege('studio_repo_owner','studio_repo_private','CREATE')
 or has_schema_privilege('studio_pages_reader','studio_repo_private','CREATE')
 or has_table_privilege('studio_repo_runtime','studio_repo_private.repositories','INSERT')
 or not has_table_privilege('studio_repo_runtime','studio_repo_private.repositories','SELECT')
 or has_table_privilege('studio_pages_edge','studio_repo_private.repositories','SELECT')
 or not has_function_privilege('studio_pages_edge','studio_repo_private.page_file(uuid,text)','EXECUTE')
 or exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace cross join lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where n.nspname='studio_repo_private' and a.grantee=0 and a.privilege_type='EXECUTE')
 then raise exception 'Unexpected Studio security catalog'; end if;
end $catalog$;
-- A subtransaction rolls back every synthetic identity, repository and artifact.
do $fixture$
declare a uuid:='11111111-1111-4111-8111-111111111111'; b uuid:='22222222-2222-4222-8222-222222222222'; u uuid:='33333333-3333-4333-8333-333333333333'; r uuid; h uuid; s uuid;
 w jsonb:='{"name":"Fixture","files":[{"path":"index.html","source":"<h1>Fixture</h1>"}],"active":"index.html"}';
begin
 begin
  insert into studio_identity_private.authority(issuer) values('https://fixture.invalid/auth/v1');
  insert into studio_identity_private.subjects(id,issuer) values(a,'https://fixture.invalid/auth/v1'),(b,'https://fixture.invalid/auth/v1');
  execute 'set local role studio_repo_runtime';
  perform set_config('studio_repo.owner_id',u::text,true);
  begin
   perform studio_repo_private.create_repository('Unknown',w);
   raise exception 'Unregistered owner admitted';
  exception when foreign_key_violation then null; end;
  perform set_config('studio_repo.owner_id',a::text,true);
  select x.repository_id,x.head into strict r,h from studio_repo_private.create_repository('Fixture A',w) x;
  if (select count(*) from studio_repo_private.repositories)<>1 or not exists(select 1 from studio_repo_private.commits where repository_id=r and commit_id=h and content_sha256=encode(sha256(convert_to(workspace::text,'UTF8')),'hex')) then raise exception 'Owner A or commit integrity failure'; end if;
  perform set_config('studio_repo.owner_id',b::text,true);
  if exists(select 1 from studio_repo_private.repositories) or exists(select 1 from studio_repo_private.commits) then raise exception 'Cross-owner read'; end if;
  begin
   perform studio_repo_private.create_branch(r,1,'denied',h);
   raise exception 'Cross-owner write';
  exception when insufficient_privilege then null; end;
  perform studio_repo_private.create_repository('Fixture B',w);
  if (select count(*) from studio_repo_private.repositories)<>1 then raise exception 'Owner B isolation failure'; end if;
  perform set_config('studio_repo.owner_id',a::text,true);
  if (select count(*) from studio_repo_private.repositories)<>1 then raise exception 'Owner A isolation failure'; end if;
  begin
   perform studio_repo_private.reserve_metadata(r,u,'development',u);
   raise exception 'Unattested provider admitted';
  exception when insufficient_privilege then null; end;
  select studio_repo_private.change_site(r,1,0,'publish',h,'main','',true) into s;
  execute 'set local role studio_pages_edge';
  if studio_repo_private.page_file(s,'index.html') is distinct from '<h1>Fixture</h1>' then raise exception 'Artifact retrieval failed'; end if;
  execute 'set local role studio_repo_runtime';
  perform set_config('studio_repo.owner_id',a::text,true);
  perform studio_repo_private.change_site(r,1,1,'unpublish',null,null,null,false);
  execute 'set local role studio_pages_edge';
  if studio_repo_private.page_file(s,'index.html') is not null then raise exception 'Unpublish failed'; end if;
  execute 'reset role';
  raise exception using errcode='ZX001',message='rollback synthetic acceptance';
 exception when sqlstate 'ZX001' then null;
 end;
 if exists(select 1 from studio_identity_private.authority)
 or exists(select 1 from studio_identity_private.subjects)
 or exists(select 1 from studio_repo_private.repositories)
 or exists(select 1 from studio_repo_private.commits)
 or exists(select 1 from studio_repo_private.sites)
 or exists(select 1 from studio_repo_private.deployments)
 or exists(select 1 from studio_repo_private.resource_receipts)
 or exists(select 1 from studio_repo_private.global_budget where source_bytes<>0 or repositories<>0)
 then raise exception 'Fixture escaped rollback'; end if;
end $fixture$;
`;
 return "begin;\n"+prelude+"\n"+repository+"\n"+pages+"\n"+resources+"\n"+postlude+"\ncommit;\n";
}
export function buildStandalonePlan(database){
 const sources=Object.entries(pins).map(([path,pin])=>{
  const text=readFileSync(new URL('../'+path,import.meta.url),'utf8');
  if(blobHash(text)!==pin)throw Error('Review and repin changed source: '+path);
  return text;
 });
 return composeStandalonePlan(database,sources);
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 if(process.argv.length!==3)throw Error('Supply the verified empty dedicated development database name');
 process.stdout.write(buildStandalonePlan(process.argv[2]));
}
