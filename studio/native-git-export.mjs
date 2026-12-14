import {nativeRepositoryAuthority} from './native-git-collaboration.mjs';
import {createHash} from 'node:crypto';
import {GitStoreError,gitUuid,nativeGitIdentity} from './native-git-store.mjs';
import {gitLimits,inspectGitBundle} from './native-git-pack.mjs';

export async function exportNativeGitBundle({store,session,data,stillAllowed}){
 const keys=['action','repositoryId','revision'];
 if(!data||data.action!=='exportBundle'||Array.isArray(data)||Object.keys(data).length!==keys.length||
  !keys.every(key=>Object.hasOwn(data,key))||!gitUuid(data.repositoryId)||!Number.isSafeInteger(data.revision)||
  data.revision<1||data.revision>128)throw new GitStoreError('INVALID_ARGUMENTS');
 if(stillAllowed()!==true||!nativeGitIdentity(session))throw new GitStoreError('ACCESS_DENIED');
 const snapshot=await store.get(session,data.repositoryId);
 if(snapshot.revision!==data.revision)throw new GitStoreError('CONFLICT');
 if(snapshot.repositoryId!==data.repositoryId||!Buffer.isBuffer(snapshot.bundle)||snapshot.bundle.length>gitLimits.bundle||
  createHash('sha256').update(snapshot.bundle).digest('hex')!==snapshot.digest)throw new GitStoreError('INTEGRITY');
 try{inspectGitBundle(snapshot.bundle,snapshot.refs)}catch{throw new GitStoreError('INTEGRITY')}
 if(stillAllowed()!==true)throw new GitStoreError('ACCESS_DENIED');
 // This is a separate live-session/RLS transaction immediately before release.
 // No private bytes are returned if ownership, revocation or revision changes.
 const latest=await store.get(session,data.repositoryId);
 if(latest.revision!==snapshot.revision||!nativeRepositoryAuthority(snapshot,latest)||latest.digest!==snapshot.digest)throw new GitStoreError('CONFLICT');
 if(latest.repositoryId!==data.repositoryId||stillAllowed()!==true||!nativeGitIdentity(session))throw new GitStoreError('ACCESS_DENIED');
 return new Response(snapshot.bundle,{headers:{
  'Content-Type':'application/x-git-bundle',
  'Content-Length':String(snapshot.bundle.length),
  'Content-Disposition':'attachment; filename="veyrost-'+data.repositoryId+'-r'+data.revision+'.bundle"',
  'X-VEYROST-Bundle-SHA256':snapshot.digest,
  'X-VEYROST-Repository-Revision':String(data.revision),
  'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
  'Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'"
 }});
}
