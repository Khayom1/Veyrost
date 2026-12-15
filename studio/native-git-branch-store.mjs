import {createHash} from 'node:crypto';
import {GitStoreError,gitUuid} from './native-git-store.mjs';
import {createNativeGitTransaction} from './native-git-collaboration-store.mjs';
import {inspectGitBundle,gitRefs,gitOid,gitBranch,gitLimits} from './native-git-pack.mjs';
import {branchLimits,validateBranchAction} from './native-git-draft-policy.mjs';
const fail=code=>{throw new GitStoreError(code)};
const branchErrors=Object.freeze({PBR01:'BRANCH_PROTECTED',PBR02:'BRANCH_UNMERGED',
 PBR03:'BRANCH_DRAFT_BLOCKED',PBR04:'BRANCH_REVIEW_BLOCKED',PBR05:'BRANCH_NAME_TAKEN',
 PBR06:'BRANCH_RECEIPT_INVALID',PBR07:'ARCHIVED'});
const catalog=String.raw`select
 (select count(*)=2 and bool_and(nspowner='studio_git_collab_owner'::regrole)
  from pg_namespace where nspname in('studio_git_branch_private','studio_git_draft_private'))
 and not exists(select from pg_namespace n where n.nspname in('studio_git_branch_private','studio_git_draft_private')
  and (has_schema_privilege(session_user,n.oid,'USAGE,CREATE')
   or has_schema_privilege(current_user,n.oid,'CREATE') or not has_schema_privilege(current_user,n.oid,'USAGE')))
 and (select count(*)=5 and bool_and(relrowsecurity and relforcerowsecurity and relowner='studio_git_collab_owner'::regrole
  and ((relnamespace='studio_git_branch_private'::regnamespace and relname=any(array['operations','budget']))
   or (relnamespace='studio_git_draft_private'::regnamespace and relname=any(array['drafts','budget','events']))))
  from pg_class where relnamespace in('studio_git_branch_private'::regnamespace,'studio_git_draft_private'::regnamespace) and relkind in('r','p'))
 and not exists(select from pg_class c where c.relnamespace in('studio_git_branch_private'::regnamespace,'studio_git_draft_private'::regnamespace)
  and c.relkind in('r','p') and
  (has_table_privilege(session_user,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
   or has_any_column_privilege(session_user,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')
   or has_table_privilege(current_user,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
   or has_any_column_privilege(current_user,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')))
 and (select count(*)=5 and bool_and(polroles=array['studio_git_collab_owner'::regrole::oid] and polcmd='*' and polpermissive
  and pg_get_expr(polqual,polrelid)='true' and pg_get_expr(polwithcheck,polrelid)='true')
  from pg_policy where polrelid in(select oid from pg_class
   where relnamespace in('studio_git_branch_private'::regnamespace,'studio_git_draft_private'::regnamespace)))
 and (select count(*)=8 and bool_and(proowner='studio_git_collab_owner'::regrole)
  from pg_proc where pronamespace='studio_git_branch_private'::regnamespace)
 and (select count(*)=7 and bool_and(proowner='studio_git_collab_owner'::regrole)
  from pg_proc where pronamespace='studio_git_draft_private'::regnamespace)
 and (select count(*)=5 and bool_and(prosecdef and proconfig @> array['search_path=""','row_security=on']
  and has_function_privilege(current_user,oid,'EXECUTE'))
  from pg_proc where oid in('studio_git_branch_private.command(text,jsonb)'::regprocedure,
   'studio_git_branch_private.prepare(jsonb)'::regprocedure,
   'studio_git_branch_private.publish(jsonb,text,text,bytea,jsonb)'::regprocedure,
   'studio_git_draft_private.command(text,jsonb)'::regprocedure,
   'studio_git_draft_private.publish(uuid,integer,text,bytea,jsonb)'::regprocedure))
 and not exists(select from pg_proc p where p.pronamespace in('studio_git_branch_private'::regnamespace,'studio_git_draft_private'::regnamespace)
  and (has_function_privilege(session_user,p.oid,'EXECUTE') or (has_function_privilege(current_user,p.oid,'EXECUTE')
   and p.oid not in('studio_git_branch_private.command(text,jsonb)'::regprocedure,
    'studio_git_branch_private.prepare(jsonb)'::regprocedure,
    'studio_git_branch_private.publish(jsonb,text,text,bytea,jsonb)'::regprocedure,
    'studio_git_draft_private.command(text,jsonb)'::regprocedure,
    'studio_git_draft_private.publish(uuid,integer,text,bytea,jsonb)'::regprocedure))))
 and not exists(select from pg_proc p cross join lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
  where p.pronamespace in('studio_git_branch_private'::regnamespace,'studio_git_draft_private'::regnamespace)
   and a.grantee=0 and a.privilege_type='EXECUTE')
 as safe`;
