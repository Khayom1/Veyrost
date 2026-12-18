import {createHash} from 'node:crypto';
import {GitStoreError,nativeGitIdentity,gitUuid} from './native-git-store.mjs';
import {createNativeGitTransaction} from './native-git-collaboration-store.mjs';
import {gitOid,gitBranch,gitRefs,gitLimits,inspectGitBundle} from './native-git-pack.mjs';
import {validateChangeLinksAction,changeLinksLimits} from './change-links-policy.mjs';

const fail=code=>{throw new GitStoreError(code)};
const exact=(v,keys)=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const integer=(v,max,min=1)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const text=(v,max)=>typeof v==='string'&&v.isWellFormed()&&[...v].length<=max&&!/[\x00-\x1f\x7f]/.test(v);
const date=v=>typeof v==='string'&&v.length<=40&&Number.isFinite(Date.parse(v));
const pick=(v,keys)=>Object.fromEntries(keys.map(k=>[k,v[k]]));
const scopeKeys=['orgId','projectId','issueId','projectRevision','issueRevision'];
function scope(v){
 if(!exact(v,scopeKeys)||!scopeKeys.slice(0,3).every(k=>gitUuid(v[k]))||!integer(v.projectRevision,4096)||!integer(v.issueRevision,4096))fail('INTEGRITY');
 return pick(v,scopeKeys);
}
function pull(v){
 const keys=['pullId','number','title','status','sourceRef','reviewEpoch','sourceOid','targetOid','mergedOid','stale'];
 if(!exact(v,keys)||!gitUuid(v.pullId)||!integer(v.number,64)||!text(v.title,120)||!v.title.trim()||
  !['open','approved','closed','merged'].includes(v.status)||!gitBranch(v.sourceRef)||!integer(v.reviewEpoch,128)||
  !gitOid(v.sourceOid)||!gitOid(v.targetOid)||!(v.mergedOid===null||gitOid(v.mergedOid))||typeof v.stale!=='boolean')fail('INTEGRITY');
 return pick(v,keys);
}
function link(v){
 const keys=['linkId','revision','state','createdAt','removedAt','issue','target','canRemove'];
 const issueKeys=[...scopeKeys,'projectName','number','title','status','projectArchived'];
 const targetKeys=['repositoryId','repositoryRevision','repositoryName','repositoryArchived','kind','oid','pullId','number','title','status'];
 if(!exact(v,keys)||!gitUuid(v.linkId)||!integer(v.revision,2)||!date(v.createdAt)||typeof v.canRemove!=='boolean'||
  (v.revision===1?(v.state!=='active'||v.removedAt!==null):(v.state!=='removed'||!date(v.removedAt)||v.canRemove)))fail('INTEGRITY');
 const i=v.issue,t=v.target;
 if(!exact(i,issueKeys)||!scopeKeys.slice(0,3).every(k=>gitUuid(i[k]))||!integer(i.projectRevision,4096)||!integer(i.issueRevision,4096)||
  !text(i.projectName,80)||!integer(i.number,128)||!text(i.title,160)||!['backlog','active','review','done'].includes(i.status)||
  typeof i.projectArchived!=='boolean'||i.projectArchived&&v.canRemove)fail('INTEGRITY');
 if(!exact(t,targetKeys)||!gitUuid(t.repositoryId)||!integer(t.repositoryRevision,128)||!text(t.repositoryName,60)||
  typeof t.repositoryArchived!=='boolean'||!['commit','pull'].includes(t.kind))fail('INTEGRITY');
 if(t.kind==='commit'?!gitOid(t.oid)||[t.pullId,t.number,t.title,t.status].some(x=>x!==null):
  t.oid!==null||!gitUuid(t.pullId)||!integer(t.number,64)||!text(t.title,120)||!['open','approved','closed','merged'].includes(t.status))fail('INTEGRITY');
 return {...pick(v,keys.filter(k=>!['issue','target'].includes(k))),issue:pick(i,issueKeys),target:pick(t,targetKeys)};
}
function receipt(v){
 const keys=['operationId','action','linkId','revision','createdAt'];
 if(!exact(v,keys)||!gitUuid(v.operationId)||!gitUuid(v.linkId)||!['attachCommit','attachPull','remove'].includes(v.action)||
  v.revision!==(v.action==='remove'?2:1)||!date(v.createdAt))fail('INTEGRITY');
 return pick(v,keys);
}
function page(rows,next){
 if(!Array.isArray(rows)||rows.length>16||!(next===null||gitUuid(next)))fail('INTEGRITY');
 const result=rows.map(link);
 if(result.some((v,i)=>v.state!=='active'||i>0&&result[i-1].linkId>=v.linkId)||
  next!==null&&(result.length!==16||result.at(-1).linkId!==next))fail('INTEGRITY');
 return result;
}
function projected(value,data,identity){
 if(!value||value.subjectId!==identity.ownerId)fail('ACCESS_DENIED');
 let result;const act=data.action;
 if(act==='capability'){
  if(!exact(value,['subjectId','enabled','limits'])||value.enabled!==true||!exact(value.limits,Object.keys(changeLinksLimits))||
   Object.keys(changeLinksLimits).some(k=>value.limits[k]!==changeLinksLimits[k]))fail('INTEGRITY');
  result={subjectId:identity.ownerId,enabled:true,limits:{...changeLinksLimits}};
 }else if(['attachCommit','attachPull','remove','outcome'].includes(act)){
  if(!exact(value,['subjectId','receipt','link']))fail('INTEGRITY');
  if(value.receipt===null||value.link===null){
   if(act!=='outcome'||value.receipt!==null||value.link!==null)fail('INTEGRITY');
   result={subjectId:identity.ownerId,receipt:null,link:null};
  }else{
   const r=receipt(value.receipt),l=link(value.link);
   if(r.operationId!==data.operationId||r.linkId!==l.linkId||r.revision>l.revision||
    act!=='outcome'&&r.action!==act||act==='remove'&&l.linkId!==data.linkId||
    act==='attachCommit'&&(l.target.kind!=='commit'||l.target.oid!==data.oid||l.target.repositoryId!==data.repositoryId)||
    act==='attachPull'&&(l.target.kind!=='pull'||l.target.pullId!==data.pullId||l.target.repositoryId!==data.repositoryId))fail('INTEGRITY');
   result={subjectId:identity.ownerId,receipt:r,link:l};
  }
 }else if(act==='issueLinks'){
  if(!exact(value,['subjectId','scope','canAttach','links','nextCursor'])||typeof value.canAttach!=='boolean')fail('INTEGRITY');
  const s=scope(value.scope);
  if(scopeKeys.some(k=>s[k]!==data[k]))fail('CONFLICT');
  result={subjectId:identity.ownerId,scope:s,canAttach:value.canAttach,links:page(value.links,value.nextCursor),nextCursor:value.nextCursor};
 }else if(act==='targetLinks'){
  const targetKeys=['repositoryId','repositoryRevision','kind',data.kind==='commit'?'oid':'pullId'];
  if(!exact(value,['subjectId','scope','links','nextCursor'])||!exact(value.scope,targetKeys)||targetKeys.some(k=>value.scope[k]!==data[k]))fail('INTEGRITY');
  result={subjectId:identity.ownerId,scope:pick(value.scope,targetKeys),links:page(value.links,value.nextCursor),nextCursor:value.nextCursor};
 }else if(act==='repositories'){
  if(!exact(value,['subjectId','scope','canAttach','repositories','nextAfter'])||typeof value.canAttach!=='boolean'||
   !Array.isArray(value.repositories)||value.repositories.length>16||!(value.nextAfter===null||gitUuid(value.nextAfter)))fail('INTEGRITY');
  const s=scope(value.scope),keys=['repositoryId','name','archived','revision','refs'];
  if(scopeKeys.some(k=>s[k]!==data[k]))fail('CONFLICT');
  const repositories=value.repositories.map(v=>{
   if(!exact(v,keys)||!gitUuid(v.repositoryId)||!text(v.name,60)||typeof v.archived!=='boolean'||!integer(v.revision,128)||!gitRefs(v.refs))fail('INTEGRITY');
   return {...pick(v,keys),refs:{...v.refs}};
  });
  if(repositories.some((v,i)=>i>0&&repositories[i-1].repositoryId>=v.repositoryId)||
   value.nextAfter!==null&&(repositories.length!==16||repositories.at(-1).repositoryId!==value.nextAfter))fail('INTEGRITY');
  result={subjectId:identity.ownerId,scope:s,canAttach:value.canAttach,repositories,nextAfter:value.nextAfter};
 }else if(act==='candidates'){
  const history=data.kind==='commit',keys=['subjectId','scope','canAttach','repository',history?'commits':'pulls',...(history?['nextOffset']:[])];
  if(!exact(value,keys)||typeof value.canAttach!=='boolean')fail('INTEGRITY');
  const s=scope(value.scope),r=value.repository,rkeys=['repositoryId','revision',...(history?['ref','tipOid']:[])];
  if(scopeKeys.some(k=>s[k]!==data[k]))fail('CONFLICT');
  if(!exact(r,rkeys)||r.repositoryId!==data.repositoryId||r.revision!==data.repositoryRevision||
   history&&(r.ref!==data.ref||r.tipOid!==data.tipOid))fail('INTEGRITY');
  result={subjectId:identity.ownerId,scope:s,canAttach:value.canAttach,repository:pick(r,rkeys)};
  if(history){
   if(!Array.isArray(value.commits)||value.commits.length>25||!(value.nextOffset===null||
    integer(value.nextOffset,2048,0)&&value.nextOffset===data.offset+25&&value.commits.length===25))fail('INTEGRITY');
   result.commits=value.commits.map(v=>{
    if(!exact(v,['oid','subject'])||!gitOid(v.oid)||!text(v.subject,256)||Buffer.byteLength(v.subject)>256)fail('INTEGRITY');
    return {oid:v.oid,subject:v.subject};
   });result.nextOffset=value.nextOffset;
  }else{
   if(!Array.isArray(value.pulls)||value.pulls.length>64)fail('INTEGRITY');
   result.pulls=value.pulls.map(pull);
   if(result.pulls.some((v,i)=>i>0&&result.pulls[i-1].number<=v.number))fail('INTEGRITY');
  }
 }else if(act==='resolve'){
  if(!exact(value,['subjectId','link','canOpenIssue','canOpenTarget','commit','pull'])||
   typeof value.canOpenIssue!=='boolean'||typeof value.canOpenTarget!=='boolean')fail('INTEGRITY');
  const l=link(value.link);
  if(l.linkId!==data.linkId||value.canOpenIssue!==(l.state==='active'))fail('INTEGRITY');
  let commit=null,pr=null;
  if(l.state==='removed'){
   if(value.canOpenTarget||value.commit!==null||value.pull!==null)fail('INTEGRITY');
  }else if(l.target.kind==='commit'){
   if(value.pull!==null||value.canOpenTarget!==(value.commit!==null))fail('INTEGRITY');
   if(value.commit!==null){
    if(!exact(value.commit,['oid','ref','tipOid'])||value.commit.oid!==l.target.oid||!gitBranch(value.commit.ref)||!gitOid(value.commit.tipOid))fail('INTEGRITY');
    commit=pick(value.commit,['oid','ref','tipOid']);
   }
  }else{
   if(value.commit!==null||!value.canOpenTarget)fail('INTEGRITY');
   pr=pull(value.pull);if(pr.pullId!==l.target.pullId)fail('INTEGRITY');
  }
  result={subjectId:identity.ownerId,link:l,canOpenIssue:value.canOpenIssue,canOpenTarget:value.canOpenTarget,commit,pull:pr};
 }else fail('INVALID_ARGUMENTS');
 if(Buffer.byteLength(JSON.stringify(result))>changeLinksLimits.responseBytes)fail('CAPACITY');
 return result;
}

