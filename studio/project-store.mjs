import {collaborationIdentity,CollaborationError} from './collaboration-store.mjs';
import {requirePostgresTls} from './postgres-transport.mjs';
export const projectStatus=Object.freeze(['backlog','active','review','done']);
export const projectPriority=Object.freeze(['low','normal','high','urgent']);
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v);
const nullable=v=>v===null||uuid(v);
const text=(v,min,max,multi=false)=>typeof v==='string'&&v.isWellFormed()&&v.length>=min&&v.length<=max&&
 (min===0||v.trim().length>0)&&!(multi?/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/:/[\x00-\x1f\x7f]/).test(v);
const integer=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const exact=(v,keys)=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const date=v=>v===null||(typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&v>='2000-01-01'&&v<='2100-12-31'&&
 Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v);
export function validProjectAction(v){
 if(!v||typeof v!=='object'||!uuid(v.orgId))return false;
 const shape=(...keys)=>exact(v,['action','orgId',...keys]);
 const scope=()=>uuid(v.projectId),edit=()=>scope()&&integer(v.revision,1,4096);
 const issueFields=['title','body','status','priority','assignee','milestoneId','labelIds'];
 const issue=()=>text(v.title,1,160)&&text(v.body,0,4000,true)&&projectStatus.includes(v.status)&&projectPriority.includes(v.priority)&&
  nullable(v.assignee)&&nullable(v.milestoneId)&&Array.isArray(v.labelIds)&&v.labelIds.length<=8&&v.labelIds.every(uuid)&&new Set(v.labelIds).size===v.labelIds.length;
 switch(v.action){
  case 'list':return shape();
  case 'create':return shape('name','description')&&text(v.name,1,80)&&text(v.description,0,500);
  case 'board':{
  const keys=['projectId','after','query','status'];
  const f=v.filters;
  return (shape(...keys)||(shape(...keys,'filters')&&exact(f,['priority','assignment','labelId','milestoneId'])&&
   ['',...projectPriority].includes(f.priority)&&['','mine','unassigned'].includes(f.assignment)&&nullable(f.labelId)&&nullable(f.milestoneId)))&&
   scope()&&integer(v.after,0,128)&&text(v.query,0,80)&&['',...projectStatus].includes(v.status);
 }
  case 'issue':return shape('projectId','issueId','after')&&scope()&&uuid(v.issueId)&&integer(v.after,0,64);
  case 'settings':return shape('projectId','revision','name','description','archived')&&edit()&&text(v.name,1,80)&&text(v.description,0,500)&&typeof v.archived==='boolean';
  case 'label':return shape('projectId','revision','labelId','name','color')&&edit()&&nullable(v.labelId)&&text(v.name,1,28)&&typeof v.color==='string'&&/^#[0-9a-f]{6}$/.test(v.color);
  case 'milestone':return shape('projectId','revision','milestoneId','title','dueOn','closed')&&edit()&&nullable(v.milestoneId)&&text(v.title,1,80)&&date(v.dueOn)&&typeof v.closed==='boolean';
  case 'create_issue':return shape('projectId','revision',...issueFields)&&edit()&&issue();
  case 'edit_issue':return shape('projectId','revision','issueId','issueRevision',...issueFields)&&edit()&&uuid(v.issueId)&&integer(v.issueRevision,1,4096)&&issue();
  case 'comment':return shape('projectId','revision','issueId','body')&&edit()&&uuid(v.issueId)&&text(v.body,1,2000,true);
  case 'edit_comment':return shape('projectId','revision','issueId','number','commentRevision','body')&&edit()&&uuid(v.issueId)&&integer(v.number,1,64)&&integer(v.commentRevision,1,4096)&&text(v.body,1,2000,true);
  default:return false;
 }
}
const catalog=String.raw`select
 session_user='studio_collab_runtime_backend' and current_user='studio_collab_runtime'
 and current_database()='veyrost_studio' and current_setting('server_version_num')::int>=170000
 and to_regnamespace('auth') is null
 and (select count(*)=3 and bool_and(not(rolsuper or rolinherit or rolbypassrls or rolcreaterole or rolcreatedb or rolreplication)
  and rolcanlogin=(rolname=session_user)) from pg_roles where rolname in (session_user,current_user,'studio_collab_owner'))
 and not exists(select from pg_roles r where r.rolname not in (session_user,current_user) and pg_has_role(session_user,r.oid,'MEMBER'))
 and not pg_has_role(current_user,'studio_collab_owner','MEMBER')
 and not has_database_privilege(session_user,current_database(),'CREATE')
 and not exists(select from pg_namespace n where n.nspname in ('studio_collab_private','studio_project_private') and
  (has_schema_privilege(session_user,n.oid,'CREATE') or has_schema_privilege(current_user,n.oid,'CREATE')))
 and (select count(*)=6 and bool_and(c.relrowsecurity and c.relforcerowsecurity and c.relowner='studio_collab_owner'::regrole
  and c.relname=any(array['projects','labels','milestones','issues','comments','events']))
  from pg_class c where c.relnamespace='studio_project_private'::regnamespace and c.relkind in ('r','p'))
 and (select count(*)=6 and bool_and(c.relrowsecurity and c.relforcerowsecurity and c.relowner='studio_collab_owner'::regrole
  and c.relname=any(array['organizations','memberships','teams','team_members','invitations','audit']))
  from pg_class c where c.relnamespace='studio_collab_private'::regnamespace and c.relkind in ('r','p'))
 and not exists(select from pg_class c where c.relnamespace in ('studio_project_private'::regnamespace,'studio_collab_private'::regnamespace) and c.relkind in ('r','p') and
  (has_table_privilege(session_user,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
   or has_any_column_privilege(session_user,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')
   or has_table_privilege(current_user,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
   or has_any_column_privilege(current_user,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')))
 and (select count(*)=12 and bool_and(polroles=array['studio_collab_owner'::regrole::oid] and polcmd='*' and polpermissive)
  from pg_policy where polrelid in (select oid from pg_class where relnamespace in ('studio_project_private'::regnamespace,'studio_collab_private'::regnamespace)))
 and (select count(*)=2 and bool_and(prosecdef and proowner='studio_collab_owner'::regrole and proconfig @> array['search_path=""','row_security=on'])
  from pg_proc where oid in ('studio_project_private.command(text,jsonb)'::regprocedure,'studio_collab_private.command(text,jsonb)'::regprocedure))
 and not exists(select from pg_proc p where p.pronamespace in ('studio_collab_private'::regnamespace,'studio_project_private'::regnamespace) and
  (has_function_privilege(session_user,p.oid,'EXECUTE') or
   (has_function_privilege(current_user,p.oid,'EXECUTE') and p.oid not in ('studio_project_private.command(text,jsonb)'::regprocedure,'studio_collab_private.command(text,jsonb)'::regprocedure))))
 and not exists(select from pg_proc p cross join lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
  where p.pronamespace in ('studio_collab_private'::regnamespace,'studio_project_private'::regnamespace) and a.grantee=0 and a.privilege_type='EXECUTE')
 as safe`;

