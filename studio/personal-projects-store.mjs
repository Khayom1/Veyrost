import {collaborationIdentity,CollaborationError} from './collaboration-store.mjs';
import {requirePostgresTls} from './postgres-transport.mjs';

const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v);
const exact=(v,keys)=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const text=(v,lo,hi)=>typeof v==='string'&&v.isWellFormed()&&v.length<=hi&&v.trim().length>=lo&&!/[\x00-\x1f\x7f]/.test(v);
const revision=v=>Number.isSafeInteger(v)&&v>=1&&v<=8192;
const task=v=>exact(v,['id','title','done','revision'])&&uuid(v.id)&&text(v.title,1,160)&&typeof v.done==='boolean'&&revision(v.revision);
export function validPersonalAction(v){
 const shape=(...keys)=>exact(v,['action',...keys]),project=()=>uuid(v?.projectId),projectText=()=>text(v.name,1,80)&&text(v.description,0,300);
 switch(v?.action){
  case 'list':return shape();
  case 'get':return shape('projectId')&&project();
  case 'create':return shape('projectId','name','description')&&project()&&projectText();
  case 'update':return shape('projectId','revision','name','description')&&project()&&revision(v.revision)&&projectText();
  case 'addTask':return shape('projectId','taskId','title')&&project()&&uuid(v.taskId)&&text(v.title,1,160);
  case 'setTask':return shape('projectId','taskId','revision','done')&&project()&&uuid(v.taskId)&&revision(v.revision)&&typeof v.done==='boolean';
  default:return false;
 }
}
export function validPersonalResult(value,command){
 const unique=list=>list.length===new Set(list.map(v=>v.id)).size;
 if(command.action==='list')return exact(value,['projects'])&&Array.isArray(value.projects)&&value.projects.length<=16&&value.projects.every(v=>
  exact(v,['id','name','done','total'])&&uuid(v.id)&&text(v.name,1,80)&&Number.isSafeInteger(v.total)&&Number.isSafeInteger(v.done)&&
  v.total<=40&&0<=v.done&&v.done<=v.total)&&unique(value.projects);
 if(!exact(value,['project']))return false;
 const p=value.project;
 return exact(p,['id','name','description','revision','tasks'])&&p.id===command.projectId&&text(p.name,1,80)&&text(p.description,0,300)&&
  revision(p.revision)&&Array.isArray(p.tasks)&&p.tasks.length<=40&&p.tasks.every(task)&&unique(p.tasks);
}
const catalog=String.raw`select
 session_user='studio_collab_runtime_backend' and current_user='studio_collab_runtime'
 and current_database()='veyrost_studio' and current_setting('server_version_num')::int>=170000
 and to_regnamespace('auth') is null
 and (select count(*)=3 and bool_and(not(rolsuper or rolinherit or rolbypassrls or rolcreaterole or rolcreatedb or rolreplication)
  and rolcanlogin=(rolname=session_user)) from pg_roles where rolname in(session_user,current_user,'studio_collab_owner'))
 and (select rolconnlimit=2 from pg_roles where rolname=session_user)
 and (select count(*)=1 and bool_and(not admin_option and not inherit_option and set_option)
  from pg_auth_members where member=session_user::regrole and roleid=current_user::regrole)
 and not exists(select from pg_roles r where r.rolname not in(session_user,current_user) and pg_has_role(session_user,r.oid,'MEMBER'))
 and not pg_has_role(current_user,'studio_collab_owner','MEMBER')
 and not has_database_privilege(session_user,current_database(),'CREATE')
 and not has_schema_privilege(session_user,'studio_personal_private','USAGE,CREATE')
 and not has_schema_privilege(current_user,'studio_personal_private','CREATE')
 and has_schema_privilege(current_user,'studio_personal_private','USAGE')
 and (select count(*)=3 and bool_and(c.relrowsecurity and c.relforcerowsecurity and c.relowner='studio_collab_owner'::regrole
  and c.relname=any(array['projects','tasks','budget'])) from pg_class c
  where c.relnamespace='studio_personal_private'::regnamespace and c.relkind in('r','p'))
 and not exists(select from pg_class c where c.relnamespace='studio_personal_private'::regnamespace and c.relkind in('r','p')
  and (has_table_privilege(session_user,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
   or has_any_column_privilege(session_user,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')
   or has_table_privilege(current_user,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
   or has_any_column_privilege(current_user,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')))
 and (select count(*)=3 and bool_and(polroles=array['studio_collab_owner'::regrole::oid] and polcmd='*' and polpermissive
  and (polname,polrelid) in (('personal_projects_only','studio_personal_private.projects'::regclass),
   ('personal_tasks_only','studio_personal_private.tasks'::regclass),('personal_budget_internal','studio_personal_private.budget'::regclass)))
  from pg_policy where polrelid in(select oid from pg_class where relnamespace='studio_personal_private'::regnamespace))
 and (select count(*)=1 and bool_and(prosecdef and proowner='studio_collab_owner'::regrole and proconfig @> array['search_path=""','row_security=on']
  and oid='studio_personal_private.command(text,jsonb)'::regprocedure
  and has_function_privilege(current_user,oid,'EXECUTE') and not has_function_privilege(session_user,oid,'EXECUTE'))
  from pg_proc where pronamespace='studio_personal_private'::regnamespace)
 and not exists(select from pg_proc p cross join lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
  where p.pronamespace='studio_personal_private'::regnamespace and a.grantee=0 and a.privilege_type='EXECUTE') as safe`;
