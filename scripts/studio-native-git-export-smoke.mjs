import assert from 'node:assert/strict';
import {writeFile,rm} from 'node:fs/promises';
import {join,dirname} from 'node:path';
import {createHash} from 'node:crypto';

export async function nativeGitExportSmoke({store,a,b,active,id,client,git,controlResponse,report}){
 const repo=await store.get(a,id),data={action:'exportBundle',repositoryId:id,revision:repo.revision};
 assert.equal(repo.archived,true,'This fixture must verify exports of an archived repository');
 for(const [who,input,status] of [
  ['b',data,403],['none',data,401],['a',{...data,ownerId:b.ownerId},400],['a',{...data,revision:repo.revision-1},409]
 ]){
  const denied=await controlResponse(who,input);assert.equal(denied.status,status);assert.equal((await denied.arrayBuffer()).byteLength,0);
 }
 active.delete(a.sessionId);
 try{assert.equal((await controlResponse('a',data)).status,403)}finally{active.add(a.sessionId)}
 const beforeMfa=a.mfaAt;a.mfaAt=Date.now()-300001;
 try{assert.equal((await controlResponse('a',data)).status,401)}finally{a.mfaAt=beforeMfa}
 const response=await controlResponse('a',data);assert.equal(response.status,200);
 assert.equal(response.headers.get('content-type'),'application/x-git-bundle');
 assert.equal(response.headers.get('cache-control'),'private, no-store');assert.equal(response.headers.get('set-cookie'),null);
 const bytes=Buffer.from(await response.arrayBuffer());assert.deepEqual(bytes,repo.bundle);
 assert.equal(response.headers.get('content-length'),String(bytes.length));
 assert.equal(response.headers.get('x-veyrost-bundle-sha256'),createHash('sha256').update(bytes).digest('hex'));
 assert.equal(response.headers.get('x-veyrost-repository-revision'),String(repo.revision));
 const exported=join(dirname(client),'portable.bundle'),restored=join(dirname(client),'offline-restored');
 try{
  await writeFile(exported,bytes,{mode:0o600});await git(client,['bundle','verify',exported]);
  await git(dirname(client),['clone','--quiet','--branch','main','--',exported,restored]);
  await git(restored,['fsck','--strict']);
  for(const [ref,oid] of Object.entries(repo.refs)){
   const imported=(await git(restored,['rev-parse','refs/remotes/origin/'+ref.slice(11)])).toString().trim();
   assert.equal(imported,oid,'Offline clone must retain every accepted branch and OID');
   assert.deepEqual(await git(restored,['cat-file','commit',oid]),await git(client,['cat-file','commit',oid]));
  }
  assert.deepEqual(await git(restored,['show','HEAD:binary.dat']),Buffer.from([0,255,254,1,2,3,128,0]));
  assert.ok((await git(restored,['rev-list','--merges','--all'])).toString().trim(),'Merge history must survive offline export');
 }finally{await rm(exported,{force:true});await rm(restored,{recursive:true,force:true})}
 assert.equal((await store.get(a,id)).revision,repo.revision);
 report('PASS archived native Git bundle export: live owner/MFA isolation, revision pin, exact checksum and binary, offline clone of every branch, original commits/merge parents and strict fsck');
}
