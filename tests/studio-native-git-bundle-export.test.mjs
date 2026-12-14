import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {exportNativeGitBundle} from '../studio/native-git-export.mjs';
import {initialGitRepository} from '../studio/native-git-process.mjs';
import {GitStoreError} from '../studio/native-git-store.mjs';

test('native bundle export requires exact revision-pinned input and a live read lease',async()=>{
 let reads=0;const repositoryId=randomUUID(),store={get(){reads++}};
 for(const data of [null,[],{action:'exportBundle',repositoryId},
  {action:'exportBundle',repositoryId,revision:1,ownerId:randomUUID()},
  {action:'exportBundle',repositoryId:'invalid',revision:1},
  {action:'exportBundle',repositoryId,revision:129},
  {action:'exportBundle',repositoryId,revision:0},
  {action:'constructor',repositoryId,revision:1}]){
  await assert.rejects(()=>exportNativeGitBundle({store,data,stillAllowed:()=>true}),{code:'INVALID_ARGUMENTS'});
 }
 await assert.rejects(()=>exportNativeGitBundle({store,data:{action:'exportBundle',repositoryId,revision:1},stillAllowed:()=>false}),{code:'ACCESS_DENIED'});
 assert.equal(reads,0);
});

test('native bundle export releases the exact binary only after a second live snapshot check',async()=>{
 const initial=await initialGitRepository(),repositoryId=randomUUID();
 const snapshot={...initial,repositoryId,revision:1,digest:createHash('sha256').update(initial.bundle).digest('hex')};
 const session={ownerId:randomUUID(),sessionId:randomUUID(),mfaAt:Date.now(),expiresAt:Date.now()+240000,aal:'aal2',anonymous:false,revoked:false};
 const data={action:'exportBundle',repositoryId,revision:1};let reads=0,checks=0;
 const store={async get(){reads++;return snapshot}};
 const run=(selected=store,stillAllowed=()=>true)=>exportNativeGitBundle({store:selected,session,data,stillAllowed});
 const response=await run(store,()=>{checks++;return true});
 assert.equal(reads,2);assert.equal(checks,3);
 assert.deepEqual(Buffer.from(await response.arrayBuffer()),initial.bundle);
 assert.equal(response.headers.get('content-length'),String(initial.bundle.length));
 assert.equal(response.headers.get('x-veyrost-bundle-sha256'),snapshot.digest);
 assert.equal(response.headers.get('x-veyrost-repository-revision'),'1');
 assert.equal(response.headers.get('content-disposition'),'attachment; filename="veyrost-'+repositoryId+'-r1.bundle"');
 assert.equal(response.headers.get('cache-control'),'private, no-store');
 assert.equal(response.headers.get('x-content-type-options'),'nosniff');
 reads=0;
 await assert.rejects(()=>run({async get(){return ++reads===1?snapshot:{...snapshot,revision:2}}}),{code:'CONFLICT'});
 reads=0;
 await assert.rejects(()=>run({async get(){if(++reads===2)throw new GitStoreError('ACCESS_DENIED');return snapshot}}),{code:'ACCESS_DENIED'});
 checks=0;await assert.rejects(()=>run(store,()=>++checks<3),{code:'ACCESS_DENIED'});assert.equal(checks,3);
 reads=0;
 await assert.rejects(()=>run({async get(){if(++reads===2)session.mfaAt=Date.now()-300001;return snapshot}}),{code:'ACCESS_DENIED'});
 session.mfaAt=Date.now();
 for(const broken of [
  {...snapshot,repositoryId:randomUUID()},
  {...snapshot,digest:'0'.repeat(64)},
  {...snapshot,bundle:Buffer.alloc(4*1024*1024+1)},
  {...snapshot,bundle:Buffer.from('corrupt'),digest:createHash('sha256').update('corrupt').digest('hex')}
 ])await assert.rejects(()=>run({async get(){return broken}}),{code:'INTEGRITY'});
});