// Resolve foreign-schema signatures via pg_proc OIDs, not regprocedure casts:
// the native Git runtime intentionally has no USAGE in those schemas.
const catalog=String.raw`select
 has_schema_privilege(current_user,'studio_change_links_private','USAGE')
 and not exists(select from pg_namespace n where n.nspname in ('studio_project_private','studio_change_links_private') and
  (has_schema_privilege(current_user,n.oid,'CREATE') or has_schema_privilege(session_user,n.oid,'CREATE')))
 and not exists(select from pg_namespace n cross join lateral aclexplode(coalesce(n.nspacl,acldefault('n',n.nspowner))) a
  where n.nspname in ('studio_project_private','studio_change_links_private') and a.grantee=0 and a.privilege_type in ('USAGE','CREATE'))
 and (select count(*)=2 and bool_and(not(rolsuper or rolinherit or rolbypassrls or rolcreaterole or rolcreatedb or rolreplication)
  and (rolname='studio_collab_runtime_backend' or not rolcanlogin))
  from pg_roles where rolname in ('studio_collab_runtime','studio_collab_runtime_backend'))
 and not exists(select from pg_roles r where r.rolname not in ('studio_collab_runtime','studio_collab_runtime_backend')
  and pg_has_role('studio_collab_runtime_backend',r.oid,'MEMBER'))
 and not pg_has_role('studio_collab_runtime','studio_collab_owner','MEMBER')
 and not has_database_privilege('studio_collab_runtime_backend',current_database(),'CREATE')
 and not has_database_privilege('studio_collab_runtime',current_database(),'CREATE')
 and not exists(select from pg_namespace n cross join unnest(array['studio_collab_runtime','studio_collab_runtime_backend']) roles(role_name)
  where n.nspname in ('studio_project_private','studio_collab_private','studio_change_links_private') and has_schema_privilege(roles.role_name,n.oid,'CREATE'))
 and (select count(*)=6 and bool_and(c.relrowsecurity and c.relforcerowsecurity and c.relowner='studio_collab_owner'::regrole
  and c.relname=any(array['organizations','memberships','teams','team_members','invitations','audit']))
  from pg_class c where c.relnamespace='studio_collab_private'::regnamespace and c.relkind in ('r','p'))
 and (select count(*)=6 and bool_and(c.relrowsecurity and c.relforcerowsecurity and c.relowner='studio_collab_owner'::regrole
  and c.relname=any(array['projects','labels','milestones','issues','comments','events']))
  from pg_class c where c.relnamespace='studio_project_private'::regnamespace and c.relkind in ('r','p'))
 and (select count(*)=3 and bool_and(c.relrowsecurity and c.relforcerowsecurity and c.relowner='studio_git_collab_owner'::regrole
  and c.relname=any(array['links','events','budget']))
  from pg_class c where c.relnamespace='studio_change_links_private'::regnamespace and c.relkind in ('r','p'))
 and not exists(select from pg_class c where c.relnamespace in ('studio_project_private'::regnamespace,'studio_change_links_private'::regnamespace)
  and c.relkind in ('r','p') and
  (has_table_privilege(session_user,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
   or has_any_column_privilege(session_user,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')
   or has_table_privilege(current_user,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
   or has_any_column_privilege(current_user,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')))
 and not exists(select from pg_class c cross join unnest(array['studio_collab_runtime','studio_collab_runtime_backend']) roles(role_name)
  where c.relnamespace in ('studio_project_private'::regnamespace,'studio_collab_private'::regnamespace,'studio_change_links_private'::regnamespace)
   and c.relkind in ('r','p') and
  (has_table_privilege(roles.role_name,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
   or has_any_column_privilege(roles.role_name,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')))
 and (select count(*)=6 and bool_and(polroles=array['studio_collab_owner'::regrole::oid] and polcmd='*' and polpermissive
  and pg_get_expr(polqual,polrelid)='true' and pg_get_expr(polwithcheck,polrelid)='true')
  from pg_policy where polrelid in(select oid from pg_class where relnamespace='studio_project_private'::regnamespace))
 and (select count(*)=3 and bool_and(polroles=array['studio_git_collab_owner'::regrole::oid] and polcmd='*' and polpermissive
  and pg_get_expr(polqual,polrelid)='true' and pg_get_expr(polwithcheck,polrelid)='true')
  from pg_policy where polrelid in(select oid from pg_class where relnamespace='studio_change_links_private'::regnamespace))
 and (select count(*)=2 and count(distinct p.pronamespace)=2
  and bool_and(p.prosecdef and p.proowner='studio_collab_owner'::regrole
   and p.proconfig @> array['search_path=""','row_security=on']
   and has_function_privilege('studio_collab_runtime',p.oid,'EXECUTE')
   and (p.pronamespace<>'studio_collab_private'::regnamespace or
    has_function_privilege('studio_collab_owner',p.oid,'EXECUTE')))
  from pg_proc p where p.pronamespace in ('studio_project_private'::regnamespace,'studio_collab_private'::regnamespace)
  and p.proname='command' and p.pronargs=2 and p.proargtypes[0]='text'::regtype and p.proargtypes[1]='jsonb'::regtype)
 and not exists(select from pg_proc p where p.pronamespace in ('studio_project_private'::regnamespace,'studio_collab_private'::regnamespace) and
  (p.proowner<>'studio_collab_owner'::regrole or has_function_privilege('studio_collab_runtime_backend',p.oid,'EXECUTE') or
   (has_function_privilege('studio_collab_runtime',p.oid,'EXECUTE') and not
    (p.proname='command' and p.pronargs=2 and p.proargtypes[0]='text'::regtype and p.proargtypes[1]='jsonb'::regtype))))
 and exists(select from pg_proc p where p.pronamespace='studio_collab_private'::regnamespace and p.proname='actor'
  and p.pronargs=0 and has_function_privilege('studio_collab_owner',p.oid,'EXECUTE'))
 and has_function_privilege('studio_git_collab_owner','studio_git_collab_private.org_context(uuid,uuid)','EXECUTE')
 and has_function_privilege('studio_git_collab_owner','studio_git_collab_private.actor()','EXECUTE')
 and has_function_privilege('studio_git_collab_owner','studio_git_collab_private.authority(uuid,uuid)','EXECUTE')
 and has_function_privilege('studio_git_collab_owner','studio_git_collab_private.pull_view(uuid,uuid)','EXECUTE')
 and has_function_privilege('studio_git_collab_owner','studio_git_private.valid_refs(jsonb)','EXECUTE')
 and not exists(select from pg_proc p where p.pronamespace='studio_project_private'::regnamespace and
  (p.proowner<>'studio_collab_owner'::regrole or has_function_privilege(session_user,p.oid,'EXECUTE') or has_function_privilege(current_user,p.oid,'EXECUTE')))
 and (select count(*)=4 and bool_and(prosecdef and proconfig @> array['search_path=""','row_security=on'])
  from pg_proc where oid in ('studio_change_links_private.command(jsonb)'::regprocedure,
   'studio_change_links_private.prepare(jsonb)'::regprocedure,'studio_change_links_private.publish(jsonb,jsonb,jsonb)'::regprocedure,
   'studio_change_links_private.project_context(uuid,uuid,uuid)'::regprocedure))
 and (select count(*)=17 and bool_and(
  proowner=case when proname='project_context' then 'studio_collab_owner'::regrole else 'studio_git_collab_owner'::regrole end
  and proconfig @> array['search_path=""','row_security=on']
  and prosecdef=(proname=any(array['command','prepare','publish','project_context']))
  and proretset=(proname='prepare')
  and prorettype=case when proname='prepare' then 'record'::regtype
   when proname=any(array['validate','enter','expect_scope','lock_links','record_event']) then 'void'::regtype
   when proname='fingerprint' then 'text'::regtype else 'jsonb'::regtype end
  and has_function_privilege('studio_git_collab_owner',oid,'EXECUTE')
  and oid=any(array['studio_change_links_private.validate(jsonb)'::regprocedure::oid,'studio_change_links_private.fingerprint(jsonb)'::regprocedure::oid,'studio_change_links_private.enter(uuid,boolean)'::regprocedure::oid,'studio_change_links_private.project_context(uuid,uuid,uuid)'::regprocedure::oid,'studio_change_links_private.repository_context(uuid,uuid)'::regprocedure::oid,'studio_change_links_private.expect_scope(jsonb,jsonb)'::regprocedure::oid,'studio_change_links_private.pull_candidate(uuid,uuid)'::regprocedure::oid,'studio_change_links_private.lock_links(uuid[])'::regprocedure::oid,'studio_change_links_private.link_view(uuid)'::regprocedure::oid,'studio_change_links_private.receipt(uuid,uuid)'::regprocedure::oid,'studio_change_links_private.replay(jsonb)'::regprocedure::oid,'studio_change_links_private.record_event(jsonb,uuid,integer,jsonb,timestamptz)'::regprocedure::oid,'studio_change_links_private.attach(jsonb,jsonb,jsonb,jsonb)'::regprocedure::oid,'studio_change_links_private.visible_page(uuid[],uuid)'::regprocedure::oid,'studio_change_links_private.command(jsonb)'::regprocedure::oid,'studio_change_links_private.prepare(jsonb)'::regprocedure::oid,'studio_change_links_private.publish(jsonb,jsonb,jsonb)'::regprocedure::oid]))
  from pg_proc where pronamespace='studio_change_links_private'::regnamespace)
 and has_function_privilege('studio_git_collab_owner','studio_change_links_private.project_context(uuid,uuid,uuid)','EXECUTE')
 and has_function_privilege(current_user,'studio_change_links_private.command(jsonb)','EXECUTE')
 and has_function_privilege(current_user,'studio_change_links_private.prepare(jsonb)','EXECUTE')
 and has_function_privilege(current_user,'studio_change_links_private.publish(jsonb,jsonb,jsonb)','EXECUTE')
 and not exists(select from pg_proc p where p.pronamespace='studio_change_links_private'::regnamespace and
  (has_function_privilege(session_user,p.oid,'EXECUTE')
   or has_function_privilege('studio_collab_runtime',p.oid,'EXECUTE')
   or has_function_privilege('studio_collab_runtime_backend',p.oid,'EXECUTE')
   or (has_function_privilege(current_user,p.oid,'EXECUTE') and p.oid not in (
    'studio_change_links_private.command(jsonb)'::regprocedure,'studio_change_links_private.prepare(jsonb)'::regprocedure,
    'studio_change_links_private.publish(jsonb,jsonb,jsonb)'::regprocedure))))
 and not exists(select from pg_proc p cross join lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
  where p.pronamespace in ('studio_project_private'::regnamespace,'studio_change_links_private'::regnamespace)
   and a.grantee=0 and a.privilege_type='EXECUTE')
 as safe`;