const codes={'40001':'CONFLICT','23505':'CONFLICT','54000':'CAPACITY','42501':'ACCESS_DENIED','23503':'ACCESS_DENIED','23514':'INVALID_ARGUMENTS','22023':'INVALID_ARGUMENTS','22008':'INVALID_ARGUMENTS','22007':'INVALID_ARGUMENTS'};
export function createProjectStore({pool,verifyLiveSession}){
 if(typeof pool?.connect!=='function'||typeof verifyLiveSession!=='function')throw Error('Private project database and live verifier required');
 return Object.freeze({async run(session,value,stillAllowed=()=>true){
  if(!validProjectAction(value))throw new CollaborationError('INVALID_ARGUMENTS');
  const identity=collaborationIdentity(session);
  const permitted=()=>!!collaborationIdentity(identity)&&stillAllowed()===true;
  if(!identity||!permitted())throw new CollaborationError('ACCESS_DENIED');
  const {action,...input}=value,c=await pool.connect();let committed=false;
  try{
   requirePostgresTls(c);
   await c.query('begin');
   await c.query('set local role studio_collab_runtime');
   await c.query("set local statement_timeout='5s'");
   await c.query("set local lock_timeout='2s'");
   await c.query("set local idle_in_transaction_session_timeout='10s'");
   if((await c.query(catalog)).rows[0]?.safe!==true)throw new CollaborationError('ACCESS_DENIED');
   await c.query("select set_config('studio_collab.subject_id',$1,true),set_config('studio_repo.owner_id',$1,true),set_config('studio_collab.session_id',$2,true),set_config('studio_collab.expires_at',$3,true),set_config('studio_collab.mfa_at',$4,true)",
    [identity.ownerId,identity.sessionId,String(identity.expiresAt),String(identity.mfaAt)]);
   if(await verifyLiveSession(c,identity)!==true||!permitted())throw new CollaborationError('ACCESS_DENIED');
   const result=(await c.query('select studio_project_private.command($1,$2::jsonb) as result',[action,JSON.stringify(input)])).rows[0]?.result;
   if(!result||typeof result!=='object'||Buffer.byteLength(JSON.stringify(result))>262144)throw new CollaborationError('INTEGRITY');
   if(await verifyLiveSession(c,identity)!==true||!permitted())throw new CollaborationError('ACCESS_DENIED');
   await c.query('commit');committed=true;return result;
  }catch(error){
   try{await c.query('rollback')}catch{}
   if(error instanceof CollaborationError)throw error;
   throw new CollaborationError(codes[error?.code]||'UNAVAILABLE');
  }finally{c.release(committed?undefined:true)}
 }});
}
