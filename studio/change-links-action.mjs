import {GitStoreError,nativeGitIdentity} from './native-git-store.mjs';
import {validateChangeLinksAction} from './change-links-policy.mjs';
import {nativeGitChangeLinkRead} from './native-git-process.mjs';

export async function changeLinksAction({store,session,data,stillAllowed}){
 validateChangeLinksAction(data);
 const allowed=()=>stillAllowed()===true&&!!nativeGitIdentity(session);
 if(!allowed())throw new GitStoreError('ACCESS_DENIED');
 const native=data.action==='attachCommit'||data.action==='resolve'||data.action==='candidates'&&data.kind==='commit';
 if(!native)return store.run(session,data,allowed);
 const prepared=await store.prepare(session,data,allowed);
 if(!allowed())throw new GitStoreError('ACCESS_DENIED');
 if(prepared.result)return prepared.result;
 const result=await nativeGitChangeLinkRead(prepared.snapshot,prepared.request);
 if(!allowed())throw new GitStoreError('ACCESS_DENIED');
 return store.publish(session,data,prepared,result,allowed);
}
