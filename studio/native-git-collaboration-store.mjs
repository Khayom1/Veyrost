import {createHash} from 'node:crypto';
import {gitUuid,GitStoreError,nativeGitIdentity} from './native-git-store.mjs';
import {inspectGitBundle,gitLimits,gitBranch} from './native-git-pack.mjs';
import {requirePostgresTls} from './postgres-transport.mjs';
import {validNativeCollaborationAction} from './native-git-collaboration.mjs';
const denied=()=>new GitStoreError('ACCESS_DENIED');
const errors={'40001':'CONFLICT','23505':'CONFLICT','54000':'CAPACITY','42501':'ACCESS_DENIED','23503':'ACCESS_DENIED','23514':'INVALID_ARGUMENTS','22023':'INVALID_ARGUMENTS','22P02':'INVALID_ARGUMENTS'};
const oid=v=>typeof v==='string'&&/^[0-9a-f]{40}$/.test(v);
const revision=v=>Number.isSafeInteger(v)&&v>=1&&v<=128;
const label=(v,max)=>typeof v==='string'&&v.isWellFormed()&&v.trim().length>0&&v.length<=max&&!/[\x00-\x1f\x7f]/.test(v);
const catalog=String.raw`select
 session_user='studio_git_runtime_backend' and current_user='studio_git_runtime'
 and current_database()='veyrost_studio' and current_setting('server_version_num')::int>=170000 and to_regnamespace('auth') is null
 and (select count(*)=5 and bool_and(not(rolsuper or rolinherit or rolbypassrls or rolcreaterole or rolcreatedb or rolreplication)
  and rolcanlogin=(rolname=session_user)) from pg_roles where rolname in (session_user,current_user,'studio_git_owner','studio_git_collab_owner','studio_collab_owner'))
 and not exists(select from pg_roles r where r.rolname not in(session_user,current_user) and pg_has_role(session_user,r.oid,'MEMBER'))
 and not has_database_privilege(session_user,current_database(),'CREATE')
 and not exists(select from pg_namespace n where n.nspname in ('studio_git_private','studio_git_collab_private','studio_collab_private')
  and (has_schema_privilege(current_user,n.oid,'CREATE') or has_schema_privilege(session_user,n.oid,'CREATE')))
 and (select count(*)=5 and bool_and(c.relrowsecurity and c.relforcerowsecurity and c.relowner='studio_git_owner'::regrole
  and c.relname=any(array['repositories','audit','pull_requests','owner_budget','global_budget']))
  from pg_class c where c.relnamespace='studio_git_private'::regnamespace and c.relkind in('r','p'))
 and (select count(*)=6 and bool_and(c.relrowsecurity and c.relforcerowsecurity and c.relowner='studio_git_collab_owner'::regrole
  and c.relname=any(array['resources','grants','approvals','comments','events','budget']))
  from pg_class c where c.relnamespace='studio_git_collab_private'::regnamespace and c.relkind in('r','p'))
 and (select count(*)=6 and bool_and(c.relrowsecurity and c.relforcerowsecurity and c.relowner='studio_collab_owner'::regrole)
  from pg_class c where c.relnamespace='studio_collab_private'::regnamespace and c.relkind in('r','p'))
 and not exists(select from pg_class c where c.relnamespace in ('studio_git_private'::regnamespace,'studio_git_collab_private'::regnamespace,'studio_collab_private'::regnamespace)
  and c.relkind in('r','p') and
  (has_table_privilege(session_user,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
   or has_any_column_privilege(session_user,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')
   or has_table_privilege(current_user,c.oid,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
   or has_any_column_privilege(current_user,c.oid,'INSERT,UPDATE,REFERENCES')
   or ((c.relnamespace<>'studio_git_private'::regnamespace or c.relname in ('owner_budget','global_budget')) and
    (has_table_privilege(current_user,c.oid,'SELECT') or has_any_column_privilege(current_user,c.oid,'SELECT')))))
 and (select count(*)=6 and bool_and(polroles=array['studio_git_collab_owner'::regrole::oid] and polcmd='*' and polpermissive
  and pg_get_expr(polqual,polrelid)='true' and pg_get_expr(polwithcheck,polrelid)='true')
  from pg_policy where polrelid in(select oid from pg_class where relnamespace='studio_git_collab_private'::regnamespace))
 and (select count(*)=6 and bool_and(polroles=array['studio_collab_owner'::regrole::oid] and polcmd='*' and polpermissive
  and pg_get_expr(polqual,polrelid)='true' and pg_get_expr(polwithcheck,polrelid)='true')
  from pg_policy where polrelid in(select oid from pg_class where relnamespace='studio_collab_private'::regnamespace))
 and (select count(*)=10 from pg_policy where polrelid in(select oid from pg_class where relnamespace='studio_git_private'::regnamespace))
 and (select count(*)=5 and bool_and(polroles=array['studio_git_collab_owner'::regrole::oid] and polcmd='*' and polpermissive
  and pg_get_expr(polqual,polrelid)='true' and pg_get_expr(polwithcheck,polrelid)='true')
  from pg_policy where polname='collaborative_internal' and polrelid in(select oid from pg_class where relnamespace='studio_git_private'::regnamespace))
 and (select count(*)=3 and bool_and(polroles=array['studio_git_owner'::regrole::oid,'studio_git_runtime'::regrole::oid]
  and polcmd='*' and polpermissive
  and regexp_replace(pg_get_expr(polqual,polrelid),'\s','','g')='((owner_id=studio_git_private.owner_id())ANDstudio_git_collab_private.personal_access(repository_id,owner_id))'
  and pg_get_expr(polqual,polrelid)=pg_get_expr(polwithcheck,polrelid))
  from pg_policy where polname='owner_boundary' and polrelid in ('studio_git_private.repositories'::regclass,'studio_git_private.audit'::regclass,'studio_git_private.pull_requests'::regclass))
 and (select count(*)=2 from pg_trigger t where not t.tgisinternal and t.tgenabled='O' and (
  (t.tgrelid='studio_git_private.repositories'::regclass and t.tgname='archived_repository_guard' and t.tgfoid='studio_git_private.guard_archived_repository()'::regprocedure)
  or (t.tgrelid='studio_git_private.pull_requests'::regclass and t.tgname='archived_review_guard' and t.tgfoid='studio_git_private.guard_archived_review()'::regprocedure)))
 and (select bool_and(proowner=case when proname='org_context' then 'studio_collab_owner'::regrole else 'studio_git_collab_owner'::regrole end)
  from pg_proc where pronamespace='studio_git_collab_private'::regnamespace)
 and (select count(*)=6 and bool_and(prosecdef and proconfig @> array['search_path=""','row_security=on'])
  from pg_proc where oid in ('studio_git_collab_private.personal_access(uuid,uuid)'::regprocedure,
   'studio_git_collab_private.org_context(uuid,uuid)'::regprocedure,'studio_git_collab_private.snapshot(uuid)'::regprocedure,
   'studio_git_collab_private.list_repositories()'::regprocedure,'studio_git_collab_private.command(text,jsonb)'::regprocedure,
   'studio_git_collab_private.write_bundle(uuid,integer,text,text,text,text,bytea,jsonb,uuid,text)'::regprocedure))
 and not exists(select from pg_proc p where p.pronamespace in ('studio_git_private'::regnamespace,'studio_git_collab_private'::regnamespace,'studio_collab_private'::regnamespace)
  and has_function_privilege(session_user,p.oid,'EXECUTE'))
 and not exists(select from pg_proc p where p.pronamespace='studio_git_collab_private'::regnamespace and has_function_privilege(current_user,p.oid,'EXECUTE')
  and p.oid not in ('studio_git_collab_private.personal_access(uuid,uuid)'::regprocedure,'studio_git_collab_private.snapshot(uuid)'::regprocedure,
   'studio_git_collab_private.list_repositories()'::regprocedure,'studio_git_collab_private.command(text,jsonb)'::regprocedure,
   'studio_git_collab_private.write_bundle(uuid,integer,text,text,text,text,bytea,jsonb,uuid,text)'::regprocedure))
 and not exists(select from pg_proc p where p.pronamespace='studio_collab_private'::regnamespace and has_function_privilege(current_user,p.oid,'EXECUTE'))
 and not exists(select from pg_proc p cross join lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
  where p.pronamespace in ('studio_git_private'::regnamespace,'studio_git_collab_private'::regnamespace,'studio_collab_private'::regnamespace)
   and a.grantee=0 and a.privilege_type='EXECUTE')
 as safe`;