const errors={'40001':'CONFLICT','23505':'CONFLICT','54000':'CAPACITY','42501':'ACCESS_DENIED','23503':'ACCESS_DENIED','23514':'INVALID_ARGUMENTS','22023':'INVALID_ARGUMENTS'};
const boundedInt=(n,max)=>Number.isSafeInteger(n)&&n>=1&&n<=max;
const denied=()=>new CollaborationError('ACCESS_DENIED');
export async function personalDeadline(fn,ms){
 let timer;
 try{return await Promise.race([Promise.resolve().then(fn),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new CollaborationError('UNAVAILABLE')),ms)})]);}
 finally{clearTimeout(timer);}
}
export function createPersonalProjectsStore({pool,verifyLiveSession}){
 const p=pool?.options;
 if(typeof pool?.connect!=='function'||typeof verifyLiveSession!=='function'||p?.user!=='studio_collab_runtime_backend'||
  p.database!=='veyrost_studio'||!boundedInt(p.max,2)||!boundedInt(p.connectionTimeoutMillis,5000)||!boundedInt(p.query_timeout,6500)||
  p.ssl?.rejectUnauthorized!==true||!(typeof p.ssl.ca==='string'||Buffer.isBuffer(p.ssl.ca))||!p.ssl.ca.length)
  throw Error('Restricted Studio personal-project pool required');
 async function run(session,value,allowed){
  if(!validPersonalAction(value))throw new CollaborationError('INVALID_ARGUMENTS');
  const identity=collaborationIdentity(session),deadline=Date.now()+8000;
  const permitted=()=>Date.now()<deadline&&allowed()&&!!collaborationIdentity(identity);
  if(!permitted())throw denied();
  let expired=false,connection,committed=false;
  const pending=Promise.resolve().then(()=>pool.connect()).then(c=>{if(expired)c.release(true);else connection=c;return c;});
  try{
   const c=await personalDeadline(()=>pending,5000);
   if(!permitted())throw denied();
   requirePostgresTls(c);
   await c.query('begin');
   await c.query('set local role studio_collab_runtime');
   await c.query("set local statement_timeout='5s'");
   await c.query("set local lock_timeout='2s'");
   await c.query("set local idle_in_transaction_session_timeout='10s'");
   if((await c.query(catalog)).rows[0]?.safe!==true)throw denied();
   await c.query("select set_config('studio_collab.subject_id',$1,true),set_config('studio_repo.owner_id',$1,true),set_config('studio_collab.session_id',$2,true),set_config('studio_collab.expires_at',$3,true),set_config('studio_collab.mfa_at',$4,true)",
    [identity.ownerId,identity.sessionId,String(identity.expiresAt),String(identity.mfaAt)]);
   const live=()=>personalDeadline(()=>verifyLiveSession(c,identity),Math.min(3500,Math.max(1,deadline-Date.now())));
   if(!permitted()||await live()!==true||!permitted())throw denied();
   const {action,...input}=value;
   const result=(await c.query('select studio_personal_private.command($1,$2::jsonb) as result',[action,JSON.stringify(input)])).rows[0]?.result;
   if(!validPersonalResult(result,value)||Buffer.byteLength(JSON.stringify(result))>65536)throw new CollaborationError('INTEGRITY');
   if(!permitted()||await live()!==true||!permitted())throw denied();
   await c.query('commit');committed=true;
   if(!permitted())throw denied();
   return result;
  }catch(error){
   expired=true;
   if(connection&&!committed)try{await connection.query('rollback')}catch{}
   if(error instanceof CollaborationError)throw error;
   throw new CollaborationError(Object.hasOwn(errors,error?.code)?errors[error.code]:'UNAVAILABLE');
  }finally{if(connection)connection.release(committed?undefined:true);}
 }
 return Object.freeze({run});
}
