import {pagesZone,validPageAction,pageActions,pageOperation} from './pages.mjs';
import {cloudRepositoryIntegrity} from './cloud-repository-integrity.mjs';
import {cloudPortabilityReport} from './cloud-repository-paths.mjs';
import {credentialFindings} from './credential-preflight.mjs';
import {cloudTree,cloudFile,cloudSearch,cloudFileDiff,cloudFileHistory,cloudMergeBase,cloudThreeWayReview,cloudRecoverFile,cloudReleasePackage,cloudResolvePreview,cloudCommitHistory,cloudBranchRelation} from './cloud-repository-reads.mjs';
import {cloudGitExport,cloudGitRepositoryExport} from './cloud-repository-git-export.mjs';

// Candidate only. No runtime role, pool, routes or provider session verifier is configured here.
const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
const rev=x=>Number.isSafeInteger(x)&&x>0;
const exact=(x,keys)=>!!x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const bytes=s=>new TextEncoder().encode(s).length;
const text=(x,n)=>typeof x==='string'&&x.isWellFormed()&&x.trim().length>0&&x.trim().length<=n&&!/[\x00-\x1f\x7f]/.test(x)&&!credentialFindings([{path:'metadata.txt',source:x}]).length;
const ref=x=>typeof x==='string'&&/^[a-z0-9][a-z0-9._/-]{0,47}$/.test(x)&&x!=='head'&&!x.includes('..')&&!x.includes('//')&&!/[/.]$/.test(x)&&!x.split('/').some(s=>s.startsWith('.')||s.endsWith('.lock'))&&!credentialFindings([{path:'ref.txt',source:x}]).length;
const path=x=>typeof x==='string'&&x.length<=100&&/^[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*$/.test(x)&&!x.toLowerCase().split('/').some(s=>['.','..','.git','.env'].includes(s)||s.startsWith('.env.'));
const reads=new Set(['pages','list','get','snapshot','compare','tree','file','search','compare_file','file_history','export_git','export_repository','three_way','release_package','resolve_preview','commit_history','branch_relation','portability_report','verify_repository']);
export const readCloudAction=action=>reads.has(action);
const fail=code=>({ok:false,code});
// Hash the same PostgreSQL JSONB text representation used when commits are written.
const hashColumn=(prefix='')=>prefix+"content_sha256=pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to("+prefix+"workspace::text,'UTF8')),'hex') as hash_valid";
const verifiedSnapshot=row=>row?.hash_valid===true&&validCloudWorkspace(row.workspace);
export function validCloudWorkspace(w){
 if(!exact(w,['name','files','active'])||!text(w.name,60)||!Array.isArray(w.files)||w.files.length>30)return false;
 const seen=[];
 for(const f of w.files){
  if(!exact(f,['path','source'])||!path(f.path)||typeof f.source!=='string'||f.source.length>65536||!f.source.isWellFormed()||f.source.includes('\0')||bytes(f.source)>65536)return false;
  const p=f.path.toLowerCase();if(seen.some(s=>s===p||s.startsWith(p+'/')||p.startsWith(s+'/')))return false;seen.push(p);
 }
 return (w.files.length?w.files.some(f=>f.path===w.active):w.active===null)&&bytes(JSON.stringify(w))<=450000&&!credentialFindings(w.files).length;
}
export function validCloudAction(a){
 if(!a||typeof a!=='object'||Array.isArray(a))return false;
 const id=()=>uuid(a.repositoryId),version=()=>id()&&rev(a.expectedRevision);
 if(pageActions.has(a.action))return id()&&validPageAction(a)&&(a.action!=='publish'||ref(a.branch));
 switch(a.action){
  case 'list':return exact(a,['action']);
  case 'git_grant':
  case 'git_revoke':
  case 'get':return exact(a,['action','repositoryId'])&&id();
  case 'verify_repository':
  case 'export_repository':return exact(a,['action','repositoryId','expectedRevision'])&&version();
  case 'snapshot':return exact(a,['action','repositoryId','commitId'])&&id()&&uuid(a.commitId);
  case 'commit_history':return exact(a,['action','repositoryId','commitId','offset','limit'])&&id()&&uuid(a.commitId)&&Number.isInteger(a.offset)&&a.offset>=0&&a.offset<=32&&Number.isInteger(a.limit)&&a.limit>=1&&a.limit<=20;
  case 'branch_relation':return exact(a,['action','repositoryId','sourceCommit','targetCommit'])&&id()&&uuid(a.sourceCommit)&&uuid(a.targetCommit);
  case 'release_package':return exact(a,['action','repositoryId','name','commitId'])&&id()&&ref(a.name)&&uuid(a.commitId);
  case 'resolve_preview':return exact(a,['action','repositoryId','sourceCommit','targetCommit','choices','nameChoice'])&&id()&&uuid(a.sourceCommit)&&uuid(a.targetCommit)&&a.sourceCommit!==a.targetCommit&&[null,'source','target'].includes(a.nameChoice)&&Array.isArray(a.choices)&&a.choices.length<=90&&a.choices.every(x=>x&&path(x.path)&&(['source','target','delete'].includes(x.choice)?exact(x,['path','choice']):x.choice==='custom'&&exact(x,['path','choice','text'])&&typeof x.text==='string'&&x.text.isWellFormed()&&!x.text.includes('\0')&&bytes(x.text)<=65536))&&new Set(a.choices.map(x=>x.path)).size===a.choices.length;
  case 'three_way':return exact(a,['action','repositoryId','sourceCommit','targetCommit'])&&id()&&uuid(a.sourceCommit)&&uuid(a.targetCommit)&&a.sourceCommit!==a.targetCommit;
  case 'compare':return exact(a,['action','repositoryId','baseCommit','headCommit'])&&id()&&uuid(a.baseCommit)&&uuid(a.headCommit)&&a.baseCommit!==a.headCommit;
  case 'portability_report':
  case 'tree':
  case 'export_git':return exact(a,['action','repositoryId','commitId'])&&id()&&uuid(a.commitId);
  case 'file':return exact(a,['action','repositoryId','commitId','path','startLine','endLine'])&&id()&&uuid(a.commitId)&&path(a.path)&&rev(a.startLine)&&rev(a.endLine)&&a.endLine>=a.startLine&&a.endLine-a.startLine<200&&a.endLine<=65537;
  case 'search':return exact(a,['action','repositoryId','commitId','query'])&&id()&&uuid(a.commitId)&&text(a.query,120)&&a.query.length<=120;
  case 'compare_file':return exact(a,['action','repositoryId','baseCommit','headCommit','path'])&&id()&&uuid(a.baseCommit)&&uuid(a.headCommit)&&a.baseCommit!==a.headCommit&&path(a.path);
  case 'file_history':return exact(a,['action','repositoryId','commitId','path'])&&id()&&uuid(a.commitId)&&path(a.path);
  case 'create':return exact(a,['action','name','workspace'])&&text(a.name,60)&&validCloudWorkspace(a.workspace);
  case 'rename_branch':return exact(a,['action','repositoryId','expectedRevision','name','expectedHead','nextName'])&&version()&&ref(a.name)&&uuid(a.expectedHead)&&ref(a.nextName)&&a.name!==a.nextName;
  case 'remove_branch':return exact(a,['action','repositoryId','expectedRevision','name','expectedHead'])&&version()&&ref(a.name)&&uuid(a.expectedHead);
  case 'refresh_pull':return exact(a,['action','repositoryId','expectedRevision','pullId','oldSourceHead','oldTargetHead','sourceHead','targetHead'])&&version()&&uuid(a.pullId)&&uuid(a.oldSourceHead)&&uuid(a.oldTargetHead)&&uuid(a.sourceHead)&&uuid(a.targetHead)&&a.sourceHead!==a.targetHead&&(a.oldSourceHead!==a.sourceHead||a.oldTargetHead!==a.targetHead);
  case 'fork_repository':return exact(a,['action','repositoryId','expectedRevision','name'])&&version()&&text(a.name,60);
  case 'branch':return exact(a,['action','repositoryId','expectedRevision','name','startCommit'])&&version()&&ref(a.name)&&uuid(a.startCommit);
  case 'commit':return exact(a,['action','repositoryId','expectedRevision','name','expectedHead','workspace','message'])&&version()&&ref(a.name)&&uuid(a.expectedHead)&&validCloudWorkspace(a.workspace)&&text(a.message,120);
  case 'tag':return exact(a,['action','repositoryId','expectedRevision','name','commitId'])&&version()&&ref(a.name)&&uuid(a.commitId);
  case 'rename':return exact(a,['action','repositoryId','expectedRevision','name'])&&version()&&text(a.name,60);
  case 'fork':return exact(a,['action','repositoryId','commitId','name'])&&id()&&uuid(a.commitId)&&text(a.name,60);
  case 'restore_file':return exact(a,['action','repositoryId','expectedRevision','name','expectedHead','commitId','path','message'])&&version()&&ref(a.name)&&uuid(a.expectedHead)&&uuid(a.commitId)&&a.expectedHead!==a.commitId&&path(a.path)&&text(a.message,120);
  case 'restore':return exact(a,['action','repositoryId','expectedRevision','name','expectedHead','commitId','message'])&&version()&&ref(a.name)&&uuid(a.expectedHead)&&uuid(a.commitId)&&a.expectedHead!==a.commitId&&text(a.message,120);
  case 'open_pull':return exact(a,['action','repositoryId','expectedRevision','source','target','sourceHead','targetHead','title'])&&version()&&ref(a.source)&&ref(a.target)&&a.source!==a.target&&uuid(a.sourceHead)&&uuid(a.targetHead)&&a.sourceHead!==a.targetHead&&text(a.title,120);
  case 'decide_pull':return exact(a,['action','repositoryId','expectedRevision','pullId','sourceHead','targetHead','approve'])&&version()&&uuid(a.pullId)&&uuid(a.sourceHead)&&uuid(a.targetHead)&&a.sourceHead!==a.targetHead&&typeof a.approve==='boolean';
  default:return false;
 }
}
export function cloudIdentity(session,now){
 if(!Number.isSafeInteger(now)||now<0||!session||!uuid(session.ownerId)||!uuid(session.sessionId)||session.aal!=='aal2'||session.anonymous!==false||session.revoked!==false||!Number.isSafeInteger(session.expiresAt)||session.expiresAt<=now||session.expiresAt>now+3600000||!Number.isSafeInteger(session.mfaAt)||session.mfaAt>now||session.mfaAt<0)return null;
 return Object.freeze({ownerId:session.ownerId,sessionId:session.sessionId,aal:'aal2',anonymous:false,revoked:false,expiresAt:session.expiresAt,mfaAt:session.mfaAt});
}
// Bounded, metadata-only comparison of validated snapshots. Never return file bodies.
export function compareCloudWorkspaces(base,head){
 if(!validCloudWorkspace(base)||!validCloudWorkspace(head))throw Error('Invalid snapshot');
 const before=new Map(base.files.map(f=>[f.path,f.source]));
 const after=new Map(head.files.map(f=>[f.path,f.source]));
 const files=[],counts={added:0,deleted:0,modified:0,unchanged:0};
 for(const path of [...new Set([...before.keys(),...after.keys()])].sort()){
  const old=before.get(path),next=after.get(path);
  const status=!before.has(path)?'added':!after.has(path)?'deleted':old===next?'unchanged':'modified';
  counts[status]++;
  files.push({path,status,baseBytes:old===undefined?null:bytes(old),headBytes:next===undefined?null:bytes(next)});
 }
 return {files,counts,nameChanged:base.name!==head.name,activeChanged:base.active!==head.active};
}
function numberRevision(value){const n=Number(value);if(!rev(n))throw Error('Invalid revision');return n}
const storageErrors=Object.freeze({'42501':'ACCESS_DENIED','40001':'REVISION_CONFLICT','23505':'CONFLICT','22023':'INVALID_ARGUMENTS','23514':'INVALID_ARGUMENTS','22P02':'INVALID_ARGUMENTS','54000':'CAPACITY'});
function safeError(e){const code=e?.code;return typeof code==='string'&&Object.hasOwn(storageErrors,code)?storageErrors[code]:'SERVICE_UNAVAILABLE'}
function authorizationError(identity,now,write,previous=now){
 if(!Number.isSafeInteger(now)||now<previous||!cloudIdentity(identity,now))return 'ACCESS_DENIED';
 if(write&&now-identity.mfaAt>300000)return 'FRESH_MFA_REQUIRED';
 return null;
}
export function createCloudRepositoryStore({pool,login,verifyLiveSession,clock=Date.now,pages,gitGrants}={}){
 const zone=pages?pagesZone(pages):null;
 if(typeof pool?.connect!=='function'||typeof login!=='string'||!/^studio_repo_runtime_[a-z0-9_]{1,32}$/.test(login)||typeof verifyLiveSession!=='function'||typeof clock!=='function')throw Error('Restricted repository store configuration required');
 async function execute(session,a){
  let now;try{now=clock()}catch{return fail('SERVICE_UNAVAILABLE')}
  const identity=cloudIdentity(session,now);
  if(!identity)return fail('ACCESS_DENIED');if(!validCloudAction(a))return fail('INVALID_ARGUMENTS');
  const write=!readCloudAction(a.action),initialError=authorizationError(identity,now,write);
  if(initialError)return fail(initialError);
  let c,begun=false,broken=false;
  try{
   c=await pool.connect();const q=(s,p=[])=>c.query(s,p);
   try{await q('begin isolation level repeatable read');begun=true}catch(e){broken=true;throw e}
   await q('set local role studio_repo_runtime');await q("set local statement_timeout='5s'");await q("set local lock_timeout='2s'");await q("set local idle_in_transaction_session_timeout='10s'");
   const role=(await q("select current_user as active_role,session_user as login,r.rolsuper,r.rolbypassrls,r.rolcreaterole,r.rolcreatedb,r.rolreplication,r.rolinherit,pg_has_role(session_user,'studio_repo_owner','MEMBER') as owner_member from pg_catalog.pg_roles r where r.rolname=session_user")).rows[0];
   if(!role||role.active_role!=='studio_repo_runtime'||role.login!==login||['rolsuper','rolbypassrls','rolcreaterole','rolcreatedb','rolreplication','rolinherit','owner_member'].some(k=>role[k]!==false))throw Error('Unsafe database role');
   await q("select set_config('studio_repo.owner_id',$1,true)",[identity.ownerId]);
   // Trusted adapter must verify the live session and ownership within this transaction.
   // This is mandatory, not an optional or cached client claim.
   const live=await verifyLiveSession(c,identity),admittedAt=clock();
   const liveError=live!==true?'ACCESS_DENIED':authorizationError(identity,admittedAt,write,now);
   if(liveError){await q('rollback');begun=false;return fail(liveError)}
   const owner=identity.ownerId,r=a.repositoryId;
   let out;
   if(pageActions.has(a.action)){
    if(!zone)throw Error('Pages disabled');
    if(a.action==='publish'){
     const row=(await q(`select workspace,${hashColumn()} from studio_repo_private.commits where owner_id=$1 and repository_id=$2 and commit_id=$3`,[owner,r,a.pin])).rows[0];
     if(!verifiedSnapshot(row)){await q('rollback');begun=false;return fail('NOT_FOUND')}
    }
    out=await pageOperation(q,zone,owner,a);
   }else switch(a.action){
    case 'list':{
     const {rows}=await q('select repository_id,name,revision,created_at from studio_repo_private.repositories where owner_id=$1 order by created_at,repository_id limit 10',[owner]);
     out={repositories:rows.map(x=>({repositoryId:x.repository_id,name:x.name,revision:numberRevision(x.revision),createdAt:x.created_at}))};break
    }
    case 'git_grant':
    case 'git_revoke':{
     if(!gitGrants)throw Error('Git access disabled');
     const row=(await q('select repository_id from studio_repo_private.repositories where owner_id=$1 and repository_id=$2',[owner,r])).rows[0];
     if(!row||row.repository_id!==r){await q('rollback');begun=false;return fail('NOT_FOUND')}
     out={repositoryId:r};break
    }
    case 'get':{
     const root=(await q('select repository_id,name,revision,created_at from studio_repo_private.repositories where owner_id=$1 and repository_id=$2',[owner,r])).rows[0];
     if(!root||root.repository_id!==r){await q('rollback');begun=false;return fail('NOT_FOUND')}
     const refs=(await q('select name,head,protected from studio_repo_private.refs where owner_id=$1 and repository_id=$2 order by name',[owner,r])).rows;
     const commits=(await q('select commit_id,parent_id,content_sha256,message,created_at from studio_repo_private.commits where owner_id=$1 and repository_id=$2 order by created_at,commit_id',[owner,r])).rows;
     const pulls=(await q('select pull_id,source_ref,target_ref,source_head,target_head,title,state,created_at from studio_repo_private.pulls where owner_id=$1 and repository_id=$2 order by created_at,pull_id',[owner,r])).rows;
     const tags=(await q('select name,commit_id,created_at from studio_repo_private.tags where owner_id=$1 and repository_id=$2 order by name',[owner,r])).rows;
     const audit=(await q('select revision,event,occurred_at from studio_repo_private.audit where owner_id=$1 and repository_id=$2 order by revision desc limit 100',[owner,r])).rows;
     out={...(gitGrants?{cloneUrl:gitGrants.origin+'/git/'+r+'.git'}:{}),repositoryId:root.repository_id,name:root.name,revision:numberRevision(root.revision),refs,commits,pulls,tags,audit:audit.map(x=>({...x,revision:numberRevision(x.revision)}))};break
    }
    case 'snapshot':{
     const row=(await q(`select commit_id,content_sha256,workspace,${hashColumn()} from studio_repo_private.commits where owner_id=$1 and repository_id=$2 and commit_id=$3`,[owner,r,a.commitId])).rows[0];
     if(!row||row.commit_id!==a.commitId){await q('rollback');begun=false;return fail('NOT_FOUND')}
     if(typeof row.content_sha256!=='string'||!/^[a-f0-9]{64}$/.test(row.content_sha256)){await q('rollback');begun=false;return fail('SOURCE_UNAVAILABLE')}
     if(!verifiedSnapshot(row)){await q('rollback');begun=false;return fail('SOURCE_UNAVAILABLE')}
     out={repositoryId:r,commitId:row.commit_id,contentSha256:row.content_sha256,workspace:row.workspace};break
    }
    case 'portability_report':
    case 'tree':
    case 'file':
    case 'search':{
     const row=(await q(`select commit_id,content_sha256,workspace,${hashColumn()} from studio_repo_private.commits where owner_id=$1 and repository_id=$2 and commit_id=$3`,[owner,r,a.commitId])).rows[0];
     if(!row||row.commit_id!==a.commitId){await q('rollback');begun=false;return fail('NOT_FOUND')}
     if(!verifiedSnapshot(row)){await q('rollback');begun=false;return fail('SOURCE_UNAVAILABLE')}
     const data=a.action==='portability_report'?cloudPortabilityReport(row.workspace):a.action==='tree'?{nodes:cloudTree(row.workspace)}:a.action==='search'?cloudSearch(row.workspace,a.query):cloudFile(row.workspace,a.path,a.startLine,a.endLine);
     if(data===null){await q('rollback');begun=false;return fail('NOT_FOUND')}
     out={repositoryId:r,commitId:a.commitId,...data};break
    }
    case 'verify_repository':{
     const root=(await q('select repository_id,revision from studio_repo_private.repositories where owner_id=$1 and repository_id=$2',[owner,r])).rows[0];
     if(!root||root.repository_id!==r){await q('rollback');begun=false;return fail('NOT_FOUND')}
     if(numberRevision(root.revision)!==a.expectedRevision){await q('rollback');begun=false;return fail('REVISION_CONFLICT')}
     // Recompute the stored JSONB hash in the database; no workspace leaves SQL.
     const commits=(await q("select commit_id,parent_id,content_sha256=pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(workspace::text,'UTF8')),'hex') as hash_valid from studio_repo_private.commits where owner_id=$1 and repository_id=$2 limit 33",[owner,r])).rows;
     const refs=(await q('select name,head,protected from studio_repo_private.refs where owner_id=$1 and repository_id=$2 limit 17',[owner,r])).rows;
     const tags=(await q('select name,commit_id from studio_repo_private.tags where owner_id=$1 and repository_id=$2 limit 65',[owner,r])).rows;
     const pulls=(await q('select pull_id,source_ref,target_ref,source_head,target_head,state from studio_repo_private.pulls where owner_id=$1 and repository_id=$2 limit 65',[owner,r])).rows;
     out={repositoryId:r,revision:a.expectedRevision,...cloudRepositoryIntegrity({commits,refs,tags,pulls})};break
    }
    case 'export_repository':{
     const root=(await q('select repository_id,revision from studio_repo_private.repositories where owner_id=$1 and repository_id=$2',[owner,r])).rows[0];
     if(!root||root.repository_id!==r){await q('rollback');begun=false;return fail('NOT_FOUND')}
     if(numberRevision(root.revision)!==a.expectedRevision){await q('rollback');begun=false;return fail('REVISION_CONFLICT')}
     const {rows}=await q(`select commit_id,parent_id,workspace,message,${hashColumn()} from studio_repo_private.commits where owner_id=$1 and repository_id=$2 limit 33`,[owner,r]);
     const refs=(await q('select name,head from studio_repo_private.refs where owner_id=$1 and repository_id=$2 limit 17',[owner,r])).rows;
     const tags=(await q('select name,commit_id from studio_repo_private.tags where owner_id=$1 and repository_id=$2 limit 65',[owner,r])).rows;
     if(rows.some(x=>!verifiedSnapshot(x)||!text(x.message,120))||refs.some(x=>!ref(x.name))||tags.some(x=>!ref(x.name))){await q('rollback');begun=false;return fail('SOURCE_UNAVAILABLE')}
     const exported=cloudGitRepositoryExport(rows,refs,tags);
     if(exported===null){await q('rollback');begun=false;return fail('SOURCE_UNAVAILABLE')}
     out={repositoryId:r,revision:a.expectedRevision,...exported};break
    }
    case 'export_git':{
     const {rows}=await q(`with recursive chain as (
      select commit_id,parent_id,workspace,message,${hashColumn()},1 as depth from studio_repo_private.commits where owner_id=$1 and repository_id=$2 and commit_id=$3
      union all
      select c.commit_id,c.parent_id,c.workspace,c.message,${hashColumn('c.')},h.depth+1 from studio_repo_private.commits c join chain h on c.commit_id=h.parent_id where c.owner_id=$1 and c.repository_id=$2 and h.depth<32
     ) select commit_id,parent_id,workspace,message,hash_valid from chain order by depth`,[owner,r,a.commitId]);
     if(!rows.length||rows[0].commit_id!==a.commitId){await q('rollback');begun=false;return fail('NOT_FOUND')}
     if(rows.some(x=>!verifiedSnapshot(x)||!text(x.message,120))){await q('rollback');begun=false;return fail('SOURCE_UNAVAILABLE')}
     const exported=cloudGitExport(rows,a.commitId);
     if(exported===null){await q('rollback');begun=false;return fail('SOURCE_UNAVAILABLE')}
     out={repositoryId:r,commitId:a.commitId,...exported};break
    }
    case 'file_history':{
     const {rows}=await q(`with recursive chain as (
      select commit_id,parent_id,workspace,${hashColumn()},1 as depth from studio_repo_private.commits where owner_id=$1 and repository_id=$2 and commit_id=$3
      union all
      select c.commit_id,c.parent_id,c.workspace,${hashColumn('c.')},h.depth+1 from studio_repo_private.commits c join chain h on c.commit_id=h.parent_id where c.owner_id=$1 and c.repository_id=$2 and h.depth<32
     ) select commit_id,parent_id,(select f->>'source' from jsonb_array_elements(workspace->'files') f where f->>'path'=$4) as source,hash_valid from chain order by depth`,[owner,r,a.commitId,a.path]);
     if(!rows.length||rows[0].commit_id!==a.commitId){await q('rollback');begun=false;return fail('NOT_FOUND')}
     if(rows.some(x=>x.hash_valid!==true||!uuid(x.commit_id)||(x.parent_id!==null&&!uuid(x.parent_id))||(x.source!==null&&(typeof x.source!=='string'||!x.source.isWellFormed()||x.source.includes('\0')||x.source.length>65536||bytes(x.source)>65536||credentialFindings([{path:a.path,source:x.source}]).length)))){await q('rollback');begun=false;return fail('SOURCE_UNAVAILABLE')}
     const changes=cloudFileHistory(rows,a.commitId);
     if(changes===null){await q('rollback');begun=false;return fail('SOURCE_UNAVAILABLE')}
     out={repositoryId:r,commitId:a.commitId,path:a.path,changes};break
    }
    case 'commit_history':{
     const {rows}=await q('select commit_id,parent_id,content_sha256,message,created_at from studio_repo_private.commits where owner_id=$1 and repository_id=$2 limit 33',[owner,r]);
     if(!rows.some(x=>x.commit_id===a.commitId)){await q('rollback');begun=false;return fail('NOT_FOUND')}
     if(rows.some(x=>!uuid(x.commit_id)||(x.parent_id!==null&&!uuid(x.parent_id))||typeof x.content_sha256!=='string'||!/^[a-f0-9]{64}$/.test(x.content_sha256)||!text(x.message,120)||!Number.isFinite(Date.parse(x.created_at)))){await q('rollback');begun=false;return fail('SOURCE_UNAVAILABLE')}
     const history=cloudCommitHistory(rows,a.commitId);
     if(!history){await q('rollback');begun=false;return fail('SOURCE_UNAVAILABLE')}
     const commits=history.slice(a.offset,a.offset+a.limit).map(x=>({commitId:x.commit_id,parentId:x.parent_id,contentSha256:x.content_sha256,message:x.message,createdAt:x.created_at}));
     out={repositoryId:r,commitId:a.commitId,total:history.length,commits,nextOffset:a.offset+a.limit<history.length?a.offset+a.limit:null};break
    }
    case 'branch_relation':{
     const {rows}=await q('select commit_id,parent_id from studio_repo_private.commits where owner_id=$1 and repository_id=$2 limit 33',[owner,r]);
     if(!rows.some(x=>x.commit_id===a.sourceCommit)||!rows.some(x=>x.commit_id===a.targetCommit)){await q('rollback');begun=false;return fail('NOT_FOUND')}
     if(rows.some(x=>!uuid(x.commit_id)||(x.parent_id!==null&&!uuid(x.parent_id)))){await q('rollback');begun=false;return fail('SOURCE_UNAVAILABLE')}
     const relation=cloudBranchRelation(rows,a.sourceCommit,a.targetCommit);
     if(!relation){await q('rollback');begun=false;return fail('SOURCE_UNAVAILABLE')}
     out={repositoryId:r,sourceCommit:a.sourceCommit,targetCommit:a.targetCommit,...relation};break
    }
    case 'release_package':{
     const row=(await q(`select t.commit_id,c.workspace,${hashColumn('c.')} from studio_repo_private.tags t join studio_repo_private.commits c on c.owner_id=t.owner_id and c.repository_id=t.repository_id and c.commit_id=t.commit_id where t.owner_id=$1 and t.repository_id=$2 and t.name=$3 and t.commit_id=$4`,[owner,r,a.name,a.commitId])).rows[0];
     if(!row||row.commit_id!==a.commitId){await q('rollback');begun=false;return fail('NOT_FOUND')}
     if(!verifiedSnapshot(row)){await q('rollback');begun=false;return fail('SOURCE_UNAVAILABLE')}
     const packaged=await cloudReleasePackage(row.workspace);
     if(!packaged){await q('rollback');begun=false;return fail('SOURCE_UNAVAILABLE')}
     out={repositoryId:r,commitId:a.commitId,tag:a.name,...packaged};break
    }
    case 'resolve_preview':
    case 'three_way':{
     const {rows}=await q('select commit_id,parent_id from studio_repo_private.commits where owner_id=$1 and repository_id=$2 limit 33',[owner,r]);
     if(!rows.some(x=>x.commit_id===a.sourceCommit)||!rows.some(x=>x.commit_id===a.targetCommit)){await q('rollback');begun=false;return fail('NOT_FOUND')}
     if(rows.some(x=>!uuid(x.commit_id)||(x.parent_id!==null&&!uuid(x.parent_id)))){await q('rollback');begun=false;return fail('SOURCE_UNAVAILABLE')}
     const baseCommit=cloudMergeBase(rows,a.sourceCommit,a.targetCommit);
     if(baseCommit===null){await q('rollback');begun=false;return fail('SOURCE_UNAVAILABLE')}
     const pins=[...new Set([baseCommit,a.sourceCommit,a.targetCommit])];
     const snapshots=(await q(`select commit_id,workspace,${hashColumn()} from studio_repo_private.commits where owner_id=$1 and repository_id=$2 and commit_id=any($3::uuid[])`,[owner,r,pins])).rows;
     const work=new Map(snapshots.map(x=>[x.commit_id,x.workspace]));
     if(snapshots.length!==pins.length||work.size!==pins.length||snapshots.some(x=>!verifiedSnapshot(x))||pins.some(id=>!work.has(id))){await q('rollback');begun=false;return fail('SOURCE_UNAVAILABLE')}
     const base=work.get(baseCommit),source=work.get(a.sourceCommit),target=work.get(a.targetCommit);
     if(a.action==='resolve_preview'){
      const resolved=cloudResolvePreview(base,source,target,a.choices,a.nameChoice);
      if(!resolved.ok||!validCloudWorkspace(resolved.workspace)){await q('rollback');begun=false;return fail(resolved.ok?'INVALID_ARGUMENTS':resolved.code)}
      out={repositoryId:r,baseCommit,sourceCommit:a.sourceCommit,targetCommit:a.targetCommit,workspace:resolved.workspace};
     }else out={repositoryId:r,baseCommit,sourceCommit:a.sourceCommit,targetCommit:a.targetCommit,...cloudThreeWayReview(base,source,target)};
     break
    }
    case 'compare_file':
    case 'compare':{
     const {rows}=await q(`select commit_id,workspace,${hashColumn()} from studio_repo_private.commits where owner_id=$1 and repository_id=$2 and commit_id in ($3,$4)`,[owner,r,a.baseCommit,a.headCommit]);
     const before=rows.find(x=>x.commit_id===a.baseCommit),after=rows.find(x=>x.commit_id===a.headCommit);
     if(rows.length!==2||!before||!after){await q('rollback');begun=false;return fail('NOT_FOUND')}
     if(!verifiedSnapshot(before)||!verifiedSnapshot(after)){await q('rollback');begun=false;return fail('SOURCE_UNAVAILABLE')}
     const data=a.action==='compare_file'?cloudFileDiff(before.workspace,after.workspace,a.path):compareCloudWorkspaces(before.workspace,after.workspace);
     if(data===null){await q('rollback');begun=false;return fail('NOT_FOUND')}
     out={repositoryId:r,baseCommit:a.baseCommit,headCommit:a.headCommit,...data};break
    }
    case 'create':{
     const row=(await q('select * from studio_repo_private.create_repository($1,$2::jsonb)',[a.name,JSON.stringify(a.workspace)])).rows[0];
     out={repositoryId:row.repository_id,head:row.head,revision:numberRevision(row.revision)};break
    }
    case 'rename_branch':{
     const row=(await q('select studio_repo_private.rename_branch($1,$2,$3,$4,$5) as revision',[r,a.expectedRevision,a.name,a.expectedHead,a.nextName])).rows[0];
     out={repositoryId:r,revision:numberRevision(row.revision)};break
    }
    case 'remove_branch':{
     const row=(await q('select studio_repo_private.remove_branch($1,$2,$3,$4) as revision',[r,a.expectedRevision,a.name,a.expectedHead])).rows[0];
     out={repositoryId:r,revision:numberRevision(row.revision)};break
    }
    case 'refresh_pull':{
     const row=(await q('select * from studio_repo_private.refresh_pull($1,$2,$3,$4,$5,$6,$7)',[r,a.expectedRevision,a.pullId,a.oldSourceHead,a.oldTargetHead,a.sourceHead,a.targetHead])).rows[0];
     out={repositoryId:r,pullId:row.pull_id,revision:numberRevision(row.revision)};break
    }
    case 'fork_repository':{
     const root=(await q('select repository_id,revision from studio_repo_private.repositories where owner_id=$1 and repository_id=$2',[owner,r])).rows[0];
     if(!root||root.repository_id!==r){await q('rollback');begun=false;return fail('NOT_FOUND')}
     if(numberRevision(root.revision)!==a.expectedRevision){await q('rollback');begun=false;return fail('REVISION_CONFLICT')}
     const {rows}=await q(`select commit_id,parent_id,workspace,message,${hashColumn()} from studio_repo_private.commits where owner_id=$1 and repository_id=$2 limit 33`,[owner,r]);
     const refs=(await q('select name,head from studio_repo_private.refs where owner_id=$1 and repository_id=$2 limit 17',[owner,r])).rows;
     const tags=(await q('select name,commit_id from studio_repo_private.tags where owner_id=$1 and repository_id=$2 limit 65',[owner,r])).rows;
     if(rows.some(x=>!verifiedSnapshot(x)||!text(x.message,120))||refs.some(x=>!ref(x.name))||tags.some(x=>!ref(x.name))||cloudGitRepositoryExport(rows,refs,tags)===null){await q('rollback');begun=false;return fail('SOURCE_UNAVAILABLE')}
     const row=(await q('select * from studio_repo_private.fork_repository($1,$2,$3)',[r,a.expectedRevision,a.name])).rows[0];
     out={repositoryId:row.repository_id,head:row.head,revision:numberRevision(row.revision)};break
    }
    case 'branch':{
     const row=(await q('select studio_repo_private.create_branch($1,$2,$3,$4) as revision',[r,a.expectedRevision,a.name,a.startCommit])).rows[0];out={repositoryId:r,revision:numberRevision(row.revision)};break
    }
    case 'commit':{
     const row=(await q('select * from studio_repo_private.append_commit($1,$2,$3,$4,$5::jsonb,$6)',[r,a.expectedRevision,a.name,a.expectedHead,JSON.stringify(a.workspace),a.message])).rows[0];out={repositoryId:r,head:row.head,revision:numberRevision(row.revision)};break
    }
    case 'tag':{
     const row=(await q('select studio_repo_private.create_tag($1,$2,$3,$4) as revision',[r,a.expectedRevision,a.name,a.commitId])).rows[0];out={repositoryId:r,revision:numberRevision(row.revision)};break
    }
    case 'rename':{
     const row=(await q('select studio_repo_private.rename_repository($1,$2,$3) as revision',[r,a.expectedRevision,a.name])).rows[0];out={repositoryId:r,revision:numberRevision(row.revision)};break
    }
    case 'restore_file':{
     const {rows}=await q('select commit_id,parent_id from studio_repo_private.commits where owner_id=$1 and repository_id=$2 limit 33',[owner,r]);
     if(!rows.some(x=>x.commit_id===a.commitId)||!rows.some(x=>x.commit_id===a.expectedHead)){await q('rollback');begun=false;return fail('NOT_FOUND')}
     if(rows.some(x=>!uuid(x.commit_id)||(x.parent_id!==null&&!uuid(x.parent_id)))||cloudMergeBase(rows,a.commitId,a.expectedHead)!==a.commitId){await q('rollback');begun=false;return fail('CONFLICT')}
     const snapshots=(await q(`select commit_id,workspace,${hashColumn()} from studio_repo_private.commits where owner_id=$1 and repository_id=$2 and commit_id in ($3,$4)`,[owner,r,a.commitId,a.expectedHead])).rows;
     const old=snapshots.find(x=>x.commit_id===a.commitId),current=snapshots.find(x=>x.commit_id===a.expectedHead);
     if(snapshots.length!==2||!old||!current||!verifiedSnapshot(old)||!verifiedSnapshot(current)){await q('rollback');begun=false;return fail('SOURCE_UNAVAILABLE')}
     const recovered=cloudRecoverFile(current.workspace,old.workspace,a.path);
     if(!recovered.ok){await q('rollback');begun=false;return fail(recovered.code)}
     if(!validCloudWorkspace(recovered.workspace)){await q('rollback');begun=false;return fail('INVALID_ARGUMENTS')}
     // Reuse the existing atomic append contract: branch/head CAS, protection, quota and audit.
     const row=(await q('select * from studio_repo_private.append_commit($1,$2,$3,$4,$5::jsonb,$6)',[r,a.expectedRevision,a.name,a.expectedHead,JSON.stringify(recovered.workspace),a.message])).rows[0];
     out={repositoryId:r,head:row.head,revision:numberRevision(row.revision)};break
    }
    case 'fork':
    case 'restore':{
     const source=(await q(`select commit_id,content_sha256,workspace,${hashColumn()} from studio_repo_private.commits where owner_id=$1 and repository_id=$2 and commit_id=$3`,[owner,r,a.commitId])).rows[0];
     if(!source||source.commit_id!==a.commitId){await q('rollback');begun=false;return fail('NOT_FOUND')}
     if(!verifiedSnapshot(source)){await q('rollback');begun=false;return fail('SOURCE_UNAVAILABLE')}
     if(a.action==='fork'){
      const row=(await q('select * from studio_repo_private.fork_snapshot($1,$2,$3)',[r,a.commitId,a.name])).rows[0];
      out={repositoryId:row.repository_id,head:row.head,revision:numberRevision(row.revision)};
     }else{
      const row=(await q('select * from studio_repo_private.restore_snapshot($1,$2,$3,$4,$5,$6)',[r,a.expectedRevision,a.name,a.expectedHead,a.commitId,a.message])).rows[0];
      out={repositoryId:r,head:row.head,revision:numberRevision(row.revision)};
     }break
    }
    case 'open_pull':{
     const row=(await q('select * from studio_repo_private.open_pull($1,$2,$3,$4,$5,$6,$7)',[r,a.expectedRevision,a.source,a.target,a.sourceHead,a.targetHead,a.title])).rows[0];out={repositoryId:r,pullId:row.pull_id,revision:numberRevision(row.revision)};break
    }
    case 'decide_pull':{
     const row=(await q('select studio_repo_private.decide_pull($1,$2,$3,$4,$5,$6) as revision',[r,a.expectedRevision,a.pullId,a.sourceHead,a.targetHead,a.approve])).rows[0];out={repositoryId:r,revision:numberRevision(row.revision)};break
    }
   }
   // Recheck before committing mutations or releasing private read results. A
   // request that crossed its authorization window must not return success.
   const finalError=authorizationError(identity,clock(),write,admittedAt);
   if(finalError){await q('rollback');begun=false;return fail(finalError)}
   try{await q('commit');begun=false}catch(e){broken=true;throw e}
   if(a.action==='git_grant')out=await gitGrants.issue(identity,r);
   if(a.action==='git_revoke')await gitGrants.revoke(owner,r);
   return {ok:true,...out};
  }catch(e){if(begun)try{await c.query('rollback')}catch{broken=true}return fail(safeError(e))}
  finally{c?.release(broken?new Error('Transaction reset failed'):undefined)}
 }
 return Object.freeze({execute});
}
