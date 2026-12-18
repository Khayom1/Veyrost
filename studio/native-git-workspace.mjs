import {nativeRepositoryAuthority} from './native-git-collaboration.mjs';
import {createHash} from 'node:crypto';
import {GitStoreError,nativeGitIdentity} from './native-git-store.mjs';
import {validateGitWorkspaceRead} from './native-git-workspace-policy.mjs';
import {nativeGitWorkspaceRead} from './native-git-process.mjs';

// Every private read is pinned to a stored revision and a reachable commit.
// The existing store remains the ownership/session/RLS authority.
const fail=code=>{throw new GitStoreError(code)};
export async function nativeGitWorkspaceAction({store,session,data,stillAllowed}){
 validateGitWorkspaceRead(data);
 const allowed=()=>stillAllowed()===true&&Boolean(nativeGitIdentity(session));
 if(!allowed())fail('ACCESS_DENIED');
 const snapshot=await store.get(session,data.repositoryId);
 if(snapshot.repositoryId!==data.repositoryId)fail('ACCESS_DENIED');
 if(snapshot.revision!==data.revision)fail('CONFLICT');
 if(!Object.hasOwn(snapshot.refs,data.ref))fail('INVALID_ARGUMENTS');
 if(data.operation==='commitChecks'&&snapshot.refs[data.ref]!==data.oid)fail('CONFLICT');
 const result=await nativeGitWorkspaceRead(snapshot,data);
 if(!allowed())fail('ACCESS_DENIED');
 const latest=await store.get(session,data.repositoryId);
 if(latest.repositoryId!==data.repositoryId||!allowed())fail('ACCESS_DENIED');
 if(latest.revision!==snapshot.revision||!nativeRepositoryAuthority(snapshot,latest)||latest.digest!==snapshot.digest||
  latest.refs[data.ref]!==snapshot.refs[data.ref])fail('CONFLICT');
 if(data.operation==='commitChecks'){
  const revision=snapshot.revision,ref=data.ref,oid=data.oid,{checks}=result;
  // v1 hash input: UTF-8 compact JSON, in the key order below, no newline.
  const payload={format:'veyrost-private-check-receipt-v1',repositoryId:snapshot.repositoryId,revision,ref,oid,checks};
  const sha256=createHash('sha256').update(JSON.stringify(payload)).digest('hex');
  return {revision,ref,oid,checks,receipt:{format:payload.format,repositoryId:payload.repositoryId,sha256}};
 }
 if(data.operation!=='raw')return {revision:snapshot.revision,ref:data.ref,oid:data.oid,...result};
 const bytes=result.bytes,digest=createHash('sha256').update(bytes).digest('hex');
 return new Response(bytes,{headers:{
  'Content-Type':'application/octet-stream','Content-Length':String(bytes.length),
  'Content-Disposition':'attachment; filename="veyrost-'+data.repositoryId+'-'+result.oid+'.bin"',
  'X-VEYROST-Content-SHA256':digest,'X-VEYROST-Git-Oid':result.oid,
  'X-VEYROST-Repository-Revision':String(snapshot.revision),
  'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
  'Content-Security-Policy':"default-src 'none'; sandbox; frame-ancestors 'none'"
 }});
}
