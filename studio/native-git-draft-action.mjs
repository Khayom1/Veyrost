import {GitStoreError,nativeGitIdentity} from './native-git-store.mjs';
import {nativeGitDraft,nativeGitDraftBranch,nativeGitWorkspaceRead} from './native-git-process.mjs';
import {validateDraftAction,draftWritable,validDraftChanges,branchActions} from './native-git-draft-policy.mjs';
import {nativeGitBranchAction} from './native-git-branch-action.mjs';
const fail=code=>{throw new GitStoreError(code)};
const sameChange=(a,b)=>a&&b&&['id','kind','path','target','content','mode','baseOid'].every(k=>a[k]===b[k]);
const samePins=(a,b)=>a?.repositoryId===b?.repositoryId&&a?.revision===b?.revision&&a?.authority===b?.authority;
export async function nativeGitDraftAction({store,nativeStore,branchStore,session,data,stillAllowed}){
 validateDraftAction(data);
 const allowed=()=>stillAllowed()===true&&Boolean(nativeGitIdentity(session));
 if(!allowed())fail('ACCESS_DENIED');
 if(branchActions.includes(data.action))return nativeGitBranchAction({store:branchStore,session,data,stillAllowed:allowed});
 if(data.action==='repositories'){
  const rows=await nativeStore.list(session);
  if(!allowed())fail('ACCESS_DENIED');
  const branchLifecycle=branchStore?await branchStore.capability(session,allowed):{enabled:false};
  if(!allowed())fail('ACCESS_DENIED');
  return {repositories:rows.filter(r=>r.archived===false&&r.permissions?.includes('write')),branchLifecycle};
 }
 if(data.action==='list')return store.list(session,allowed);
 if(data.action==='createBranch'){
  const snapshot=await nativeStore.get(session,data.repositoryId);
  if(!allowed()||snapshot.archived||!snapshot.permissions?.includes('write')||
   !Array.isArray(snapshot.protectedRefs)||snapshot.protectedRefs.includes(data.ref))fail('ACCESS_DENIED');
  if(snapshot.revision!==data.revision||snapshot.refs[data.baseRef]!==data.baseOid)fail('CONFLICT');
  const value=await nativeGitDraftBranch(snapshot,data);
  if(!allowed())fail('ACCESS_DENIED');
  value.authority=snapshot.authority;
  const revision=await nativeStore.commit(session,snapshot.repositoryId,snapshot.revision,value,allowed);
  return {repositoryId:snapshot.repositoryId,revision,ref:data.ref,oid:data.baseOid};
 }
 if(data.action==='open'){
  const snapshot=await nativeStore.get(session,data.repositoryId);
  if(!draftWritable(snapshot,data.ref)||!allowed())fail('ACCESS_DENIED');
  if(snapshot.revision!==data.revision||snapshot.refs[data.ref]!==data.oid)fail('CONFLICT');
  return store.open(session,{repositoryId:data.repositoryId,ref:data.ref,baseOid:data.oid,gitRevision:data.revision,authority:snapshot.authority},allowed);
 }
 if(['stage','refresh','discard'].includes(data.action)){
  const {action,...input}=data;return store[action](session,input,allowed);
 }
 const current=await store.get(session,data.draftId,allowed),draft=current.draft;
 if(data.action==='get')return current;
 if(['save','commit'].includes(data.action)&&draft.revision!==data.revision)fail('CONFLICT');
 if(draft.stale)fail('CONFLICT');
 const snapshot=await nativeStore.get(session,draft.repositoryId);
 if(!draftWritable(snapshot,draft.ref)||!allowed())fail('ACCESS_DENIED');
 if(!samePins(snapshot,current.repository)||snapshot.refs[draft.ref]!==draft.baseOid)fail('CONFLICT');
 const input={ref:draft.ref,oid:draft.baseOid,changes:draft.changes};
 if(data.action==='save'){
  const result=await nativeGitDraft(snapshot,{...input,changes:data.changes});
  const changes=result.changes.map(c=>({...c,staged:draft.changes.some(old=>old.staged&&sameChange(old,c))}));
  if(!allowed()||!validDraftChanges(changes,true))fail('ACCESS_DENIED');
  return store.save(session,draft.draftId,draft.revision,changes,allowed);
 }
 if(data.action==='commit'){
  const value=await nativeGitDraft(snapshot,{...input,message:data.message});
  const left=draft.changes.filter(c=>!c.staged);
  if(!allowed()||left.length!==value.remainingChanges.length||
   left.some((c,i)=>!sameChange(c,value.remainingChanges[i])||value.remainingChanges[i].staged))fail('ACCESS_DENIED');
  return store.publish(session,draft.draftId,draft.revision,value,allowed);
 }
 let result;
 if(data.action==='preview')result=await nativeGitDraft(snapshot,{...input,stagedOnly:data.staged});
 else{
  const request={action:'workspaceRead',repositoryId:draft.repositoryId,revision:snapshot.revision,
   ref:draft.ref,oid:draft.baseOid,operation:data.action,path:data.path,...(data.action==='tree'?{offset:data.offset}:{})};
  result=await nativeGitWorkspaceRead(snapshot,request);
  if(data.action==='file'){
   result.editable=result.binary===false&&result.renderable===true&&result.entry.size<=16384;
   if(!result.editable){result.text=null;result.renderable=false;}
  }
 }
 if(!allowed())fail('ACCESS_DENIED');
 const latest=await store.get(session,draft.draftId,allowed);
 if(latest.draft.revision!==draft.revision||latest.draft.stale||!samePins(latest.repository,snapshot))fail('CONFLICT');
 return {draftId:draft.draftId,revision:draft.revision,...result};
}
