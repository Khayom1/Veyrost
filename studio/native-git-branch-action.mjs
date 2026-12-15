import {GitStoreError,nativeGitIdentity} from './native-git-store.mjs';
import {nativeGitBranchLifecycle} from './native-git-process.mjs';
import {validateBranchAction} from './native-git-draft-policy.mjs';
const fail=code=>{throw new GitStoreError(code)};
export async function nativeGitBranchAction({store,session,data,stillAllowed}){
 validateBranchAction(data);
 if(!store)fail('UNAVAILABLE');
 const allowed=()=>stillAllowed()===true&&Boolean(nativeGitIdentity(session));
 if(!allowed())fail('ACCESS_DENIED');
 if(data.action==='branchState')return store.state(session,data.repositoryId,allowed);
 if(data.action==='branchOutcome')return store.outcome(session,data.repositoryId,data.operationId,allowed);
 const snapshot=await store.prepare(session,data,allowed);
 if(!allowed())fail('ACCESS_DENIED');
 // Native Git performs the actual reachability/ref transaction in an isolated
 // candidate. No PostgreSQL transaction remains open during subprocess work.
 const value=await nativeGitBranchLifecycle(snapshot,snapshot.intent);
 if(!allowed())fail('ACCESS_DENIED');
 return store.publish(session,data,snapshot,value,allowed);
}
