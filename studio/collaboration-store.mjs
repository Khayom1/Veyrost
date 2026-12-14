import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {cloudIdentity} from './cloud-repository-store.mjs';
import {requirePostgresTls} from './postgres-transport.mjs';

export const collaborationRoles=Object.freeze(['owner','administrator','maintainer','developer','reviewer','readonly']);
const teamRoles=collaborationRoles.slice(2);
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v);
const exact=(v,keys)=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const text=(v,min,max)=>typeof v==='string'&&v.isWellFormed()&&v.length>=min&&v.length<=max&&!/[\x00-\x1f\x7f]/.test(v);
const slug=v=>text(v,4,40)&&/^[a-z][a-z0-9-]{2,38}[a-z0-9]$/.test(v);
const named=v=>text(v,1,80)&&v.trim().length>0;
const revision=v=>Number.isInteger(v)&&v>=1&&v<=4096;
const secret=v=>typeof v==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.[A-Za-z0-9_-]{43}$/.test(v);
export function validCollaborationAction(v){
 if(!v||typeof v!=='object')return false;
 const org=()=>uuid(v.orgId), edit=()=>org()&&revision(v.revision);
 const shape=(...keys)=>exact(v,['action',...keys]);
 switch(v.action){
  case 'list':case 'inbox':return shape();
  case 'get':return shape('orgId')&&org();
  case 'create':return shape('slug','name','description')&&slug(v.slug)&&named(v.name)&&text(v.description,0,500);
  case 'settings':return shape('orgId','revision','name','description')&&edit()&&named(v.name)&&text(v.description,0,500);
  case 'invite':return shape('orgId','revision','recipient','role','hours')&&edit()&&uuid(v.recipient)&&collaborationRoles.slice(1).includes(v.role)&&Number.isInteger(v.hours)&&v.hours>=1&&v.hours<=168;
  case 'accept':return shape('token')&&secret(v.token);
  case 'decline':return shape('inviteId')&&uuid(v.inviteId);
  case 'revoke_invitation':return shape('orgId','revision','inviteId')&&edit()&&uuid(v.inviteId);
  case 'member_role':return shape('orgId','revision','subjectId','role','confirmation')&&edit()&&uuid(v.subjectId)&&collaborationRoles.includes(v.role)&&slug(v.confirmation);
  case 'remove_member':return shape('orgId','revision','subjectId')&&edit()&&uuid(v.subjectId);
  case 'leave':return shape('orgId','revision')&&edit();
  case 'create_team':return shape('orgId','revision','slug','name')&&edit()&&slug(v.slug)&&named(v.name);
  case 'team_settings':return shape('orgId','revision','teamId','name')&&edit()&&uuid(v.teamId)&&named(v.name);
  case 'team_member':return shape('orgId','revision','teamId','subjectId','role')&&edit()&&uuid(v.teamId)&&uuid(v.subjectId)&&teamRoles.includes(v.role);
  case 'remove_team_member':return shape('orgId','revision','teamId','subjectId')&&edit()&&uuid(v.teamId)&&uuid(v.subjectId);
  case 'delete_team':return shape('orgId','revision','teamId')&&edit()&&uuid(v.teamId);
  default:return false;
 }
}
export class CollaborationError extends Error{
 constructor(code){super(code);this.code=code}
}
export function collaborationIdentity(value){
 const now=Date.now(),i=cloudIdentity(value,now);
 return i&&i.mfaAt+300000>now?i:null;
}
const denied=()=>new CollaborationError('ACCESS_DENIED');
const sqlErrors={'40001':'CONFLICT','23505':'CONFLICT','54000':'CAPACITY','42501':'ACCESS_DENIED','23503':'ACCESS_DENIED','23514':'INVALID_ARGUMENTS','22023':'INVALID_ARGUMENTS'};
const hash=v=>createHash('sha256').update(v).digest('hex');
const catalog=String.raw`select
 session_user='studio_collab_runtime_backend' and current_user='studio_collab_runtime'
 and current_database()='veyrost_studio' and current_setting('server_version_num')::int>=170000
 and to_regnamespace('auth') is null
 and (select count(*)=2 and bool_and(not (rolsuper or rolinherit or rolbypassrls or rolcreaterole or rolcreatedb or rolreplication)
  and rolcanlogin=(rolname=session_user)) from pg_roles where rolname in (session_user,current_user))
 and not exists(select from pg_roles r where r.rolname not in (session_user,current_user) and pg_has_role(session_user,r.oid,'MEMBER'))
 and not pg_has_role(current_user,'studio_collab_owner','MEMBER')
 and (select count(*)=1 and bool_and(not (rolcanlogin or rolsuper or rolinherit or rolbypassrls or rolcreaterole or rolcreatedb or rolreplication))
  from pg_roles where rolname='studio_collab_owner')
 and not has_database_privilege(session_user,current_database(),'CREATE')
 and not has_schema_privilege(current_user,'studio_collab_private','CREATE')
 and not has_schema_privilege(session_user,'studio_collab_private','CREATE')
 and (select count(*)=6 and bool_and(c.relrowsecurity and c.relforcerowsecurity and c.relowner='studio_collab_owner'::regrole
  and c.relname=any(array['organizations','memberships','teams','team_members','invitations','audit']))
  from pg_class c where c.relnamespace='studio_collab_private'::regnamespace and c.relkind in ('r','p'))
 and not exists(select from pg_class c where c.relnamespace='studio_collab_private'::regnamespace and c.relkind in ('r','p') and
  (has_table_privilege(session_user,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
  or has_any_column_privilege(session_user,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')
  or has_table_privilege(current_user,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
  or has_any_column_privilege(current_user,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')))
 and (select count(*)=6 and bool_and(polroles=array['studio_collab_owner'::regrole::oid] and polcmd='*' and polpermissive)
  from pg_policy where polrelid in (select oid from pg_class where relnamespace='studio_collab_private'::regnamespace))
 and (select prosecdef and proowner='studio_collab_owner'::regrole and proconfig @> array['search_path=""','row_security=on']
  from pg_proc where oid='studio_collab_private.command(text,jsonb)'::regprocedure)
 and not exists(select from pg_proc p where p.pronamespace='studio_collab_private'::regnamespace
  and has_function_privilege(session_user,p.oid,'EXECUTE'))
 and not exists(select from pg_proc p where p.pronamespace='studio_collab_private'::regnamespace
  and has_function_privilege(current_user,p.oid,'EXECUTE') and p.oid<>'studio_collab_private.command(text,jsonb)'::regprocedure)
 and not exists(select from pg_proc p cross join lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
  where p.pronamespace='studio_collab_private'::regnamespace and a.grantee=0 and a.privilege_type='EXECUTE')
 as safe`;

