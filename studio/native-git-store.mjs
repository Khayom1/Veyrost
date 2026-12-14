import {createHash} from 'node:crypto';
import {cloudIdentity} from './cloud-repository-store.mjs';
import {inspectGitBundle,gitLimits,gitBranch} from './native-git-pack.mjs';
import {requirePostgresTls} from './postgres-transport.mjs';
export const gitUuid=value=>typeof value==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value);
export class GitStoreError extends Error{
 constructor(code){super(code);this.code=code}
}
const denied=()=>new GitStoreError('ACCESS_DENIED');
const sqlErrors={'40001':'CONFLICT','23505':'CONFLICT','54000':'CAPACITY','42501':'ACCESS_DENIED',
 '23514':'INVALID_ARGUMENTS','23503':'ACCESS_DENIED','22023':'INVALID_ARGUMENTS'};
const snapshot=row=>({repositoryId:row.repository_id,name:row.name,archived:row.archived,revision:row.revision,refs:row.refs,
 ...(row.bundle?{bundle:row.bundle,digest:row.digest}:{})});
const oid=value=>typeof value==='string'&&/^[0-9a-f]{40}$/.test(value);
const pullView=(row,refs)=>({pullId:row.pull_id,number:row.number,title:row.title,sourceRef:row.source_ref,
 sourceOid:row.source_oid,targetOid:row.target_oid,status:row.status,approvedAt:row.approved_at,mergedOid:row.merged_oid,
 stale:refs[row.source_ref]!==row.source_oid||refs['refs/heads/main']!==row.target_oid});
function checkedSnapshot(row){
 if(!row)throw denied();
 if(!Buffer.isBuffer(row.bundle)||row.bundle.length>gitLimits.bundle||createHash('sha256').update(row.bundle).digest('hex')!==row.digest)throw new GitStoreError('INTEGRITY');
 inspectGitBundle(row.bundle,row.refs);
 return snapshot(row);
}
export function nativeGitIdentity(value){
 const now=Date.now(),identity=cloudIdentity(value,now);
 return identity&&identity.mfaAt+300000>now?identity:null;
}