const requestKey=value=>JSON.stringify(Object.fromEntries(Object.keys(value).sort().map(k=>[k,value[k]])));
export function createChangeLinksStore({pool,verifyLiveSession}){
 const tx=createNativeGitTransaction({pool,verifyLiveSession}),preparations=new WeakMap();
 async function checked(session,operation,stillAllowed){
  return tx(session,async(c,identity)=>{
   if((await c.query(catalog)).rows[0]?.safe!==true)fail('ACCESS_DENIED');
   return operation(c,identity);
  },stillAllowed);
 }
 return Object.freeze({
  run(session,data,stillAllowed=()=>true){
   validateChangeLinksAction(data);
   return checked(session,async(c,identity)=>projected((await c.query(
    'select studio_change_links_private.command($1::jsonb) as result',[JSON.stringify(data)])).rows[0]?.result,data,identity),stillAllowed);
  },
  async prepare(session,data,stillAllowed=()=>true){
   validateChangeLinksAction(data);
   const identity=nativeGitIdentity(session);if(!identity)fail('ACCESS_DENIED');
   const value=await checked(session,async(c,current)=>{
    const row=(await c.query('select * from studio_change_links_private.prepare($1::jsonb)',[JSON.stringify(data)])).rows[0];
    const context=row?.context;
    if(context?.result!==undefined){
     if(!exact(context,['result'])||row.bundle!==null)fail('INTEGRITY');
     return {result:projected(context.result,data,current)};
    }
    if(!exact(context,['subjectId','action','fingerprint','scope','project','repository','link'])||context.subjectId!==current.ownerId||
     context.action!==data.action||typeof context.fingerprint!=='string'||!/^[0-9a-f]{64}$/.test(context.fingerprint))fail('INTEGRITY');
    scope(context.scope);
    const r=context.repository,rkeys=['repositoryId','custodian','name','archived','revision','refs','digest','authority'];
    if(!exact(r,rkeys)||!gitUuid(r.repositoryId)||!gitUuid(r.custodian)||!text(r.name,60)||typeof r.archived!=='boolean'||
     !integer(r.revision,128)||!gitRefs(r.refs)||typeof r.digest!=='string'||!/^[0-9a-f]{64}$/.test(r.digest)||
     typeof r.authority!=='string'||!/^acl:[1-9][0-9]{0,2}:org:[1-9][0-9]{0,3}$/.test(r.authority))fail('INTEGRITY');
    if(!Buffer.isBuffer(row.bundle)||row.bundle.length>gitLimits.bundle||
     createHash('sha256').update(row.bundle).digest('hex')!==r.digest)fail('INTEGRITY');
    inspectGitBundle(row.bundle,r.refs);
    if(data.action==='resolve')link(context.link);
    else if(context.link!==null)fail('INTEGRITY');
    return {context:JSON.parse(JSON.stringify(context)),snapshot:{repositoryId:r.repositoryId,revision:r.revision,
     refs:Object.freeze({...r.refs}),bundle:row.bundle,digest:r.digest}};
   },stillAllowed);
   if(value.result)return Object.freeze({result:value.result});
   const nativeRequest=data.action==='attachCommit'?{kind:'attach',ref:data.ref,oid:data.oid}:
    data.action==='resolve'?{kind:'resolve',oid:value.context.link.target.oid}:
    {kind:'history',ref:data.ref,tipOid:data.tipOid,offset:data.offset};
   const prepared=Object.freeze({snapshot:Object.freeze(value.snapshot),request:Object.freeze(nativeRequest)});
   preparations.set(prepared,{context:value.context,key:requestKey(data),ownerId:identity.ownerId,sessionId:identity.sessionId});
   return prepared;
  },
  async publish(session,data,prepared,nativeResult,stillAllowed=()=>true){
   validateChangeLinksAction(data);
   const binding=preparations.get(prepared),identity=nativeGitIdentity(session);
   if(!binding||!identity||binding.ownerId!==identity.ownerId||binding.sessionId!==identity.sessionId||binding.key!==requestKey(data))fail('ACCESS_DENIED');
   preparations.delete(prepared);
   return checked(session,async(c,current)=>projected((await c.query(
    'select studio_change_links_private.publish($1::jsonb,$2::jsonb,$3::jsonb) as result',
    [JSON.stringify(data),JSON.stringify(binding.context),JSON.stringify(nativeResult)])).rows[0]?.result,data,current),stillAllowed);
  }
 });
}