// This pool is a separate, private backend credential. Never expose it, accept
// SQL/roles/subject IDs from HTTP, or replace identity with an organization owner.
export function createCollaborationStore({pool,verifyLiveSession}){
 if(typeof pool?.connect!=='function'||typeof verifyLiveSession!=='function')throw Error('Private collaboration database and live verifier required');
 async function run(session,value,stillAllowed=()=>true){
  if(!validCollaborationAction(value))throw new CollaborationError('INVALID_ARGUMENTS');
  const identity=collaborationIdentity(session);
  if(!identity||stillAllowed()!==true)throw denied();
  const {action,...input}=value;
  let invitationToken;
  if(action==='invite'){
   const id=randomUUID(),raw=randomBytes(32).toString('base64url');
   invitationToken=id+'.'+raw;
   Object.assign(input,{inviteId:id,tokenHash:hash(raw),expiresAt:Date.now()+input.hours*3600000});delete input.hours;
  }
  if(action==='accept'){
   const [id,raw]=input.token.split('.');
   delete input.token;Object.assign(input,{inviteId:id,tokenHash:hash(raw)});
  }
  const c=await pool.connect();let committed=false;
  try{
   requirePostgresTls(c);
   await c.query('begin');
   await c.query('set local role studio_collab_runtime');
   await c.query("set local statement_timeout='5s'");
   await c.query("set local lock_timeout='2s'");
   await c.query("set local idle_in_transaction_session_timeout='10s'");
   const gate=await c.query(catalog);if(gate.rows[0]?.safe!==true)throw denied();
   await c.query(`select set_config('studio_collab.subject_id',$1,true),set_config('studio_repo.owner_id',$1,true),
    set_config('studio_collab.session_id',$2,true),set_config('studio_collab.expires_at',$3,true),set_config('studio_collab.mfa_at',$4,true)`,
    [identity.ownerId,identity.sessionId,String(identity.expiresAt),String(identity.mfaAt)]);
   if(await verifyLiveSession(c,identity)!==true||!collaborationIdentity(identity)||stillAllowed()!==true)throw denied();
   const {rows}=await c.query('select studio_collab_private.command($1,$2::jsonb) as result',[action,JSON.stringify(input)]);
   const result=rows[0]?.result;
   if(!result||typeof result!=='object'||JSON.stringify(result).length>262144)throw new CollaborationError('INTEGRITY');
   if(await verifyLiveSession(c,identity)!==true||!collaborationIdentity(identity)||stillAllowed()!==true)throw denied();
   await c.query('commit');committed=true;
   return invitationToken?{...result,token:invitationToken}:result;
  }catch(error){
   try{await c.query('rollback')}catch{}
   if(error instanceof CollaborationError)throw error;
   throw new CollaborationError(sqlErrors[error?.code]||'UNAVAILABLE');
  }finally{c.release(committed?undefined:true)}
 }
 return Object.freeze({run});
}