function snapshot(row,bytes){
 if(!row||!row.access||!Array.isArray(row.access.permissions)||!row.access.permissions.includes('read')||
  !/^(private|acl:[1-9][0-9]{0,2}:org:[0-9]{1,4})$/.test(row.access.authority||''))throw denied();
 const result={repositoryId:row.repository_id,name:row.name,archived:row.archived,revision:row.revision,refs:row.refs,...row.access};
 if(bytes){
  if(!Buffer.isBuffer(row.bundle)||row.bundle.length>gitLimits.bundle||createHash('sha256').update(row.bundle).digest('hex')!==row.digest)throw new GitStoreError('INTEGRITY');
  inspectGitBundle(row.bundle,row.refs);Object.assign(result,{bundle:row.bundle,digest:row.digest});
 }
 return result;
}
// This is a separate adapter. The Account actor is never changed to the
// physical repository custodian; old personal stores are denied shared rows.
export function createNativeGitTransaction({pool,verifyLiveSession}){
 const poolBounded=()=>Number.isSafeInteger(pool?.options?.max)&&pool.options.max>=1&&pool.options.max<=2
  &&Number.isSafeInteger(pool.options.connectionTimeoutMillis)&&pool.options.connectionTimeoutMillis>=1&&pool.options.connectionTimeoutMillis<=5000
  &&Number.isSafeInteger(pool.options.query_timeout)&&pool.options.query_timeout>=1&&pool.options.query_timeout<=6500;
 if(typeof pool?.connect!=='function'||typeof verifyLiveSession!=='function'||!poolBounded())throw Error('Bounded private native collaboration pool required');
 async function tx(session,operation,stillAllowed=()=>true){
  const identity=nativeGitIdentity(session);if(!identity||stillAllowed()!==true||!poolBounded())throw denied();
  const c=await pool.connect();let committed=false,released=false;
  const deadline=performance.now()+8000,verified=[];
  const check=async subject=>{
   const remaining=Math.min(3500,Math.floor(deadline-performance.now()));
   if(remaining<1||!nativeGitIdentity(subject)||stillAllowed()!==true)throw denied();
   let timer;
   try{
    const accepted=await Promise.race([
     Promise.resolve().then(()=>verifyLiveSession(c,subject)),
     new Promise((_,reject)=>{timer=setTimeout(()=>{
      released=true;try{c.release(true)}catch{};reject(denied());
     },remaining)})
    ]);
    if(accepted!==true||!nativeGitIdentity(subject)||stillAllowed()!==true)throw denied();
    verified.push(subject);
   }finally{clearTimeout(timer)}
  };
  try{
   requirePostgresTls(c);await c.query('begin');await c.query('set local role studio_git_runtime');
   await c.query("set local statement_timeout='5s'");await c.query("set local lock_timeout='2s'");await c.query("set local idle_in_transaction_session_timeout='10s'");
   if((await c.query(catalog)).rows[0]?.safe!==true)throw denied();
   await c.query(`select set_config('studio_git.owner_id',$1,true),set_config('studio_repo.owner_id',$1,true),
    set_config('studio_git.session_id',$2,true),set_config('studio_collab.subject_id',$1,true),
    set_config('studio_collab.session_id',$2,true),set_config('studio_collab.expires_at',$3,true),set_config('studio_collab.mfa_at',$4,true)`,
    [identity.ownerId,identity.sessionId,String(identity.expiresAt),String(identity.mfaAt)]);
   await check(identity);
   const output=await operation(c,identity,check);
   await check(identity);
   if(verified.some(subject=>!nativeGitIdentity(subject)))throw denied();
   await c.query('commit');committed=true;return output;
  }catch(error){
   if(!released)try{await c.query('rollback')}catch{}
   if(error instanceof GitStoreError)throw error;
   throw new GitStoreError(errors[error?.code]||'UNAVAILABLE');
  }finally{if(!released)c.release(committed?undefined:true)}
 }
 return tx;
}
// Trusted server-only transaction factory is shared with the optional draft
// adapter; it is never selected by an HTTP action or supplied by a client.
export function createCollaborativeNativeGitStore({pool,verifyLiveSession}){
 const tx=createNativeGitTransaction({pool,verifyLiveSession});
 async function read(c,id,bytes=true){
  if(!gitUuid(id))throw denied();
  const cols=bytes?'*':'repository_id,name,archived,revision,refs,access';
  return snapshot((await c.query('select '+cols+' from studio_git_collab_private.snapshot($1)',[id])).rows[0],bytes);
 }
 async function cmd(c,action,input){
  const out=(await c.query('select studio_git_collab_private.command($1,$2::jsonb) as result',[action,JSON.stringify(input)])).rows[0]?.result;
  if(!out||typeof out!=='object'||JSON.stringify(out).length>524288)throw new GitStoreError('INTEGRITY');
  return out;
 }
 async function proveReviewers(c,actor,proofs,check){
  if(!Array.isArray(proofs)||proofs.length>8)throw new GitStoreError('INTEGRITY');
  try{
   for(const reviewer of proofs){
    if(!nativeGitIdentity(reviewer))throw denied();
    // Only the Account verifier's binding is switched to the actual persisted
    // reviewer. SQL authorization GUCs remain the current merger throughout.
    await c.query("select set_config('studio_repo.owner_id',$1,true)",[reviewer.ownerId]);
    await check(reviewer);
   }
  }catch(error){try{await c.query("select set_config('studio_repo.owner_id',$1,true)",[actor.ownerId])}catch{};throw error;}
  await c.query("select set_config('studio_repo.owner_id',$1,true)",[actor.ownerId]);
 }
 return Object.freeze({
  async list(session,query=''){
   if(typeof query!=='string'||!query.isWellFormed()||query.length>60||/[\x00-\x1f\x7f]/.test(query))throw new GitStoreError('INVALID_ARGUMENTS');
   const needle=query.normalize('NFKC').toLowerCase().trim();
   return tx(session,async c=>{
    const out=(await c.query('select studio_git_collab_private.list_repositories() as result')).rows[0].result;
    if(!Array.isArray(out)||out.length>100)throw new GitStoreError('INTEGRITY');
    return out.filter(v=>v.name.normalize('NFKC').toLowerCase().includes(needle));
   });
  },
  get:(session,id)=>tx(session,c=>read(c,id)),
  async create(session,name,value){
   if(!label(name,60))throw new GitStoreError('INVALID_ARGUMENTS');inspectGitBundle(value.bundle,value.refs);
   return tx(session,async c=>({repositoryId:(await c.query('select studio_git_private.create_repository($1,$2,$3::jsonb) as id',[name,value.bundle,JSON.stringify(value.refs)])).rows[0].id,revision:1}));
  },
  async commit(session,id,expected,value,stillAllowed){
   if(!gitUuid(id)||!revision(expected))throw denied();inspectGitBundle(value.bundle,value.refs);
   return tx(session,async c=>{
    const v=value.command;
    const out=(await c.query('select studio_git_collab_private.write_bundle($1,$2,$3,$4,$5,$6,$7,$8::jsonb) as result',
     [id,expected,value.authority??'private',v.ref,v.old,v.next,value.bundle,JSON.stringify(value.refs)])).rows[0].result;
    return out.revision;
   },stillAllowed);
  },
  async listPulls(session,id){
   return tx(session,async c=>({repository:await read(c,id,false),...await cmd(c,'pulls',{repositoryId:id})}));
  },
  async getPull(session,id,pullId,cursor=null){
   if(!gitUuid(pullId)||(cursor!==null&&!gitUuid(cursor)))throw denied();
   return tx(session,async c=>({repository:await read(c,id),...await cmd(c,'pull',{repositoryId:id,pullId,cursor})}));
  },
  async openPull(session,id,expected,ref,title,stillAllowed,authority='private'){
   if(!gitUuid(id)||!revision(expected)||!gitBranch(ref)||ref==='refs/heads/main'||!label(title,120))throw new GitStoreError('INVALID_ARGUMENTS');
   return tx(session,c=>cmd(c,'pullOpen',{repositoryId:id,revision:expected,sourceRef:ref,title,authority}),stillAllowed);
  },
  async approvePull(session,id,pullId,sourceOid,targetOid,stillAllowed,pin){
   if(!gitUuid(id)||!gitUuid(pullId)||!oid(sourceOid)||!oid(targetOid))throw new GitStoreError('INVALID_ARGUMENTS');
   return tx(session,async c=>{
    const current=pin||await read(c,id,false);
    if(!pin&&current.shared)throw denied();
    return cmd(c,'pullApprove',{repositoryId:id,pullId,sourceOid,targetOid,revision:current.revision,authority:current.authority});
   },stillAllowed);
  },
  async closePull(session,id,pullId,stillAllowed){
   if(!gitUuid(id)||!gitUuid(pullId))throw denied();
   return tx(session,c=>cmd(c,'pullClose',{repositoryId:id,pullId}),stillAllowed);
  },
  async mergePull(session,id,pullId,expected,sourceOid,targetOid,value,stillAllowed){
   if(!gitUuid(id)||!gitUuid(pullId)||!revision(expected)||!oid(sourceOid)||!oid(targetOid))throw denied();inspectGitBundle(value.bundle,value.refs);
   return tx(session,async(c,actor,check)=>{
    const out=(await c.query('select studio_git_collab_private.write_bundle($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10) as result',
     [id,expected,value.authority??'private','refs/heads/main',targetOid,value.refs['refs/heads/main'],value.bundle,JSON.stringify(value.refs),pullId,sourceOid])).rows[0].result;
    await proveReviewers(c,actor,out.proofs,check);
    return {revision:out.revision,mergedOid:out.mergedOid};
   },stillAllowed);
  },
  async editRepository(session,id,expected,operation,name,stillAllowed){
   if(!gitUuid(id)||!revision(expected)||!['rename','archive','unarchive'].includes(operation)||
    (operation==='rename'?!label(name,60):name!==null))throw new GitStoreError('INVALID_ARGUMENTS');
   return tx(session,c=>cmd(c,'repositoryEdit',{repositoryId:id,revision:expected,operation,name}),stillAllowed);
  },
  async collaborate(session,data,stillAllowed){
   if(!validNativeCollaborationAction(data))throw new GitStoreError('INVALID_ARGUMENTS');
   const {action,...input}=data;return tx(session,c=>cmd(c,action,input),stillAllowed);
  }
 });
}
