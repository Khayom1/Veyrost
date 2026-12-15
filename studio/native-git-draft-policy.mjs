import {GitStoreError,gitUuid} from './native-git-store.mjs';
import {gitOid,gitBranch} from './native-git-pack.mjs';
import {gitWorkspacePath} from './native-git-workspace-policy.mjs';
export const draftLimits=Object.freeze({changes:16,fileBytes:16384,draftBytes:131072,requestBytes:196608,responseBytes:524288,diffBytes:131072});
const fail=()=>{throw new GitStoreError('INVALID_ARGUMENTS')};
const exact=(v,keys)=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const integer=(v,max)=>Number.isSafeInteger(v)&&v>=1&&v<=max;
export const draftText=v=>typeof v==='string'&&v.isWellFormed()&&!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(v)&&Buffer.byteLength(v)<=draftLimits.fileBytes;
export const draftMessage=v=>typeof v==='string'&&v.isWellFormed()&&v.trim().length>0&&v.length<=120&&!/[\x00-\x1f\x7f]/.test(v);
export function validDraftChanges(changes,normalized=false){
 if(!Array.isArray(changes)||changes.length>draftLimits.changes||Buffer.byteLength(JSON.stringify(changes))>draftLimits.draftBytes)return false;
 const ids=new Set(),paths=new Set();
 for(const c of changes){
  if(!exact(c,['id','kind','path','target','content',...(normalized?['mode','baseOid','staged']:[])])||
   !gitUuid(c.id)||ids.has(c.id)||!gitWorkspacePath(c.path)||paths.has(c.path)||
   !['create','write','remove','rename'].includes(c.kind)||
   (c.kind==='rename'?(!gitWorkspacePath(c.target)||c.target===c.path):c.target!==null)||
   (['create','write'].includes(c.kind)?!draftText(c.content):
    c.kind==='remove'?c.content!==null:!(c.content===null||draftText(c.content))))return false;
  if(normalized&&(!['100644','100755'].includes(c.mode)||typeof c.staged!=='boolean'||
   (c.kind==='create'?(c.baseOid!==null||c.mode!=='100644'):!gitOid(c.baseOid))))return false;
  ids.add(c.id);paths.add(c.path);
 }
 return true;
}
export const branchLimits=Object.freeze({refs:16,revisions:128,journalEvents:512,journalBytes:1048576});
export const branchActions=Object.freeze(['branchState','branchOutcome','renameBranch','deleteBranch','restoreBranch']);
export function validateBranchAction(v){
 if(!v||typeof v.action!=='string')fail();
 const shape=(...keys)=>exact(v,['action',...keys]);
 const base=()=>gitUuid(v.repositoryId),mutation=()=>base()&&integer(v.revision,128)&&gitUuid(v.operationId);
 let valid=false;
 switch(v.action){
  case 'branchState':valid=shape('repositoryId')&&base();break;
  case 'branchOutcome':valid=shape('repositoryId','operationId')&&base()&&gitUuid(v.operationId);break;
  case 'renameBranch':valid=shape('repositoryId','revision','ref','oid','newRef','operationId')&&mutation()&&gitBranch(v.ref)&&gitOid(v.oid)&&gitBranch(v.newRef)&&v.newRef!==v.ref;break;
  case 'deleteBranch':valid=shape('repositoryId','revision','ref','oid','confirmation','operationId')&&mutation()&&gitBranch(v.ref)&&gitOid(v.oid)&&v.confirmation===v.ref.slice(11);break;
  case 'restoreBranch':valid=shape('repositoryId','revision','receiptId','confirmation','operationId')&&mutation()&&gitUuid(v.receiptId)&&typeof v.confirmation==='string'&&gitBranch('refs/heads/'+v.confirmation);break;
 }
 if(!valid)fail();return v;
}

export function validateDraftAction(v){
 if(!v||typeof v.action!=='string')fail();
 if(branchActions.includes(v.action))return validateBranchAction(v);
 const shape=(...keys)=>exact(v,['action',...keys]);
 const draft=()=>gitUuid(v.draftId),rev=()=>integer(v.revision,256);
 let valid=false;
 switch(v.action){
  case 'repositories':case 'list':valid=shape();break;
  case 'createBranch':valid=shape('repositoryId','revision','baseRef','baseOid','ref')&&gitUuid(v.repositoryId)&&integer(v.revision,128)&&gitBranch(v.baseRef)&&gitOid(v.baseOid)&&gitBranch(v.ref)&&v.ref!=='refs/heads/main';break;
  case 'open':valid=shape('repositoryId','revision','ref','oid')&&gitUuid(v.repositoryId)&&integer(v.revision,128)&&gitBranch(v.ref)&&v.ref!=='refs/heads/main'&&gitOid(v.oid);break;
  case 'get':valid=shape('draftId')&&draft();break;
  case 'save':valid=shape('draftId','revision','changes')&&draft()&&rev()&&validDraftChanges(v.changes);break;
  case 'stage':valid=shape('draftId','revision','changeId','staged')&&draft()&&rev()&&gitUuid(v.changeId)&&typeof v.staged==='boolean';break;
  case 'refresh':case 'discard':valid=shape('draftId','revision')&&draft()&&rev();break;
  case 'tree':valid=shape('draftId','path','offset')&&draft()&&gitWorkspacePath(v.path,true)&&Number.isInteger(v.offset)&&v.offset>=0&&v.offset<=2048;break;
  case 'file':valid=shape('draftId','path')&&draft()&&gitWorkspacePath(v.path);break;
  case 'preview':valid=shape('draftId','staged')&&draft()&&typeof v.staged==='boolean';break;
  case 'commit':valid=shape('draftId','revision','message')&&draft()&&rev()&&draftMessage(v.message);break;
 }
 if(!valid)fail();return v;
}
export function draftChangeInput(c){
 return {id:c.id,kind:c.kind,path:c.path,target:c.target,content:c.content};
}
export function draftWritable(snapshot,ref){
 return snapshot?.archived===false&&Array.isArray(snapshot.permissions)&&snapshot.permissions.includes('write')&&
  Array.isArray(snapshot.protectedRefs)&&!snapshot.protectedRefs.includes(ref)&&ref!=='refs/heads/main'&&
  gitBranch(ref)&&gitOid(snapshot.refs?.[ref]);
}