const integer=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const timestamp=v=>typeof v==='string'&&v.length<=64&&Number.isFinite(Date.parse(v));
const sameRefs=(a,b)=>gitRefs(a)&&gitRefs(b)&&Object.keys(a).length===Object.keys(b).length&&Object.entries(a).every(([k,v])=>b[k]===v);
function repositoryView(v){
 if(!v||!gitUuid(v.repositoryId)||typeof v.name!=='string'||!v.name.isWellFormed()||v.name.length>60||
  typeof v.archived!=='boolean'||!integer(v.revision,1,128)||!gitRefs(v.refs)||typeof v.shared!=='boolean'||
  !/^(private|acl:[1-9][0-9]{0,2}:org:[0-9]{1,4})$/.test(v.authority||'')||
  !Array.isArray(v.permissions)||v.permissions.length>5||!v.permissions.includes('write')||
  v.permissions.some(p=>!['read','write','review','merge','manage'].includes(p))||
  !Array.isArray(v.protectedRefs)||v.protectedRefs.length<1||v.protectedRefs.length>8||
  !v.protectedRefs.includes('refs/heads/main')||v.protectedRefs.some(p=>!gitBranch(p))||
  !integer(v.requiredApprovals,0,3)||!integer(v.accessRevision,0,512)||(v.orgId!==null&&!gitUuid(v.orgId)))fail('INTEGRITY');
 return Object.fromEntries(['repositoryId','name','archived','revision','refs','shared','authority','permissions',
  'protectedRefs','requiredApprovals','accessRevision','orgId'].map(k=>[k,v[k]]));
}
function outcomeView(v){
 if(!v||!gitUuid(v.operationId)||!['rename','delete','restore'].includes(v.kind)||!gitBranch(v.ref)||
  v.ref==='refs/heads/main'||!gitOid(v.oid)||!integer(v.revision,2,128)||!timestamp(v.createdAt)||
  (v.kind==='rename'?(!gitBranch(v.newRef)||v.newRef===v.ref||v.newRef==='refs/heads/main'||v.receiptId!==null):
   v.newRef!==null||!gitUuid(v.receiptId)||(v.kind==='delete'&&v.receiptId!==v.operationId)))fail('INTEGRITY');
 return Object.fromEntries(['operationId','kind','ref','oid','newRef','receiptId','revision','createdAt'].map(k=>[k,v[k]]));
}
function receiptView(v){
 if(!v||!gitUuid(v.receiptId)||!gitBranch(v.ref)||v.ref==='refs/heads/main'||!gitOid(v.oid)||
  !integer(v.deletedRevision,2,128)||!timestamp(v.deletedAt)||typeof v.invalidated!=='boolean'||
  (v.restoredRevision===null?v.restoredAt!==null:
   !integer(v.restoredRevision,v.deletedRevision+1,128)||!timestamp(v.restoredAt)||v.invalidated!==true))fail('INTEGRITY');
 return Object.fromEntries(['receiptId','ref','oid','deletedRevision','deletedAt','restoredRevision','restoredAt','invalidated'].map(k=>[k,v[k]]));
}
function result(v,kind){
 if(!v||typeof v!=='object'||Buffer.byteLength(JSON.stringify(v))>262144)fail('INTEGRITY');
 const repository=repositoryView(v.repository);
 if(kind==='state'){
  if(!Array.isArray(v.receipts)||v.receipts.length>128||
   Object.keys(branchLimits).some(k=>v.limits?.[k]!==branchLimits[k]))fail('INTEGRITY');
  const receipts=v.receipts.map(receiptView);
  if(receipts.some(r=>r.deletedRevision>repository.revision)||new Set(receipts.map(r=>r.receiptId)).size!==receipts.length)fail('INTEGRITY');
  return {repository,receipts,limits:branchLimits};
 }
 const outcome=v.outcome===null?null:outcomeView(v.outcome);
 if(outcome&&outcome.revision>repository.revision)fail('INTEGRITY');
 if(kind==='outcome')return {repository,outcome};
 if(!outcome||outcome.revision!==repository.revision)fail('INTEGRITY');
 const receipt=v.receipt===null?null:receiptView(v.receipt);
 if(outcome.kind==='rename'?receipt!==null:
  !receipt||receipt.receiptId!==outcome.receiptId||receipt.ref!==outcome.ref||receipt.oid!==outcome.oid)fail('INTEGRITY');
 return {repository,outcome,receipt};
}
function checkedSnapshot(row){
 if(!row)fail('INTEGRITY');
 const repository=repositoryView({repositoryId:row.repository_id,name:row.name,archived:row.archived,
  revision:row.revision,refs:row.refs,...row.access});
 if(!Buffer.isBuffer(row.bundle)||row.bundle.length>gitLimits.bundle||typeof row.digest!=='string'||
  createHash('sha256').update(row.bundle).digest('hex')!==row.digest)fail('INTEGRITY');
 try{inspectGitBundle(row.bundle,row.refs);}catch{fail('INTEGRITY');}
 const v=row.intent;
 if(!v||!['rename','delete','restore'].includes(v.kind)||!gitBranch(v.ref)||!gitOid(v.oid)||
  !gitOid(v.mainOid)||v.mainOid!==row.refs['refs/heads/main']||
  (v.kind==='rename'?!gitBranch(v.newRef):v.newRef!==null))fail('INTEGRITY');
 return {...repository,bundle:row.bundle,digest:row.digest,
  intent:{kind:v.kind,ref:v.ref,oid:v.oid,newRef:v.newRef,mainOid:v.mainOid}};
}

