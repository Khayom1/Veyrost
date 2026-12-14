import {createHash} from 'node:crypto';
import {gitUuid,GitStoreError,nativeGitIdentity} from './native-git-store.mjs';
import {gitRefs,inspectGitBundle,gitLimits} from './native-git-pack.mjs';
import {requirePostgresTls} from './postgres-transport.mjs';
export const publicGitNamespace=v=>typeof v==='string'&&/^[a-z][a-z0-9-]{1,30}[a-z0-9]$/.test(v);
export const publicGitSlug=v=>typeof v==='string'&&/^[a-z][a-z0-9-]{1,46}[a-z0-9]$/.test(v);
const exact=(v,keys)=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const text=(v,min,max,multi=false)=>typeof v==='string'&&v.isWellFormed()&&v.length>=min&&v.length<=max&&
 (min===0||v.trim().length>0)&&!(multi?/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/:/[\x00-\x1f\x7f]/).test(v);
const revision=(v,min=1,max=65)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const authority=v=>typeof v==='string'&&/^(private|acl:[1-9][0-9]{0,2}:org:[0-9]{1,4})$/.test(v);
const digest=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
export function validPublicationAction(v){
 if(!v||typeof v!=='object')return false;
 switch(v.action){
  case 'list':return exact(v,['action']);
  case 'status':case 'prepare':return exact(v,['action','repositoryId'])&&gitUuid(v.repositoryId);
  case 'publish':return exact(v,['action','repositoryId','revision','authority','digest','namespace','slug','title','publicationRevision','confirmation'])&&
   gitUuid(v.repositoryId)&&revision(v.revision,1,128)&&authority(v.authority)&&digest(v.digest)&&
   publicGitNamespace(v.namespace)&&publicGitSlug(v.slug)&&text(v.title,1,80)&&revision(v.publicationRevision,0,64)&&
   v.confirmation==='PUBLISH ALL HISTORY '+v.namespace+'/'+v.slug;
  case 'withdraw':return exact(v,['action','publicationId','revision'])&&gitUuid(v.publicationId)&&revision(v.revision);
  case 'reports':return exact(v,['action','publicationId'])&&gitUuid(v.publicationId);
  case 'reportReviewed':return exact(v,['action','publicationId','revision','reportId'])&&gitUuid(v.publicationId)&&revision(v.revision)&&gitUuid(v.reportId);
  default:return false;
 }
}
export function validPublicGitReport(v){
 return exact(v,['requestId','reason','message'])&&gitUuid(v.requestId)&&
  ['security','malware','copyright','abuse','other'].includes(v.reason)&&text(v.message,1,512,true);
}
export function validPublicGitMetadata(v){
 return exact(v,['publicationId','snapshotId','revision','namespace','slug','title','digest','publishedAt'])&&
  gitUuid(v.publicationId)&&gitUuid(v.snapshotId)&&revision(v.revision)&&publicGitNamespace(v.namespace)&&publicGitSlug(v.slug)&&
  text(v.title,1,80)&&digest(v.digest)&&typeof v.publishedAt==='string'&&v.publishedAt.length<=40&&Number.isFinite(Date.parse(v.publishedAt));
}
const codes={'40001':'CONFLICT','23505':'CONFLICT','54000':'CAPACITY','42501':'ACCESS_DENIED','23503':'ACCESS_DENIED','23514':'INVALID_ARGUMENTS','22023':'INVALID_ARGUMENTS','22P02':'INVALID_ARGUMENTS'};
const privateCatalog="select\n session_user='studio_git_runtime_backend' and current_user='studio_git_runtime'\n and current_database()='veyrost_studio' and current_setting('server_version_num')::int>=170000 and to_regnamespace('auth') is null\n and (select count(*)=5 and bool_and(not(rolsuper or rolinherit or rolbypassrls or rolcreaterole or rolcreatedb or rolreplication)\n  and rolcanlogin=(rolname=session_user)) from pg_roles where rolname in (session_user,current_user,'studio_git_owner','studio_git_collab_owner','studio_collab_owner'))\n and not exists(select from pg_roles r where r.rolname not in(session_user,current_user) and pg_has_role(session_user,r.oid,'MEMBER'))\n and not has_database_privilege(session_user,current_database(),'CREATE')\n and not exists(select from pg_namespace n where n.nspname in ('studio_git_private','studio_git_collab_private','studio_collab_private')\n  and (has_schema_privilege(current_user,n.oid,'CREATE') or has_schema_privilege(session_user,n.oid,'CREATE')))\n and (select count(*)=5 and bool_and(c.relrowsecurity and c.relforcerowsecurity and c.relowner='studio_git_owner'::regrole\n  and c.relname=any(array['repositories','audit','pull_requests','owner_budget','global_budget']))\n  from pg_class c where c.relnamespace='studio_git_private'::regnamespace and c.relkind in('r','p'))\n and (select count(*)=6 and bool_and(c.relrowsecurity and c.relforcerowsecurity and c.relowner='studio_git_collab_owner'::regrole\n  and c.relname=any(array['resources','grants','approvals','comments','events','budget']))\n  from pg_class c where c.relnamespace='studio_git_collab_private'::regnamespace and c.relkind in('r','p'))\n and (select count(*)=6 and bool_and(c.relrowsecurity and c.relforcerowsecurity and c.relowner='studio_collab_owner'::regrole)\n  from pg_class c where c.relnamespace='studio_collab_private'::regnamespace and c.relkind in('r','p'))\n and not exists(select from pg_class c where c.relnamespace in ('studio_git_private'::regnamespace,'studio_git_collab_private'::regnamespace,'studio_collab_private'::regnamespace)\n  and c.relkind in('r','p') and\n  (has_table_privilege(session_user,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')\n   or has_any_column_privilege(session_user,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')\n   or has_table_privilege(current_user,c.oid,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')\n   or has_any_column_privilege(current_user,c.oid,'INSERT,UPDATE,REFERENCES')\n   or ((c.relnamespace<>'studio_git_private'::regnamespace or c.relname in ('owner_budget','global_budget')) and\n    (has_table_privilege(current_user,c.oid,'SELECT') or has_any_column_privilege(current_user,c.oid,'SELECT')))))\n and (select count(*)=6 and bool_and(polroles=array['studio_git_collab_owner'::regrole::oid] and polcmd='*' and polpermissive\n  and pg_get_expr(polqual,polrelid)='true' and pg_get_expr(polwithcheck,polrelid)='true')\n  from pg_policy where polrelid in(select oid from pg_class where relnamespace='studio_git_collab_private'::regnamespace))\n and (select count(*)=6 and bool_and(polroles=array['studio_collab_owner'::regrole::oid] and polcmd='*' and polpermissive\n  and pg_get_expr(polqual,polrelid)='true' and pg_get_expr(polwithcheck,polrelid)='true')\n  from pg_policy where polrelid in(select oid from pg_class where relnamespace='studio_collab_private'::regnamespace))\n and (select count(*)=10 from pg_policy where polrelid in(select oid from pg_class where relnamespace='studio_git_private'::regnamespace))\n and (select count(*)=5 and bool_and(polroles=array['studio_git_collab_owner'::regrole::oid] and polcmd='*' and polpermissive\n  and pg_get_expr(polqual,polrelid)='true' and pg_get_expr(polwithcheck,polrelid)='true')\n  from pg_policy where polname='collaborative_internal' and polrelid in(select oid from pg_class where relnamespace='studio_git_private'::regnamespace))\n and (select count(*)=3 and bool_and(polroles=array['studio_git_owner'::regrole::oid,'studio_git_runtime'::regrole::oid]\n  and polcmd='*' and polpermissive\n  and regexp_replace(pg_get_expr(polqual,polrelid),'\\s','','g')='((owner_id=studio_git_private.owner_id())ANDstudio_git_collab_private.personal_access(repository_id,owner_id))'\n  and pg_get_expr(polqual,polrelid)=pg_get_expr(polwithcheck,polrelid))\n  from pg_policy where polname='owner_boundary' and polrelid in ('studio_git_private.repositories'::regclass,'studio_git_private.audit'::regclass,'studio_git_private.pull_requests'::regclass))\n and (select count(*)=2 from pg_trigger t where not t.tgisinternal and t.tgenabled='O' and (\n  (t.tgrelid='studio_git_private.repositories'::regclass and t.tgname='archived_repository_guard' and t.tgfoid='studio_git_private.guard_archived_repository()'::regprocedure)\n  or (t.tgrelid='studio_git_private.pull_requests'::regclass and t.tgname='archived_review_guard' and t.tgfoid='studio_git_private.guard_archived_review()'::regprocedure)))\n and (select bool_and(proowner=case when proname='org_context' then 'studio_collab_owner'::regrole else 'studio_git_collab_owner'::regrole end)\n  from pg_proc where pronamespace='studio_git_collab_private'::regnamespace)\n and (select count(*)=6 and bool_and(prosecdef and proconfig @> array['search_path=\"\"','row_security=on'])\n  from pg_proc where oid in ('studio_git_collab_private.personal_access(uuid,uuid)'::regprocedure,\n   'studio_git_collab_private.org_context(uuid,uuid)'::regprocedure,'studio_git_collab_private.snapshot(uuid)'::regprocedure,\n   'studio_git_collab_private.list_repositories()'::regprocedure,'studio_git_collab_private.command(text,jsonb)'::regprocedure,\n   'studio_git_collab_private.write_bundle(uuid,integer,text,text,text,text,bytea,jsonb,uuid,text)'::regprocedure))\n and not exists(select from pg_proc p where p.pronamespace in ('studio_git_private'::regnamespace,'studio_git_collab_private'::regnamespace,'studio_collab_private'::regnamespace)\n  and has_function_privilege(session_user,p.oid,'EXECUTE'))\n and not exists(select from pg_proc p where p.pronamespace='studio_git_collab_private'::regnamespace and has_function_privilege(current_user,p.oid,'EXECUTE')\n  and p.oid not in ('studio_git_collab_private.personal_access(uuid,uuid)'::regprocedure,'studio_git_collab_private.snapshot(uuid)'::regprocedure,\n   'studio_git_collab_private.list_repositories()'::regprocedure,'studio_git_collab_private.command(text,jsonb)'::regprocedure,\n   'studio_git_collab_private.write_bundle(uuid,integer,text,text,text,text,bytea,jsonb,uuid,text)'::regprocedure))\n and not exists(select from pg_proc p where p.pronamespace='studio_collab_private'::regnamespace and has_function_privilege(current_user,p.oid,'EXECUTE'))\n and not exists(select from pg_proc p cross join lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a\n  where p.pronamespace in ('studio_git_private'::regnamespace,'studio_git_collab_private'::regnamespace,'studio_collab_private'::regnamespace)\n   and a.grantee=0 and a.privilege_type='EXECUTE')\n and (select count(*)=3 and bool_and(not(rolsuper or rolinherit or rolbypassrls or rolcreaterole or rolcreatedb or rolreplication)\n  and (rolname='studio_git_public_reader_backend' or not rolcanlogin))\n  from pg_roles where rolname in ('studio_git_public_owner','studio_git_public_reader','studio_git_public_reader_backend'))\n and (select rolconnlimit=2 from pg_roles where rolname='studio_git_public_reader_backend')\n and not exists(select from pg_roles r where r.rolname not in ('studio_git_public_reader_backend','studio_git_public_reader')\n  and pg_has_role('studio_git_public_reader_backend',r.oid,'MEMBER'))\n and not exists(select from pg_namespace n where n.nspname in ('studio_git_private','studio_git_collab_private','studio_identity_private','studio_collab_private','studio_profile_private')\n  and (has_schema_privilege('studio_git_public_reader',n.oid,'USAGE,CREATE') or has_schema_privilege('studio_git_public_reader_backend',n.oid,'USAGE,CREATE')))\n and not has_database_privilege('studio_git_public_reader_backend',current_database(),'CREATE')\n and not has_schema_privilege(current_user,'studio_git_public_private','CREATE')\n and not has_schema_privilege(session_user,'studio_git_public_private','CREATE')\n and (select count(*)=5 and bool_and(c.relrowsecurity and c.relforcerowsecurity and c.relowner='studio_git_public_owner'::regrole\n  and c.relname=any(array['namespaces','publications','snapshots','events','reports']))\n  from pg_class c where c.relnamespace='studio_git_public_private'::regnamespace and c.relkind in ('r','p'))\n and not exists(select from pg_class c where c.relnamespace='studio_git_public_private'::regnamespace and c.relkind in ('r','p') and\n  (has_table_privilege(session_user,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')\n   or has_any_column_privilege(session_user,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')\n   or has_table_privilege(current_user,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')\n   or has_any_column_privilege(current_user,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')))\n and (select count(*)=5 and bool_and(cardinality(polroles)=2 and polroles @> array['studio_git_public_owner'::regrole::oid,'studio_git_collab_owner'::regrole::oid]\n  and polcmd='*' and polpermissive and pg_get_expr(polqual,polrelid)='true' and pg_get_expr(polwithcheck,polrelid)='true')\n  from pg_policy where polrelid in (select oid from pg_class where relnamespace='studio_git_public_private'::regnamespace))\n and (select count(*)=5 from pg_trigger where not tgisinternal and tgenabled='O'\n  and tgfoid='studio_git_public_private.immutable()'::regprocedure\n  and tgrelid in(select oid from pg_class where relnamespace='studio_git_public_private'::regnamespace and relkind in ('r','p')))\n and (select count(*)=6 and bool_and(prosecdef and proconfig @> array['search_path=\"\"','row_security=on']\n  and proowner=case when proname in ('publisher_name','alias_allowed') then 'studio_collab_owner'::regrole\n   when proname='command' then 'studio_git_collab_owner'::regrole else 'studio_git_public_owner'::regrole end)\n  from pg_proc where oid in ('studio_git_public_private.command(text,jsonb)'::regprocedure,\n   'studio_git_public_private.publisher_name(uuid)'::regprocedure,'studio_git_public_private.alias_allowed(text,uuid)'::regprocedure,\n   'studio_git_public_private.public_lookup(text,text)'::regprocedure,'studio_git_public_private.public_search(text,text)'::regprocedure,\n   'studio_git_public_private.public_report(text,text,jsonb)'::regprocedure))\n and not exists(select from pg_proc p where p.pronamespace='studio_git_public_private'::regnamespace and\n  (has_function_privilege(session_user,p.oid,'EXECUTE') or\n   (has_function_privilege(current_user,p.oid,'EXECUTE') and p.proname<>all(\n    case when current_user='studio_git_public_reader' then array['public_lookup','public_search','public_report'] else array['command'] end))))\n and not exists(select from pg_proc p cross join lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a\n  where p.pronamespace='studio_git_public_private'::regnamespace and a.grantee=0 and a.privilege_type='EXECUTE')\n\n as safe";
const readerCatalog="select session_user='studio_git_public_reader_backend' and current_user='studio_git_public_reader'\n and current_database()='veyrost_studio' and current_setting('server_version_num')::int>=170000 and to_regnamespace('auth') is null\n and (select rolcanlogin from pg_roles where rolname=session_user)\n and (select count(*)=1 and bool_and(not admin_option and not inherit_option and set_option)\n  from pg_auth_members where member=session_user::regrole and roleid=current_user::regrole)\n\n and (select count(*)=3 and bool_and(not(rolsuper or rolinherit or rolbypassrls or rolcreaterole or rolcreatedb or rolreplication)\n  and (rolname='studio_git_public_reader_backend' or not rolcanlogin))\n  from pg_roles where rolname in ('studio_git_public_owner','studio_git_public_reader','studio_git_public_reader_backend'))\n and (select rolconnlimit=2 from pg_roles where rolname='studio_git_public_reader_backend')\n and not exists(select from pg_roles r where r.rolname not in ('studio_git_public_reader_backend','studio_git_public_reader')\n  and pg_has_role('studio_git_public_reader_backend',r.oid,'MEMBER'))\n and not exists(select from pg_namespace n where n.nspname in ('studio_git_private','studio_git_collab_private','studio_identity_private','studio_collab_private','studio_profile_private')\n  and (has_schema_privilege('studio_git_public_reader',n.oid,'USAGE,CREATE') or has_schema_privilege('studio_git_public_reader_backend',n.oid,'USAGE,CREATE')))\n and not has_database_privilege('studio_git_public_reader_backend',current_database(),'CREATE')\n and not has_schema_privilege(current_user,'studio_git_public_private','CREATE')\n and not has_schema_privilege(session_user,'studio_git_public_private','CREATE')\n and (select count(*)=5 and bool_and(c.relrowsecurity and c.relforcerowsecurity and c.relowner='studio_git_public_owner'::regrole\n  and c.relname=any(array['namespaces','publications','snapshots','events','reports']))\n  from pg_class c where c.relnamespace='studio_git_public_private'::regnamespace and c.relkind in ('r','p'))\n and not exists(select from pg_class c where c.relnamespace='studio_git_public_private'::regnamespace and c.relkind in ('r','p') and\n  (has_table_privilege(session_user,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')\n   or has_any_column_privilege(session_user,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')\n   or has_table_privilege(current_user,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')\n   or has_any_column_privilege(current_user,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')))\n and (select count(*)=5 and bool_and(cardinality(polroles)=2 and polroles @> array['studio_git_public_owner'::regrole::oid,'studio_git_collab_owner'::regrole::oid]\n  and polcmd='*' and polpermissive and pg_get_expr(polqual,polrelid)='true' and pg_get_expr(polwithcheck,polrelid)='true')\n  from pg_policy where polrelid in (select oid from pg_class where relnamespace='studio_git_public_private'::regnamespace))\n and (select count(*)=5 from pg_trigger where not tgisinternal and tgenabled='O'\n  and tgfoid='studio_git_public_private.immutable()'::regprocedure\n  and tgrelid in(select oid from pg_class where relnamespace='studio_git_public_private'::regnamespace and relkind in ('r','p')))\n and (select count(*)=6 and bool_and(prosecdef and proconfig @> array['search_path=\"\"','row_security=on']\n  and proowner=case when proname in ('publisher_name','alias_allowed') then 'studio_collab_owner'::regrole\n   when proname='command' then 'studio_git_collab_owner'::regrole else 'studio_git_public_owner'::regrole end)\n  from pg_proc where oid in ('studio_git_public_private.command(text,jsonb)'::regprocedure,\n   'studio_git_public_private.publisher_name(uuid)'::regprocedure,'studio_git_public_private.alias_allowed(text,uuid)'::regprocedure,\n   'studio_git_public_private.public_lookup(text,text)'::regprocedure,'studio_git_public_private.public_search(text,text)'::regprocedure,\n   'studio_git_public_private.public_report(text,text,jsonb)'::regprocedure))\n and not exists(select from pg_proc p where p.pronamespace='studio_git_public_private'::regnamespace and\n  (has_function_privilege(session_user,p.oid,'EXECUTE') or\n   (has_function_privilege(current_user,p.oid,'EXECUTE') and p.proname<>all(\n    case when current_user='studio_git_public_reader' then array['public_lookup','public_search','public_report'] else array['command'] end))))\n and not exists(select from pg_proc p cross join lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a\n  where p.pronamespace='studio_git_public_private'::regnamespace and a.grantee=0 and a.privilege_type='EXECUTE')\n\n as safe";

