import {GitStoreError,gitUuid} from './native-git-store.mjs';

const operations=Object.freeze({repositoryRename:'rename',repositoryArchive:'archive',repositoryUnarchive:'unarchive'});
export async function nativeGitLifecycleAction({store,broker,session,data,stillAllowed}){
 const operation=Object.hasOwn(operations,data?.action)?operations[data.action]:null,keys=operation==='rename'?['action','repositoryId','revision','name']:['action','repositoryId','revision'];
 if(!operation||!data||Array.isArray(data)||Object.keys(data).length!==keys.length||!keys.every(key=>Object.hasOwn(data,key))||
  !gitUuid(data.repositoryId)||!Number.isSafeInteger(data.revision)||data.revision<1)throw new GitStoreError('INVALID_ARGUMENTS');
 if(stillAllowed()!==true)throw new GitStoreError('ACCESS_DENIED');
 const result=await store.editRepository(session,data.repositoryId,data.revision,operation,operation==='rename'?data.name:null,stillAllowed);
 // Revision CAS also invalidates old write grants if the process stops between
 // commit and this local cleanup. A new grant never revives an old approval.
 if(operation!=='rename')broker.revoke(session.ownerId,data.repositoryId);
 return result;
}
