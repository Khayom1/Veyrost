import {collaborationIdentity,CollaborationError} from './collaboration-store.mjs';
import {requirePostgresTls} from './postgres-transport.mjs';
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v);
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const kind=v=>['discussion','project'].includes(v);
const position=(v,k)=>Number.isInteger(v)&&v>=1&&v<=(k==='discussion'?128:4096);
const cursor=v=>v===null||(exact(v,['at','kind','sourceId','position'])&&typeof v.at==='string'&&
 /^[0-9]{4}(?:-[0-9]{2}){2}T[0-9]{2}(?::[0-9]{2}){2}\.[0-9]{6}Z$/.test(v.at)&&Number.isFinite(Date.parse(v.at))&&kind(v.kind)&&uuid(v.sourceId)&&position(v.position,v.kind));
export function validInboxAction(v){
 if(!v||typeof v!=='object')return false;
 if(v.action==='organizations')return exact(v,['action']);
 if(v.action==='list')return exact(v,['action','orgId','kind','query','unreadOnly','cursor'])&&uuid(v.orgId)&&
  ['all','discussion','project'].includes(v.kind)&&typeof v.query==='string'&&v.query.isWellFormed()&&v.query.length<=80&&
  !/[\x00-\x1f\x7f]/.test(v.query)&&typeof v.unreadOnly==='boolean'&&cursor(v.cursor);
 if(v.action==='mark')return exact(v,['action','orgId','kind','sourceId','position','expectedSubject'])&&uuid(v.orgId)&&
  kind(v.kind)&&uuid(v.sourceId)&&position(v.position,v.kind)&&uuid(v.expectedSubject);
 return false;
}
const fail=code=>new CollaborationError(code);
const errors={'40001':'CONFLICT','23505':'CONFLICT','54000':'CAPACITY','42501':'ACCESS_DENIED','23503':'ACCESS_DENIED','23514':'INVALID_ARGUMENTS','22023':'INVALID_ARGUMENTS'};
const domainErrors=new Set(['CONFLICT','CAPACITY','ACCESS_DENIED','INVALID_ARGUMENTS','UNAVAILABLE','INTEGRITY']);
// Do not evaluate a thrown object's code getter or inherited property.
export function inboxErrorCode(error){
 try{
  if(error===null||!['object','function'].includes(typeof error))return null;
  const descriptor=Object.getOwnPropertyDescriptor(error,'code');
  return descriptor&&Object.hasOwn(descriptor,'value')&&typeof descriptor.value==='string'?descriptor.value:null;
 }catch{return null}
}
const controls=new WeakSet();
export const isInboxControl=value=>!!value&&controls.has(value);
// Timeout bounds the caller, not the dependency. Slots remain charged until the
// underlying work settles, even after timeout/stop. No callback is "cancelled"
// by pretending its Promise disappeared.
export function createInboxControl(){
 let stopped=false,activeRequests=0,pendingHostWork=0;
 const control={
  allowed:()=>!stopped,
  enter(){
   if(stopped)throw fail('UNAVAILABLE');
   if(activeRequests>=2||pendingHostWork>=4)throw fail('CAPACITY');
   activeRequests++;let released=false;
   return ()=>{if(!released){released=true;activeRequests--}};
  },
  async work(callback,milliseconds){
   if(stopped)throw fail('UNAVAILABLE');
   if(pendingHostWork>=4)throw fail('CAPACITY');
   pendingHostWork++;
   const pending=Promise.resolve().then(()=>{if(stopped)throw fail('UNAVAILABLE');return callback()});
   pending.then(()=>{pendingHostWork--},()=>{pendingHostWork--});
   let timer;
   try{return await Promise.race([pending,new Promise((_,reject)=>{timer=setTimeout(()=>reject(fail('UNAVAILABLE')),milliseconds)})])}
   finally{clearTimeout(timer)}
  },
  stop(){stopped=true},
  get activeRequests(){return activeRequests},
  get pendingHostWork(){return pendingHostWork},
  get stopped(){return stopped}
 };
 controls.add(control);return Object.freeze(control);
}
const domains=[
 ['studio_collab_private',['organizations','memberships','teams','team_members','invitations','audit']],
 ['studio_project_private',['projects','labels','milestones','issues','comments','events']],
 ['studio_discussion_private',['channels','messages','reads','blocks','reports','audit']],
 ['studio_inbox_private',['read_state','first_reads']]
];
const domainGuard=(schema,names)=>"(select count(*)="+names.length+" and bool_and(c.relrowsecurity and c.relforcerowsecurity and c.relowner='studio_collab_owner'::regrole"+
 " and c.relname=any(array["+names.map(x=>"'"+x+"'").join(',')+"])) from pg_class c where c.relnamespace='"+schema+"'::regnamespace and c.relkind in('r','p'))"+
 " and (select count(*)="+names.length+" and bool_and(polroles=array['studio_collab_owner'::regrole::oid] and polcmd='*' and polpermissive)"+
 " from pg_policy where polrelid in(select oid from pg_class where relnamespace='"+schema+"'::regnamespace))"+
 " and not has_schema_privilege(current_user,'"+schema+"','CREATE') and not has_schema_privilege(session_user,'"+schema+"','CREATE')"+
 " and not exists(select from pg_class c where c.relnamespace='"+schema+"'::regnamespace and c.relkind in('r','p') and"+
 " (has_table_privilege(session_user,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')"+
 " or has_any_column_privilege(session_user,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')"+
 " or has_table_privilege(current_user,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')"+
 " or has_any_column_privilege(current_user,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')))"+
 " and (select prosecdef and proowner='studio_collab_owner'::regrole and proconfig @> array['search_path=\"\"','row_security=on']"+
 " from pg_proc where oid='"+schema+".command(text,jsonb)'::regprocedure)"+
 " and not exists(select from pg_proc p where p.pronamespace='"+schema+"'::regnamespace and has_function_privilege(session_user,p.oid,'EXECUTE'))"+
 " and not exists(select from pg_proc p where p.pronamespace='"+schema+"'::regnamespace and has_function_privilege(current_user,p.oid,'EXECUTE')"+
 " and p.oid<>'"+schema+".command(text,jsonb)'::regprocedure)"+
 " and not exists(select from pg_proc p cross join lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a"+
 " where p.pronamespace='"+schema+"'::regnamespace and a.grantee=0 and a.privilege_type='EXECUTE')";