const boundedPool=pool=>typeof pool?.connect==='function'&&Number.isSafeInteger(pool?.options?.max)&&pool.options.max>=1&&pool.options.max<=2&&
 Number.isSafeInteger(pool.options.connectionTimeoutMillis)&&pool.options.connectionTimeoutMillis>=1&&pool.options.connectionTimeoutMillis<=5000&&
 Number.isSafeInteger(pool.options.query_timeout)&&pool.options.query_timeout>=1&&pool.options.query_timeout<=6500;
async function limited(fn,ms){
 let timer;try{return await Promise.race([Promise.resolve().then(fn),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new GitStoreError('UNAVAILABLE')),ms)})])}
 finally{clearTimeout(timer)}
}
function makeTransaction(pool,verifyLiveSession,reader=false){
 if(!boundedPool(pool)||(!reader&&typeof verifyLiveSession!=='function'))throw Error('Bounded separate public Git pools required');
 async function acquire(){
  let expired=false,connection;
  const pending=Promise.resolve().then(()=>pool.connect()).then(c=>{connection=c;if(expired)c.release(true);return c});
  try{return await limited(()=>pending,5000)}
  catch(error){expired=true;if(connection)connection.release(true);throw error instanceof GitStoreError?error:new GitStoreError('UNAVAILABLE')}
 }
 return async(session,operation,stillAllowed=()=>true)=>{
  const identity=reader?null:nativeGitIdentity(session),deadline=performance.now()+8000;
  const allowed=()=>performance.now()<deadline&&stillAllowed()===true&&(reader||!!nativeGitIdentity(identity));
  if(!boundedPool(pool)||!allowed())throw new GitStoreError('ACCESS_DENIED');
  const c=await acquire();let committed=false;
  const proof=()=>limited(()=>verifyLiveSession(c,identity),Math.min(3500,Math.max(1,deadline-performance.now())));
  try{
   requirePostgresTls(c);await c.query('begin');await c.query('set local role '+(reader?'studio_git_public_reader':'studio_git_runtime'));
   await c.query("set local statement_timeout='5s'");await c.query("set local lock_timeout='2s'");await c.query("set local idle_in_transaction_session_timeout='10s'");
   if((await c.query(reader?readerCatalog:privateCatalog)).rows[0]?.safe!==true)throw new GitStoreError('ACCESS_DENIED');
   if(!reader){
    await c.query("select set_config('studio_git.owner_id',$1,true),set_config('studio_repo.owner_id',$1,true),set_config('studio_git.session_id',$2,true),set_config('studio_collab.subject_id',$1,true),set_config('studio_collab.session_id',$2,true),set_config('studio_collab.expires_at',$3,true),set_config('studio_collab.mfa_at',$4,true)",
     [identity.ownerId,identity.sessionId,String(identity.expiresAt),String(identity.mfaAt)]);
    if(await proof()!==true||!allowed())throw new GitStoreError('ACCESS_DENIED');
   }
   const result=await operation(c);
   if(!allowed()||(!reader&&await proof()!==true)||!allowed())throw new GitStoreError('ACCESS_DENIED');
   await c.query('commit');committed=true;return result;
  }catch(error){
   try{await c.query('rollback')}catch{}
   if(error instanceof GitStoreError)throw error;
   throw new GitStoreError(codes[error?.code]||'UNAVAILABLE');
  }finally{c.release(committed?undefined:true)}
 };
}
export function createGitPublicationStore({pool,verifyLiveSession}){
 const tx=makeTransaction(pool,verifyLiveSession);
 async function command(session,data,scan,stillAllowed){
  if(!validPublicationAction(data)||data.action==='prepare'||(data.action==='publish'&&!scan))throw new GitStoreError('INVALID_ARGUMENTS');
  return tx(session,async c=>{
   const {action,...p}=data;if(scan)p.scan=scan;
   const value=(await c.query('select studio_git_public_private.command($1,$2::jsonb) as result',[action,JSON.stringify(p)])).rows[0]?.result;
   if(!value||typeof value!=='object'||Buffer.byteLength(JSON.stringify(value))>131072)throw new GitStoreError('INTEGRITY');
   return value;
  },stillAllowed);
 }
 return Object.freeze({
  run:(session,data,stillAllowed)=>{if(data?.action==='publish')throw new GitStoreError('INVALID_ARGUMENTS');return command(session,data,null,stillAllowed)},
  publish:(session,data,scan,stillAllowed)=>command(session,data,scan,stillAllowed)
 });
}
export function createPublicGitReader({pool}){
 const tx=makeTransaction(pool,null,true);
 return Object.freeze({
  async lookup(namespace,slug,stillAllowed){
   if(!publicGitNamespace(namespace)||!publicGitSlug(slug))throw new GitStoreError('INVALID_ARGUMENTS');
   return tx(null,async c=>{
    const rows=(await c.query('select * from studio_git_public_private.public_lookup($1,$2)',[namespace,slug])).rows;
    if(rows.length>1)throw new GitStoreError('INTEGRITY');
    if(!rows.length)return null;
    const row=rows[0];
    if(!validPublicGitMetadata(row.metadata)||row.metadata.namespace!==namespace||row.metadata.slug!==slug||!gitRefs(row.refs)||
     !Buffer.isBuffer(row.bundle)||row.bundle.length>gitLimits.bundle||createHash('sha256').update(row.bundle).digest('hex')!==row.metadata.digest)
     throw new GitStoreError('INTEGRITY');
    inspectGitBundle(row.bundle,row.refs);
    return {metadata:row.metadata,bundle:row.bundle,refs:row.refs,repositoryId:row.metadata.publicationId,revision:row.metadata.revision};
   },stillAllowed);
  },
  async search(query,after,stillAllowed){
   if(!text(query,0,80)||typeof after!=='string'||(after!==''&&(!publicGitNamespace(after.split('/')[0])||!publicGitSlug(after.split('/')[1])||after.split('/').length!==2)))
    throw new GitStoreError('INVALID_ARGUMENTS');
   return tx(null,async c=>{
    const value=(await c.query('select studio_git_public_private.public_search($1,$2) as result',[query,after])).rows[0]?.result;
    if(!exact(value,['repositories'])||!Array.isArray(value.repositories)||value.repositories.length>11||!value.repositories.every(validPublicGitMetadata))
     throw new GitStoreError('INTEGRITY');
    return value;
   },stillAllowed);
  },
  async report(namespace,slug,data,stillAllowed){
   if(!publicGitNamespace(namespace)||!publicGitSlug(slug)||!validPublicGitReport(data))throw new GitStoreError('INVALID_ARGUMENTS');
   return tx(null,async c=>{
    const value=(await c.query('select studio_git_public_private.public_report($1,$2,$3::jsonb) as result',[namespace,slug,JSON.stringify(data)])).rows[0]?.result;
    if(!exact(value,['accepted'])||value.accepted!==true)throw new GitStoreError('INTEGRITY');
    return value;
   },stillAllowed);
  }
 });
}
