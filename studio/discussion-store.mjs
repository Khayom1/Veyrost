import {collaborationIdentity,CollaborationError} from './collaboration-store.mjs';
import {requirePostgresTls} from './postgres-transport.mjs';

const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v);
const text=(v,min,max)=>typeof v==='string'&&v.isWellFormed()&&v.length>=min&&v.length<=max&&!/[\x00-\x1f\x7f]/.test(v);
const body=v=>typeof v==='string'&&v.isWellFormed()&&v.trim().length>0&&new TextEncoder().encode(v).length<=2048&&!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(v);
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const cursor=v=>Number.isInteger(v)&&v>=0&&v<=128;
const revision=v=>Number.isInteger(v)&&v>=1&&v<=66;
const nullableId=v=>v===null||uuid(v);
const slug=v=>text(v,4,40)&&/^[a-z][a-z0-9-]{2,38}[a-z0-9]$/.test(v);
const name=v=>text(v,1,80)&&v.trim().length>0;
export function validDiscussionAction(v){
 if(!v||typeof v!=='object')return false;
 const shape=(...keys)=>exact(v,['action',...keys]),ch=()=>uuid(v.channelId),org=()=>uuid(v.orgId);
 switch(v.action){
  case 'channels':case 'blocks':return shape('orgId')&&org();
  case 'create_channel':return shape('orgId','teamId','slug','name')&&org()&&nullableId(v.teamId)&&slug(v.slug)&&name(v.name);
  case 'block':case 'unblock':return shape('orgId','subjectId')&&org()&&uuid(v.subjectId);
  case 'messages':return shape('channelId','cursor','threadId')&&ch()&&cursor(v.cursor)&&nullableId(v.threadId);
  case 'search':return shape('channelId','cursor','query')&&ch()&&cursor(v.cursor)&&text(v.query,2,80);
  case 'post':return shape('channelId','parentId','body','idempotencyKey')&&ch()&&nullableId(v.parentId)&&body(v.body)&&uuid(v.idempotencyKey);
  case 'edit':return shape('channelId','messageId','revision','body')&&ch()&&uuid(v.messageId)&&revision(v.revision)&&body(v.body);
  case 'tombstone':return shape('channelId','messageId','revision')&&ch()&&uuid(v.messageId)&&revision(v.revision);
  case 'mark_read':return shape('channelId','cursor')&&ch()&&cursor(v.cursor);
  case 'channel_settings':return shape('channelId','revision','name','archived')&&ch()&&revision(v.revision)&&name(v.name)&&typeof v.archived==='boolean';
  case 'report':return shape('channelId','messageId','reason')&&ch()&&uuid(v.messageId)&&['spam','harassment','other'].includes(v.reason);
  case 'reports':return shape('channelId','cursor')&&ch()&&cursor(v.cursor);
  case 'audit':return shape('channelId')&&ch();
  case 'resolve_report':return shape('channelId','reportId','state')&&ch()&&uuid(v.reportId)&&['resolved','dismissed'].includes(v.state);
  default:return false;
 }
}
const errors={'40001':'CONFLICT','23505':'CONFLICT','54000':'CAPACITY','42501':'ACCESS_DENIED','23503':'ACCESS_DENIED','23514':'INVALID_ARGUMENTS','22023':'INVALID_ARGUMENTS'};
const fail=code=>new CollaborationError(code);
async function timeout(work,ms){
 let timer;
 try{return await Promise.race([Promise.resolve().then(work),new Promise((_,reject)=>{timer=setTimeout(()=>reject(fail('UNAVAILABLE')),ms)})])}
 finally{clearTimeout(timer)}
}
const catalog="select\n session_user='studio_collab_runtime_backend' and current_user='studio_collab_runtime'\n and current_database()='veyrost_studio' and current_setting('server_version_num')::int>=170000\n and to_regnamespace('auth') is null\n and (select count(*)=2 and bool_and(not (rolsuper or rolinherit or rolbypassrls or rolcreaterole or rolcreatedb or rolreplication)\n  and rolcanlogin=(rolname=session_user)) from pg_roles where rolname in (session_user,current_user))\n and not exists(select from pg_roles r where r.rolname not in (session_user,current_user) and pg_has_role(session_user,r.oid,'MEMBER'))\n and not pg_has_role(current_user,'studio_collab_owner','MEMBER')\n and (select count(*)=1 and bool_and(not (rolcanlogin or rolsuper or rolinherit or rolbypassrls or rolcreaterole or rolcreatedb or rolreplication))\n  from pg_roles where rolname='studio_collab_owner')\n and not has_database_privilege(session_user,current_database(),'CREATE')\n and not has_schema_privilege(current_user,'studio_collab_private','CREATE')\n and not has_schema_privilege(session_user,'studio_collab_private','CREATE')\n and (select count(*)=6 and bool_and(c.relrowsecurity and c.relforcerowsecurity and c.relowner='studio_collab_owner'::regrole\n  and c.relname=any(array['organizations','memberships','teams','team_members','invitations','audit']))\n  from pg_class c where c.relnamespace='studio_collab_private'::regnamespace and c.relkind in ('r','p'))\n and not exists(select from pg_class c where c.relnamespace='studio_collab_private'::regnamespace and c.relkind in ('r','p') and\n  (has_table_privilege(session_user,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')\n  or has_any_column_privilege(session_user,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')\n  or has_table_privilege(current_user,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')\n  or has_any_column_privilege(current_user,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')))\n and (select count(*)=6 and bool_and(polroles=array['studio_collab_owner'::regrole::oid] and polcmd='*' and polpermissive)\n  from pg_policy where polrelid in (select oid from pg_class where relnamespace='studio_collab_private'::regnamespace))\n and (select prosecdef and proowner='studio_collab_owner'::regrole and proconfig @> array['search_path=\"\"','row_security=on']\n  from pg_proc where oid='studio_collab_private.command(text,jsonb)'::regprocedure)\n and not exists(select from pg_proc p where p.pronamespace='studio_collab_private'::regnamespace\n  and has_function_privilege(session_user,p.oid,'EXECUTE'))\n and not exists(select from pg_proc p where p.pronamespace='studio_collab_private'::regnamespace\n  and has_function_privilege(current_user,p.oid,'EXECUTE') and p.oid<>'studio_collab_private.command(text,jsonb)'::regprocedure)\n and not exists(select from pg_proc p cross join lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a\n  where p.pronamespace='studio_collab_private'::regnamespace and a.grantee=0 and a.privilege_type='EXECUTE')\n and (select count(*)=6 and bool_and(relrowsecurity and relforcerowsecurity and relowner='studio_collab_owner'::regrole)\n  from pg_class where relnamespace='studio_discussion_private'::regnamespace and relkind in ('r','p'))\n and (select count(*)=6 and bool_and(polroles=array['studio_collab_owner'::regrole::oid] and polcmd='*' and polpermissive)\n  from pg_policy where polrelid in(select oid from pg_class where relnamespace='studio_discussion_private'::regnamespace))\n and not has_schema_privilege(current_user,'studio_discussion_private','CREATE')\n and not has_schema_privilege(session_user,'studio_discussion_private','CREATE')\n and not exists(select from pg_class c where c.relnamespace='studio_discussion_private'::regnamespace and c.relkind in('r','p') and\n  (has_table_privilege(session_user,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')\n  or has_any_column_privilege(session_user,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')\n  or has_table_privilege(current_user,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')\n  or has_any_column_privilege(current_user,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')))\n and (select prosecdef and proowner='studio_collab_owner'::regrole and proconfig @> array['search_path=\"\"','row_security=on']\n  from pg_proc where oid='studio_discussion_private.command(text,jsonb)'::regprocedure)\n and not exists(select from pg_proc p where p.pronamespace='studio_discussion_private'::regnamespace and has_function_privilege(session_user,p.oid,'EXECUTE'))\n and not exists(select from pg_proc p where p.pronamespace='studio_discussion_private'::regnamespace and has_function_privilege(current_user,p.oid,'EXECUTE')\n  and p.oid<>'studio_discussion_private.command(text,jsonb)'::regprocedure)\n and not exists(select from pg_proc p cross join lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a\n  where p.pronamespace='studio_discussion_private'::regnamespace and a.grantee=0 and a.privilege_type='EXECUTE')\n as safe";

