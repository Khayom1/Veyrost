import {createHash} from 'node:crypto';
import {cloudIdentity} from './cloud-repository-store.mjs';
import {inspectGitBundle,gitLimits} from './native-git-pack.mjs';
export const gitUuid=value=>typeof value==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value);
export class GitStoreError extends Error{
 constructor(code){super(code);this.code=code}
}
const denied=()=>new GitStoreError('ACCESS_DENIED');
const sqlErrors={'40001':'CONFLICT','23505':'CONFLICT','54000':'CAPACITY','42501':'ACCESS_DENIED',
 '23514':'INVALID_ARGUMENTS','23503':'ACCESS_DENIED','22023':'INVALID_ARGUMENTS'};
const snapshot=row=>({repositoryId:row.repository_id,name:row.name,revision:row.revision,refs:row.refs,
 ...(row.bundle?{bundle:row.bundle,digest:row.digest}:{})});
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
   await c.query('begin');
   const transport=await c.query('select ssl from pg_stat_ssl where pid=pg_backend_pid()');
   if(transport.rows[0]?.ssl!==true)throw denied();
   await c.query('set local role studio_git_runtime');
   await c.query("set local statement_timeout='5s'");
   await c.query("set local lock_timeout='2s'");
   await c.query("set local idle_in_transaction_session_timeout='10s'");
   const {rows}=await c.query(`select session_user='studio_git_runtime_backend' and current_user='studio_git_runtime'
    and not (rolsuper or rolinherit or rolcreaterole or rolcreatedb or rolreplication or rolbypassrls)
    and not exists(select from pg_roles r where r.rolname not in (session_user,current_user) and pg_has_role(session_user,r.oid,'MEMBER'))
    and (select count(*)=4 and bool_and(c.relrowsecurity and c.relforcerowsecurity)
      from pg_class c where c.relnamespace='studio_git_private'::regnamespace and c.relkind='r')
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
   await c.query("select set_config('studio_git.owner_id',$1,true),set_config('studio_repo.owner_id',$1,true)",[identity.ownerId]);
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
  async list(session){return transaction(session,async(c,i)=>{
   const {rows}=await c.query('select repository_id,name,revision,refs from studio_git_private.repositories where owner_id=$1 order by created_at,repository_id limit 8',[i.ownerId]);
   return rows.map(snapshot);
  })},
  async get(session,id){
   if(!gitUuid(id))throw denied();
   return transaction(session,async(c,i)=>{
    const {rows}=await c.query('select repository_id,name,revision,refs,bundle,digest from studio_git_private.repositories where owner_id=$1 and repository_id=$2',[i.ownerId,id]);
    const row=rows[0];
    if(!row)throw denied();
    if(!Buffer.isBuffer(row.bundle)||row.bundle.length>gitLimits.bundle||createHash('sha256').update(row.bundle).digest('hex')!==row.digest)throw new GitStoreError('INTEGRITY');
    inspectGitBundle(row.bundle,row.refs);
    return snapshot(row);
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
  }
 });
}
