import {collaborationIdentity,CollaborationError} from './collaboration-store.mjs';
import {requirePostgresTls} from './postgres-transport.mjs';
const reserved=new Set(['account','admin','administrator','api','auth','billing','developer','developers','help','internal','login','moderator','oauth','privacy','profile','root','security','settings','staff','status','studio','support','system','veyrost','www']);
export const profileUsername=value=>typeof value==='string'&&/^[a-z][a-z0-9-]{1,30}[a-z0-9]$/.test(value);
const text=(v,min,max,multi=false)=>typeof v==='string'&&v.isWellFormed()&&v.length>=min&&v.length<=max&&
 (min===0||v.trim().length>0)&&!(multi?/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/:/[\x00-\x1f\x7f]/).test(v);
const exact=(v,keys)=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const revision=v=>Number.isSafeInteger(v)&&v>=1&&v<=257;
export function validProfileAction(v){
 if(!v||typeof v!=='object')return false;
 switch(v.action){
  case 'get':return exact(v,['action']);
  case 'create':return exact(v,['action','username','displayName','biography'])&&profileUsername(v.username)&&
   !reserved.has(v.username)&&!v.username.startsWith('veyrost-')&&text(v.displayName,1,80)&&text(v.biography,0,512,true);
  case 'save':return exact(v,['action','revision','expectedUsername','displayName','biography'])&&revision(v.revision)&&profileUsername(v.expectedUsername)&&text(v.displayName,1,80)&&text(v.biography,0,512,true);
  case 'publish':return exact(v,['action','revision','confirmation'])&&revision(v.revision)&&typeof v.confirmation==='string'&&
   v.confirmation.startsWith('PUBLISH ')&&profileUsername(v.confirmation.slice(8));
  case 'withdraw':return exact(v,['action','revision','expectedUsername'])&&revision(v.revision)&&profileUsername(v.expectedUsername);
  default:return false;
 }
}
export function validPublicProfileAction(v){
 return v?.action==='lookup'?exact(v,['action','username'])&&profileUsername(v.username):
  v?.action==='search'&&exact(v,['action','query','after'])&&text(v.query,0,80)&&
   typeof v.after==='string'&&(v.after===''||profileUsername(v.after));
}
export function validPublicProfileResult(value,action){
 const record=p=>exact(p,['username','displayName','biography'])&&profileUsername(p.username)&&text(p.displayName,1,80)&&text(p.biography,0,512,true);
 return action==='lookup'?exact(value,['profile'])&&(value.profile===null||record(value.profile)):
  action==='search'&&exact(value,['profiles'])&&Array.isArray(value.profiles)&&value.profiles.length<=11&&value.profiles.every(record);
}
const catalog="select\n session_user='studio_collab_runtime_backend' and current_user='studio_collab_runtime'\n and current_database()='veyrost_studio' and current_setting('server_version_num')::int>=170000\n and to_regnamespace('auth') is null\n and (select count(*)=3 and bool_and(not(rolsuper or rolinherit or rolbypassrls or rolcreaterole or rolcreatedb or rolreplication)\n  and rolcanlogin=(rolname=session_user)) from pg_roles where rolname in (session_user,current_user,'studio_collab_owner'))\n and (select rolconnlimit=2 from pg_roles where rolname=session_user)\n and (select count(*)=1 and bool_and(not admin_option and not inherit_option and set_option)\n  from pg_auth_members where member=session_user::regrole and roleid=current_user::regrole)\n and not exists(select from pg_roles r where r.rolname not in (session_user,current_user) and pg_has_role(session_user,r.oid,'MEMBER'))\n and not pg_has_role(current_user,'studio_collab_owner','MEMBER')\n and not has_database_privilege(session_user,current_database(),'CREATE')\n and not has_schema_privilege(session_user,'studio_profile_private','CREATE')\n and not has_schema_privilege(current_user,'studio_profile_private','CREATE')\n and (select count(*)=2 and bool_and(c.relrowsecurity and c.relforcerowsecurity and c.relowner='studio_collab_owner'::regrole\n  and c.relname=any(array['profiles','events']))\n  from pg_class c where c.relnamespace='studio_profile_private'::regnamespace and c.relkind in ('r','p'))\n and not exists(select from pg_class c where c.relnamespace='studio_profile_private'::regnamespace and c.relkind in ('r','p') and\n  (has_table_privilege(session_user,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')\n   or has_any_column_privilege(session_user,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')\n   or has_table_privilege(current_user,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')\n   or has_any_column_privilege(current_user,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')))\n and (select count(*)=2 and bool_and(polroles=array['studio_collab_owner'::regrole::oid] and polcmd='*' and polpermissive)\n  from pg_policy where polrelid in (select oid from pg_class where relnamespace='studio_profile_private'::regnamespace))\n and (select count(*)=2 and bool_and(prosecdef and proowner='studio_collab_owner'::regrole and proconfig @> array['search_path=\"\"','row_security=on'])\n  from pg_proc where oid in ('studio_profile_private.command(text,jsonb)'::regprocedure,'studio_profile_private.public_command(text,jsonb)'::regprocedure))\n and not exists(select from pg_proc p where p.pronamespace='studio_profile_private'::regnamespace and\n  (has_function_privilege(session_user,p.oid,'EXECUTE') or (has_function_privilege(current_user,p.oid,'EXECUTE') and\n   p.oid not in ('studio_profile_private.command(text,jsonb)'::regprocedure,'studio_profile_private.public_command(text,jsonb)'::regprocedure))))\n and not exists(select from pg_proc p cross join lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a\n  where p.pronamespace='studio_profile_private'::regnamespace and a.grantee=0 and a.privilege_type='EXECUTE')\n as safe";
const codes={'40001':'CONFLICT','23505':'CONFLICT','54000':'CAPACITY','42501':'ACCESS_DENIED','23503':'ACCESS_DENIED','23514':'INVALID_ARGUMENTS','22023':'INVALID_ARGUMENTS'};
export function createProfileStore({pool,verifyLiveSession}){
 const timeout=(v,max)=>Number.isSafeInteger(v)&&v>0&&v<=max;
 if(typeof pool?.connect!=='function'||typeof verifyLiveSession!=='function'||!pool.options||
  !timeout(pool.options.max,2)||!timeout(pool.options.connectionTimeoutMillis,5000)||!timeout(pool.options.query_timeout,6500))
  throw Error('Bounded private profile pool and live Account verifier required');
 async function limited(fn,ms){
  let timer;
  try{return await Promise.race([Promise.resolve().then(fn),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new CollaborationError('UNAVAILABLE')),ms)})])}
  finally{clearTimeout(timer)}
 }
 async function acquire(){
  let expired=false,connection;
  const pending=Promise.resolve().then(()=>pool.connect()).then(c=>{connection=c;if(expired)c.release(true);return c});
  try{return await limited(()=>pending,5000)}
  catch(error){expired=true;if(connection)connection.release(true);throw error instanceof CollaborationError?error:new CollaborationError('UNAVAILABLE')}
 }
 async function transaction(identity,value,publicRead,stillAllowed){
  const deadline=Date.now()+8000;
  const permitted=()=>Date.now()<deadline&&stillAllowed()===true&&(publicRead||!!collaborationIdentity(identity));
  const proof=c=>limited(()=>verifyLiveSession(c,identity),Math.min(3500,Math.max(1,deadline-Date.now())));
  if(!permitted())throw new CollaborationError('ACCESS_DENIED');
  const c=await acquire();let committed=false;
  try{
   requirePostgresTls(c);await c.query('begin');await c.query('set local role studio_collab_runtime');
   await c.query("set local statement_timeout='5s'");await c.query("set local lock_timeout='2s'");
   await c.query("set local idle_in_transaction_session_timeout='10s'");
   if((await c.query(catalog)).rows[0]?.safe!==true)throw new CollaborationError('ACCESS_DENIED');
   if(!publicRead){
    await c.query("select set_config('studio_collab.subject_id',$1,true),set_config('studio_repo.owner_id',$1,true),set_config('studio_collab.session_id',$2,true),set_config('studio_collab.expires_at',$3,true),set_config('studio_collab.mfa_at',$4,true)",
     [identity.ownerId,identity.sessionId,String(identity.expiresAt),String(identity.mfaAt)]);
    if(await proof(c)!==true||!permitted())throw new CollaborationError('ACCESS_DENIED');
   }
   const {action,...input}=value;
   const query=publicRead?'select studio_profile_private.public_command($1,$2::jsonb) as result':'select studio_profile_private.command($1,$2::jsonb) as result';
   const result=(await c.query(query,[action,JSON.stringify(input)])).rows[0]?.result;
   if(!result||typeof result!=='object'||Buffer.byteLength(JSON.stringify(result))>65536||(publicRead&&!validPublicProfileResult(result,action)))throw new CollaborationError('INTEGRITY');
   if(!permitted()||(!publicRead&&await proof(c)!==true)||!permitted())throw new CollaborationError('ACCESS_DENIED');
   await c.query('commit');committed=true;return result;
  }catch(error){
   try{await c.query('rollback')}catch{}
   if(error instanceof CollaborationError)throw error;
   throw new CollaborationError(codes[error?.code]||'UNAVAILABLE');
  }finally{c.release(committed?undefined:true)}
 }
 return Object.freeze({
  async run(session,value,stillAllowed=()=>true){
   if(!validProfileAction(value))throw new CollaborationError('INVALID_ARGUMENTS');
   const identity=collaborationIdentity(session);if(!identity)throw new CollaborationError('ACCESS_DENIED');
   return transaction(identity,value,false,stillAllowed);
  },
  async publicRead(value,stillAllowed=()=>true){
   if(!validPublicProfileAction(value))throw new CollaborationError('INVALID_ARGUMENTS');
   return transaction(null,value,true,stillAllowed);
  }
 });
}