// Reuse the private collaboration pool, never an owner/identity writer pool.
// Connection and query deadlines are mandatory, not inferred from documentation.
export function createDiscussionStore({pool,verifyLiveSession}){
 const o=pool?.options;
 if(typeof pool?.connect!=='function'||typeof verifyLiveSession!=='function'||!o||
  !Number.isInteger(o.max)||o.max<1||o.max>2||!Number.isInteger(o.connectionTimeoutMillis)||o.connectionTimeoutMillis<1||o.connectionTimeoutMillis>5000||
  !Number.isInteger(o.query_timeout)||o.query_timeout<1||o.query_timeout>6500)throw Error('Bounded private collaboration pool required');
 let inFlight=0;
 async function run(session,value,stillAllowed=()=>true){
  if(!validDiscussionAction(value))throw fail('INVALID_ARGUMENTS');
  const identity=collaborationIdentity(session);
  if(!identity||stillAllowed()!==true)throw fail('ACCESS_DENIED');
  if(inFlight>=2)throw fail('CAPACITY');
  inFlight++;
  let c,committed=false,abandoned=false;
  const pending=Promise.resolve().then(()=>pool.connect());
  pending.then(conn=>{if(abandoned)conn.release(true)},()=>{});
  try{
   c=await timeout(()=>pending,5000);
   requirePostgresTls(c);
   await c.query('begin');
   await c.query('set local role studio_collab_runtime');
   await c.query("set local statement_timeout='5s'");
   await c.query("set local lock_timeout='2s'");
   await c.query("set local idle_in_transaction_session_timeout='10s'");
   if((await c.query(catalog)).rows[0]?.safe!==true)throw fail('ACCESS_DENIED');
   await c.query("select set_config('studio_collab.subject_id',$1,true),set_config('studio_repo.owner_id',$1,true),set_config('studio_collab.session_id',$2,true),set_config('studio_collab.expires_at',$3,true),set_config('studio_collab.mfa_at',$4,true)",
    [identity.ownerId,identity.sessionId,String(identity.expiresAt),String(identity.mfaAt)]);
   if(await timeout(()=>verifyLiveSession(c,identity),4000)!==true||!collaborationIdentity(identity)||stillAllowed()!==true)throw fail('ACCESS_DENIED');
   const {action,...input}=value;
   const result=(await c.query('select studio_discussion_private.command($1,$2::jsonb) as result',[action,JSON.stringify(input)])).rows[0]?.result;
   if(!result||result.subjectId!==identity.ownerId||new TextEncoder().encode(JSON.stringify(result)).length>131072)throw fail('INTEGRITY');
   if(await timeout(()=>verifyLiveSession(c,identity),4000)!==true||!collaborationIdentity(identity)||stillAllowed()!==true)throw fail('ACCESS_DENIED');
   await c.query('commit');committed=true;
   return result;
  }catch(error){
   if(c)try{await c.query('rollback')}catch{}
   if(error instanceof CollaborationError)throw error;
   throw fail(errors[error?.code]||'UNAVAILABLE');
  }finally{
   abandoned=true;
   c?.release(committed?undefined:true);inFlight--;
  }
 }
 return Object.freeze({run});
}