const catalog="select session_user='studio_collab_runtime_backend' and current_user='studio_collab_runtime'"+
 " and current_database()='veyrost_studio' and current_setting('server_version_num')::int>=170000 and to_regnamespace('auth') is null"+
 " and (select count(*)=2 and bool_and(not(rolsuper or rolinherit or rolbypassrls or rolcreaterole or rolcreatedb or rolreplication)"+
 " and rolcanlogin=(rolname=session_user)) from pg_roles where rolname in(session_user,current_user))"+
 " and not exists(select from pg_roles r where r.rolname not in(session_user,current_user) and pg_has_role(session_user,r.oid,'MEMBER'))"+
 " and not pg_has_role(current_user,'studio_collab_owner','MEMBER')"+
 " and (select count(*)=1 and bool_and(not(rolcanlogin or rolsuper or rolinherit or rolbypassrls or rolcreaterole or rolcreatedb or rolreplication))"+
 " from pg_roles where rolname='studio_collab_owner') and not has_database_privilege(session_user,current_database(),'CREATE')"+
 " and "+domains.map(([schema,names])=>domainGuard(schema,names)).join(' and ')+" as safe";

// One small shared collaboration pool. Final verification uses the same TLS
// connection and transaction; all source/membership locks remain held until it.
export function createInboxStore({pool,verifyLiveSession,control=createInboxControl()}={}){
 if(!isInboxControl(control))throw Error('Private retained admission budget required');
 const options=pool?.options;
 if(typeof pool?.connect!=='function'||typeof verifyLiveSession!=='function'||!options||
  !Number.isInteger(options.max)||options.max<1||options.max>2||
  !Number.isInteger(options.connectionTimeoutMillis)||options.connectionTimeoutMillis<1||options.connectionTimeoutMillis>5000||
  !Number.isInteger(options.query_timeout)||options.query_timeout<1||options.query_timeout>6500)
  throw Error('Bounded private collaboration pool required');
 let inFlight=0;
 async function run(session,value,stillAllowed=()=>true){
  if(!validInboxAction(value))throw fail('INVALID_ARGUMENTS');
  const identity=collaborationIdentity(session);
  if(!control.allowed())throw fail('UNAVAILABLE');
  if(!identity||stillAllowed()!==true)throw fail('ACCESS_DENIED');
  if(inFlight>=2)throw fail('CAPACITY');
  inFlight++;
  let connection,committed=false,abandoned=false;
  try{
   connection=await control.work(()=>{
    const pending=Promise.resolve().then(()=>pool.connect());
    pending.then(c=>{if(abandoned)try{c.release(true)}catch{}},()=>{});return pending;
   },5000);requirePostgresTls(connection);
   await connection.query('begin');await connection.query('set local role studio_collab_runtime');
   await connection.query("set local statement_timeout='5s'");
   await connection.query("set local lock_timeout='2s'");
   await connection.query("set local idle_in_transaction_session_timeout='10s'");
   if((await connection.query(catalog)).rows[0]?.safe!==true)throw fail('ACCESS_DENIED');
   await connection.query("select set_config('studio_collab.subject_id',$1,true),set_config('studio_repo.owner_id',$1,true),set_config('studio_collab.session_id',$2,true),set_config('studio_collab.expires_at',$3,true),set_config('studio_collab.mfa_at',$4,true)",
    [identity.ownerId,identity.sessionId,String(identity.expiresAt),String(identity.mfaAt)]);
   if(await control.work(()=>verifyLiveSession(connection,identity),3500)!==true||!control.allowed()||!collaborationIdentity(identity)||stillAllowed()!==true)throw fail('ACCESS_DENIED');
   const {action,...input}=value;
   const result=(await connection.query('select studio_inbox_private.command($1,$2::jsonb) as result',[action,JSON.stringify(input)])).rows[0]?.result;
   if(!result||result.subjectId!==identity.ownerId||new TextEncoder().encode(JSON.stringify(result)).length>65536)throw fail('INTEGRITY');
   if(await control.work(()=>verifyLiveSession(connection,identity),3500)!==true||!control.allowed()||!collaborationIdentity(identity)||stillAllowed()!==true)throw fail('ACCESS_DENIED');
   await connection.query('commit');committed=true;return result;
  }catch(error){
   if(connection)try{await connection.query('rollback')}catch{}
   const code=inboxErrorCode(error);
   throw fail(domainErrors.has(code)?code:code&&Object.hasOwn(errors,code)?errors[code]:'UNAVAILABLE');
  }finally{abandoned=true;connection?.release(committed?undefined:true);inFlight--}
 }
 return Object.freeze({run,stop:()=>control.stop(),get activeCommands(){return inFlight},get pendingHostWork(){return control.pendingHostWork}});
}
