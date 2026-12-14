import {gitUuid,GitStoreError,nativeGitIdentity} from './native-git-store.mjs';
import {gitBranch} from './native-git-pack.mjs';
const roles=Object.freeze(['maintainer','developer','reviewer','readonly']);
const exact=(v,keys)=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const integer=(v,max)=>Number.isSafeInteger(v)&&v>=1&&v<=max;
const content=(v,max)=>typeof v==='string'&&v.isWellFormed()&&v.trim().length>0&&v.length<=max&&!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(v);
export function validNativeCollaborationAction(v){
 if(!v||!gitUuid(v.repositoryId))return false;
 const shape=(...keys)=>exact(v,['action','repositoryId',...keys]);
 const access=()=>integer(v.accessRevision,512),pull=()=>gitUuid(v.pullId);
 const comment=()=>pull()&&gitUuid(v.commentId)&&integer(v.commentRevision,32);
 switch(v.action){
  case 'accessView':return shape();
  case 'accessEnable':return shape('revision','confirmation')&&integer(v.revision,128)&&content(v.confirmation,60);
  case 'accessAdopt':return shape('revision','accessRevision','orgId','confirmation')&&integer(v.revision,128)&&Number.isInteger(v.accessRevision)&&v.accessRevision>=0&&v.accessRevision<=512&&gitUuid(v.orgId)&&content(v.confirmation,60);
  case 'accessGrant':return shape('accessRevision','kind','target','role')&&access()&&['subject','team'].includes(v.kind)&&gitUuid(v.target)&&roles.includes(v.role);
  case 'accessRevoke':return shape('accessRevision','kind','target')&&access()&&['subject','team'].includes(v.kind)&&gitUuid(v.target);
  case 'accessSettings':return shape('accessRevision','requiredApprovals','protectedRefs')&&access()&&integer(v.requiredApprovals,3)&&Array.isArray(v.protectedRefs)&&v.protectedRefs.length>=1&&v.protectedRefs.length<=8&&new Set(v.protectedRefs).size===v.protectedRefs.length&&v.protectedRefs.includes('refs/heads/main')&&v.protectedRefs.every(gitBranch);
  case 'reviewAssign':return shape('pullId','reviewEpoch','reviewers')&&pull()&&integer(v.reviewEpoch,128)&&Array.isArray(v.reviewers)&&v.reviewers.length<=8&&v.reviewers.every(gitUuid)&&new Set(v.reviewers).size===v.reviewers.length;
  case 'reviewComment':return shape('pullId','parentId','body')&&pull()&&(v.parentId===null||gitUuid(v.parentId))&&content(v.body,2000);
  case 'reviewEditComment':return shape('pullId','commentId','commentRevision','body')&&comment()&&content(v.body,2000);
  case 'reviewDeleteComment':return shape('pullId','commentId','commentRevision')&&comment();
  case 'reviewResolve':return shape('pullId','commentId','commentRevision','resolved')&&comment()&&typeof v.resolved==='boolean';
  default:return false;
 }
}
export async function nativeGitCollaborationAction({store,session,data,stillAllowed}){
 if(!validNativeCollaborationAction(data))throw new GitStoreError('INVALID_ARGUMENTS');
 if(typeof store?.collaborate!=='function'||!nativeGitIdentity(session)||stillAllowed()!==true)throw new GitStoreError('ACCESS_DENIED');
 return store.collaborate(session,data,stillAllowed);
}
export const nativeRepositoryPermission=(repo,permission)=>
 Array.isArray(repo?.permissions)?repo.permissions.includes(permission):repo?.authority===undefined;
export const nativeRepositoryAuthority=(first,second)=>first?.authority===second?.authority;