// Use a private TLS pool for the dedicated NOINHERIT login. No SQL, owner ID,
// password, pool or live-session verifier can be supplied by an HTTP client.
export function createNativeGitStore({pool,verifyLiveSession}){
 if(typeof pool?.connect!=='function'||typeof verifyLiveSession!=='function')throw Error('Private Git database required');
 async function transaction(session,operation,stillAllowed=()=>true){
  const identity=nativeGitIdentity(session);
  if(!identity||stillAllowed()!==true)throw denied();
  const c=await pool.connect();let done=false;
  try{
   requirePostgresTls(c);
   await c.query('begin');
   await c.query('set local role studio_git_runtime');
   await c.query("set local statement_timeout='5s'");
   await c.query("set local lock_timeout='2s'");
   await c.query("set local idle_in_transaction_session_timeout='10s'");
   const {rows}=await c.query(`select session_user='studio_git_runtime_backend' and current_user='studio_git_runtime'
    and not (rolsuper or rolinherit or rolcreaterole or rolcreatedb or rolreplication or rolbypassrls)
    and not exists(select from pg_roles r where r.rolname not in (session_user,current_user) and pg_has_role(session_user,r.oid,'MEMBER'))
    and (select count(*)=5 and bool_and(c.relrowsecurity and c.relforcerowsecurity)
      from pg_class c where c.relnamespace='studio_git_private'::regnamespace and c.relkind='r')
    and (select count(*)=2 from pg_trigger t where not t.tgisinternal and t.tgenabled='O' and (
      (t.tgrelid='studio_git_private.repositories'::regclass and t.tgname='archived_repository_guard' and t.tgfoid='studio_git_private.guard_archived_repository()'::regprocedure)
      or (t.tgrelid='studio_git_private.pull_requests'::regclass and t.tgname='archived_review_guard' and t.tgfoid='studio_git_private.guard_archived_review()'::regprocedure)))
    and not has_database_privilege(session_user,current_database(),'CREATE')
    and not has_schema_privilege(current_user,'studio_git_private','CREATE')
    and not has_schema_privilege(session_user,'studio_git_private','CREATE')
    and not exists(select from pg_class c where c.relnamespace='studio_git_private'::regnamespace and c.relkind='r' and
     (has_table_privilege(session_user,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN') or
      has_any_column_privilege(session_user,c.oid,'SELECT,INSERT,UPDATE,REFERENCES') or
      has_table_privilege(current_user,c.oid,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN') or
      has_any_column_privilege(current_user,c.oid,'INSERT,UPDATE,REFERENCES')))
    as ok from pg_roles where rolname=session_user`);
   if(rows[0]?.ok!==true)throw denied();
   await c.query("select set_config('studio_git.owner_id',$1,true),set_config('studio_repo.owner_id',$1,true),set_config('studio_git.session_id',$2,true)",[identity.ownerId,identity.sessionId]);
   if(await verifyLiveSession(c,identity)!==true||!nativeGitIdentity(identity)||stillAllowed()!==true)throw denied();
   const result=await operation(c,identity);
   if(await verifyLiveSession(c,identity)!==true||!nativeGitIdentity(identity)||stillAllowed()!==true)throw denied();
   await c.query('commit');done=true;return result;
  }catch(error){
   try{await c.query('rollback')}catch{}
   if(error instanceof GitStoreError)throw error;
   throw new GitStoreError(sqlErrors[error?.code]||'UNAVAILABLE');
  }finally{c.release(done?undefined:true)}
 }
 return Object.freeze({
  async list(session,query=''){
   if(typeof query!=='string'||!query.isWellFormed()||query.length>60||/[\x00-\x1f\x7f]/.test(query))throw new GitStoreError('INVALID_ARGUMENTS');
   const needle=query.normalize('NFKC').toLowerCase().trim();
   return transaction(session,async(c,i)=>{
    const {rows}=await c.query('select repository_id,name,archived,revision,refs from studio_git_private.repositories where owner_id=$1 order by created_at,repository_id limit 8',[i.ownerId]);
    return rows.map(snapshot).filter(row=>row.name.normalize('NFKC').toLowerCase().includes(needle));
   });
  },
  async get(session,id){
   if(!gitUuid(id))throw denied();
   return transaction(session,async(c,i)=>{
    const {rows}=await c.query('select repository_id,name,archived,revision,refs,bundle,digest from studio_git_private.repositories where owner_id=$1 and repository_id=$2',[i.ownerId,id]);
    return checkedSnapshot(rows[0]);
   });
  },
  async create(session,name,value){
   if(typeof name!=='string'||!name.isWellFormed()||!name.trim()||name.length>60||/[\x00-\x1f\x7f]/.test(name))throw new GitStoreError('INVALID_ARGUMENTS');
   inspectGitBundle(value.bundle,value.refs);
   const repositoryId=await transaction(session,async c=>{
    const {rows}=await c.query('select studio_git_private.create_repository($1,$2,$3::jsonb) as id',[name,value.bundle,JSON.stringify(value.refs)]);
    return rows[0].id;
   });
   return {repositoryId,revision:1};
  },
  async commit(session,id,revision,value,stillAllowed){
   if(!gitUuid(id)||!Number.isSafeInteger(revision)||revision<1)throw denied();
   inspectGitBundle(value.bundle,value.refs);
   return transaction(session,async c=>{
    const {old,next,ref}=value.command;
    const {rows}=await c.query('select studio_git_private.commit_bundle($1,$2,$3,$4,$5,$6,$7::jsonb) as revision',
     [id,revision,ref,old,next,value.bundle,JSON.stringify(value.refs)]);
    return rows[0].revision;
   },stillAllowed);
  },
  async listPulls(session,id){
   if(!gitUuid(id))throw denied();
   return transaction(session,async(c,i)=>{
    const result=await c.query('select repository_id,name,archived,revision,refs from studio_git_private.repositories where owner_id=$1 and repository_id=$2',[i.ownerId,id]);
    const repo=result.rows[0];if(!repo)throw denied();
    const {rows}=await c.query('select * from studio_git_private.pull_requests where owner_id=$1 and repository_id=$2 order by number desc limit 64',[i.ownerId,id]);
    return {repository:snapshot(repo),pulls:rows.map(row=>pullView(row,repo.refs))};
   });
  },
  async getPull(session,id,pullId){
   if(!gitUuid(id)||!gitUuid(pullId))throw denied();
   return transaction(session,async(c,i)=>{
    const result=await c.query('select repository_id,name,archived,revision,refs,bundle,digest from studio_git_private.repositories where owner_id=$1 and repository_id=$2',[i.ownerId,id]);
    const repository=checkedSnapshot(result.rows[0]);
    const {rows}=await c.query('select * from studio_git_private.pull_requests where owner_id=$1 and repository_id=$2 and pull_id=$3',[i.ownerId,id,pullId]);
    if(!rows[0])throw denied();
    return {repository,pull:pullView(rows[0],repository.refs)};
   });
  },
  async openPull(session,id,revision,ref,title,stillAllowed){
   if(!gitUuid(id)||!Number.isSafeInteger(revision)||revision<1||!gitBranch(ref)||ref==='refs/heads/main'||
    typeof title!=='string'||!title.isWellFormed()||!title.trim()||title.length>120||/[\x00-\x1f\x7f]/.test(title))throw new GitStoreError('INVALID_ARGUMENTS');
   return transaction(session,async c=>{
    const {rows}=await c.query('select studio_git_private.open_pull($1,$2,$3,$4) as id',[id,revision,ref,title]);
    return {pullId:rows[0].id};
   },stillAllowed);
  },
  async approvePull(session,id,pullId,sourceOid,targetOid,stillAllowed){
   if(!gitUuid(id)||!gitUuid(pullId)||!oid(sourceOid)||!oid(targetOid))throw new GitStoreError('INVALID_ARGUMENTS');
   return transaction(session,async c=>{
    await c.query('select studio_git_private.approve_pull($1,$2,$3,$4)',[id,pullId,sourceOid,targetOid]);
    return {approved:true};
   },stillAllowed);
  },
  async closePull(session,id,pullId,stillAllowed){
   if(!gitUuid(id)||!gitUuid(pullId))throw denied();
   return transaction(session,async c=>{
    await c.query('select studio_git_private.close_pull($1,$2)',[id,pullId]);return {closed:true};
   },stillAllowed);
  },
  async mergePull(session,id,pullId,revision,sourceOid,targetOid,value,stillAllowed){
   if(!gitUuid(id)||!gitUuid(pullId)||!Number.isSafeInteger(revision)||revision<1||!oid(sourceOid)||!oid(targetOid))throw denied();
   inspectGitBundle(value.bundle,value.refs);
   return transaction(session,async c=>{
    const {rows}=await c.query('select studio_git_private.merge_pull($1,$2,$3,$4,$5,$6,$7,$8::jsonb) as revision',
     [id,pullId,revision,sourceOid,targetOid,value.refs['refs/heads/main'],value.bundle,JSON.stringify(value.refs)]);
    return {revision:rows[0].revision,mergedOid:value.refs['refs/heads/main']};
   },stillAllowed);
  },
  async editRepository(session,id,revision,operation,name,stillAllowed){
   if(!gitUuid(id)||!Number.isSafeInteger(revision)||revision<1||!['rename','archive','unarchive'].includes(operation)||
     (operation==='rename'?(typeof name!=='string'||!name.isWellFormed()||!name.trim()||name.length>60||/[\x00-\x1f\x7f]/.test(name)):name!==null))throw new GitStoreError('INVALID_ARGUMENTS');
   return transaction(session,async c=>{
    const {rows}=await c.query('select studio_git_private.edit_repository($1,$2,$3,$4) as revision',[id,revision,operation,name]);
    return {revision:rows[0].revision};
   },stillAllowed);
  }
 });
}