// Server-only adapter. Requests cannot supply a pool, SQL, actor or authority.
// The shared transaction performs final current Account/MFA proof before COMMIT.
export function createNativeGitBranchStore({pool,verifyLiveSession}){
 const transact=createNativeGitTransaction({pool,verifyLiveSession});
 async function tx(session,work,stillAllowed=()=>true){
  return transact(session,async c=>{
   if((await c.query("select to_regnamespace('studio_git_branch_private') is not null and to_regnamespace('studio_git_draft_private') is not null as ready")).rows[0]?.ready!==true)fail('UNAVAILABLE');
   if((await c.query(catalog)).rows[0]?.safe!==true)fail('ACCESS_DENIED');
   try{return await work(c);}
   catch(error){
    if(typeof error?.code==='string'&&Object.hasOwn(branchErrors,error.code))fail(branchErrors[error.code]);
    throw error;
   }
  },stillAllowed);
 }
 async function read(session,op,input,stillAllowed){
  return tx(session,async c=>result((await c.query(
   'select studio_git_branch_private.command($1,$2::jsonb) as result',[op,JSON.stringify(input)])).rows[0]?.result,op),stillAllowed);
 }
 return Object.freeze({
  capability:(session,stillAllowed)=>tx(session,async()=>({enabled:true,limits:branchLimits}),stillAllowed),
  state(session,repositoryId,stillAllowed){
   validateBranchAction({action:'branchState',repositoryId});
   return read(session,'state',{repositoryId},stillAllowed);
  },
  outcome(session,repositoryId,operationId,stillAllowed){
   validateBranchAction({action:'branchOutcome',repositoryId,operationId});
   return read(session,'outcome',{repositoryId,operationId},stillAllowed);
  },
  prepare(session,data,stillAllowed){
   validateBranchAction(data);
   if(!['renameBranch','deleteBranch','restoreBranch'].includes(data.action))fail('INVALID_ARGUMENTS');
   return tx(session,async c=>checkedSnapshot((await c.query(
    'select * from studio_git_branch_private.prepare($1::jsonb)',[JSON.stringify(data)])).rows[0]),stillAllowed);
  },
  publish(session,data,snapshot,value,stillAllowed){
   validateBranchAction(data);
   const v=snapshot?.intent;
   if(!v||snapshot.repositoryId!==data.repositoryId||snapshot.revision!==data.revision||
    !value?.intent||['kind','ref','oid','newRef','mainOid'].some(k=>v[k]!==value.intent[k]))fail('INTEGRITY');
   const expected={...snapshot.refs};
   if(v.kind==='restore')expected[v.ref]=v.oid;
   else{delete expected[v.ref];if(v.kind==='rename')expected[v.newRef]=v.oid;}
   if(!sameRefs(value.refs,expected))fail('INTEGRITY');
   try{inspectGitBundle(value.bundle,value.refs);}catch{fail('INTEGRITY');}
   return tx(session,async c=>result((await c.query(
    'select studio_git_branch_private.publish($1::jsonb,$2,$3,$4,$5::jsonb) as result',
    [JSON.stringify(data),snapshot.authority,v.mainOid,value.bundle,JSON.stringify(value.refs)])).rows[0]?.result,'mutation'),stillAllowed);
  }
 });
}
