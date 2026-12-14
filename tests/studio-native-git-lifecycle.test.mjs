import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {nativeGitLifecycleAction} from '../studio/native-git-lifecycle.mjs';
import {createNativeGitGrants,createNativeGitService} from '../studio/native-git-service.mjs';
import {GitStoreError} from '../studio/native-git-store.mjs';

test('repository metadata actions have exact shapes and refuse cancelled requests before storage',async()=>{
 let writes=0;
 const store={editRepository(){writes++}},repositoryId=randomUUID();
 for(const data of [null,[],{action:'repositoryRename',repositoryId,revision:1},
  {action:'repositoryArchive',repositoryId,revision:1,name:'extra'},
  {action:'repositoryArchive',repositoryId,revision:1,ownerId:randomUUID()},
  {action:'repositoryUnarchive',repositoryId:'invalid',revision:1},
  {action:'repositoryDelete',repositoryId,revision:1},
  {action:'repositoryArchive',repositoryId,revision:0},
  {action:'constructor',repositoryId,revision:1}]){
  await assert.rejects(()=>nativeGitLifecycleAction({store,data,stillAllowed:()=>true}),{code:'INVALID_ARGUMENTS'});
 }
 await assert.rejects(()=>nativeGitLifecycleAction({store,data:{action:'repositoryArchive',repositoryId,revision:1},stillAllowed:()=>false}),{code:'ACCESS_DENIED'});
 assert.equal(writes,0);
});

test('archive revokes grants only after a successful persistence transaction',async()=>{
 const repositoryId=randomUUID(),session={ownerId:randomUUID()},calls=[];
 let fail=false;
 const store={async editRepository(...args){calls.push(args.slice(0,5));if(fail)throw new GitStoreError('CONFLICT');return {revision:4}}};
 const broker={revoke(owner,id){calls.push([owner,id])}};
 const run=(action,extra={})=>nativeGitLifecycleAction({store,broker,session,stillAllowed:()=>true,data:{action,repositoryId,revision:3,...extra}});
 assert.deepEqual(await run('repositoryRename',{name:'New name'}),{revision:4});
 assert.equal(calls.length,1);assert.deepEqual(calls.pop(),[session,repositoryId,3,'rename','New name']);
 for(const [action,operation] of [['repositoryArchive','archive'],['repositoryUnarchive','unarchive']]){
  await run(action);assert.deepEqual(calls.splice(0),[[session,repositoryId,3,operation,null],[session.ownerId,repositoryId]]);
 }
 fail=true;await assert.rejects(()=>run('repositoryArchive'),{code:'CONFLICT'});assert.equal(calls.length,1);
});

test('archive denies new and already-issued write grants before native execution',async()=>{
 const session={ownerId:randomUUID(),sessionId:randomUUID(),mfaAt:Date.now(),expiresAt:Date.now()+240000,aal:'aal2',anonymous:false,revoked:false};
 const repositoryId=randomUUID();let archived=false;
 const store={async get(){return {repositoryId,revision:1,archived}},async commit(){assert.fail('Archived repository reached a write')}};
 const broker=createNativeGitGrants({store}),origin='https://git.example.invalid';
 const write=await broker.issue(session,repositoryId,'write','refs/heads/work');
 archived=true;
 await assert.rejects(()=>broker.issue(session,repositoryId,'write','refs/heads/work'),{code:'ACCESS_DENIED'});
 assert.ok((await broker.issue(session,repositoryId,'read')).secret);
 const service=createNativeGitService({enabled:true,isolated:true,origin,store,broker,admit:async()=>true});
 const response=await service(new Request(origin+'/git/'+repositoryId+'.git/info/refs?service=git-receive-pack',{
  headers:{authorization:'Basic '+Buffer.from('studio:'+write.secret).toString('base64')}
 }));
 assert.equal(response.status,403);
});
