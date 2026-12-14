import {GitStoreError,gitUuid} from './native-git-store.mjs';
import {nativeGitCompare,nativeGitMerge} from './native-git-process.mjs';
import {gitBranch,gitOid} from './native-git-pack.mjs';
import {nativeRepositoryPermission,nativeRepositoryAuthority} from './native-git-collaboration.mjs';

const shapes={
 pulls:['action','repositoryId'],
 pullOpen:['action','repositoryId','revision','sourceRef','title'],
 pullCompare:['action','repositoryId','pullId'],
 pullDetail:['action','repositoryId','pullId'],
 pullApprove:['action','repositoryId','pullId','sourceOid','targetOid'],
 pullClose:['action','repositoryId','pullId'],
 pullMerge:['action','repositoryId','pullId','revision','sourceOid','targetOid']
};
const fail=code=>{throw new GitStoreError(code)};
export async function nativeGitReviewAction({store,session,data,stillAllowed}){
 const keys=data?.action==='pullDetail'&&Object.hasOwn(data,'cursor')?[...shapes.pullDetail,'cursor']:shapes[data?.action];
 if(!keys||!data||Array.isArray(data)||Object.keys(data).length!==keys.length||
  !keys.every(key=>Object.hasOwn(data,key))||!gitUuid(data.repositoryId)||
  (keys.includes('pullId')&&!gitUuid(data.pullId))||(keys.includes('cursor')&&data.cursor!==null&&!gitUuid(data.cursor)))fail('INVALID_ARGUMENTS');
 const {repositoryId:id,pullId}=data;
 if(stillAllowed()!==true)fail('ACCESS_DENIED');
 if(data.action==='pulls')return store.listPulls(session,id);
 if(data.action==='pullDetail'){
  const {repository,pull,comments=[],nextCursor=null}=await store.getPull(session,id,pullId,data.cursor??null);
  const {bundle,digest,...view}=repository;return {repository:view,pull,comments,nextCursor};
 }
 if(data.action==='pullClose')return store.closePull(session,id,pullId,stillAllowed);
 if(data.action==='pullOpen'){
  if(!Number.isSafeInteger(data.revision)||data.revision<1||!gitBranch(data.sourceRef)||
    typeof data.title!=='string'||!data.title.isWellFormed()||!data.title.trim()||data.title.length>120||/[\x00-\x1f\x7f]/.test(data.title))fail('INVALID_ARGUMENTS');
  const repo=await store.get(session,id);
  if(repo.archived===true||!nativeRepositoryPermission(repo,'write'))fail('ACCESS_DENIED');
  if(repo.revision!==data.revision)fail('CONFLICT');
  await nativeGitCompare(repo,{sourceRef:data.sourceRef,sourceOid:repo.refs[data.sourceRef],targetOid:repo.refs['refs/heads/main']});
  return store.openPull(session,id,data.revision,data.sourceRef,data.title,stillAllowed,repo.authority);
 }
 const {repository,pull}=await store.getPull(session,id,pullId);
 if(repository.archived===true&&data.action!=='pullCompare')fail('ACCESS_DENIED');
 if(pull.stale||!['open','approved'].includes(pull.status))fail('CONFLICT');
 if(data.action==='pullCompare'){
  const comparison=await nativeGitCompare(repository,pull);
  const latest=await store.getPull(session,id,pullId);
  if(latest.repository.revision!==repository.revision||!nativeRepositoryAuthority(repository,latest.repository)||latest.pull.stale||!['open','approved'].includes(latest.pull.status))fail('CONFLICT');
  if(stillAllowed()!==true)fail('ACCESS_DENIED');
  return {pull:latest.pull,revision:latest.repository.revision,comparison};
 }
 if(!gitOid(data.sourceOid)||!gitOid(data.targetOid)||data.sourceOid!==pull.sourceOid||data.targetOid!==pull.targetOid)fail('CONFLICT');
 if(data.action==='pullApprove'){
  if(!nativeRepositoryPermission(repository,'review')||pull.canApprove===false)fail('ACCESS_DENIED');
  // Approval cannot bypass the complete, bounded comparison gate through a
  // hand-written API request. The exact source and target pins are persisted.
  await nativeGitCompare(repository,pull);
  return store.approvePull(session,id,pullId,data.sourceOid,data.targetOid,stillAllowed,{revision:repository.revision,authority:repository.authority});
 }
 if(pull.status!=='approved'||!nativeRepositoryPermission(repository,'merge'))fail('ACCESS_DENIED');
 if(!Number.isSafeInteger(data.revision)||data.revision!==repository.revision)fail('CONFLICT');
 const candidate=await nativeGitMerge(repository,pull);
 return store.mergePull(session,id,pullId,data.revision,data.sourceOid,data.targetOid,{...candidate,authority:repository.authority},stillAllowed);
}
