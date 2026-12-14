import {createCollaborativeNativeGitStore} from '../studio/native-git-collaboration-store.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {validNativeCollaborationAction} from '../studio/native-git-collaboration.mjs';
import {nativeGitCollaborationRoute} from '../studio/native-git-collaboration-app.mjs';
import {createNativeGitGrants,createNativeGitService,createNativeGitApi} from '../studio/native-git-service.mjs';
import {initialGitRepository} from '../studio/native-git-process.mjs';
const user=()=>({ownerId:randomUUID(),sessionId:randomUUID(),aal:'aal2',anonymous:false,revoked:false,mfaAt:Date.now(),expiresAt:Date.now()+240000});
const id=randomUUID(),person=randomUUID(),pullId=randomUUID();
test('repository collaboration refuses actor, role escalation, malformed scope and unbounded input',()=>{
 const grant={action:'accessGrant',repositoryId:id,accessRevision:1,kind:'subject',target:person,role:'reviewer'};
 assert.equal(validNativeCollaborationAction(grant),true);
 for(const patch of [{actor:person},{role:'owner'},{role:'administrator'},{kind:'organization'},{accessRevision:0},{target:'someone@example.invalid'}])
  assert.equal(validNativeCollaborationAction({...grant,...patch}),false);
 const protectedRefs={action:'accessSettings',repositoryId:id,accessRevision:1,requiredApprovals:2,protectedRefs:['refs/heads/main','refs/heads/release']};
 assert.equal(validNativeCollaborationAction(protectedRefs),true);
 for(const refs of [[],['refs/heads/release'],['refs/heads/main','refs/heads/main'],['refs/heads/main','refs/heads/../secret']])
  assert.equal(validNativeCollaborationAction({...protectedRefs,protectedRefs:refs}),false);
 const comment={action:'reviewComment',repositoryId:id,pullId,parentId:null,body:'A real comment\nwith two lines'};
 assert.equal(validNativeCollaborationAction(comment),true);
 for(const body of ['','x'.repeat(2001),'\ud800','hidden\u0000text'])assert.equal(validNativeCollaborationAction({...comment,body}),false);
 assert.equal(validNativeCollaborationAction({action:'reviewAssign',repositoryId:id,pullId,reviewEpoch:1,reviewers:[person,person]}),false);
});
test('read and write grants pin authority and revision; reviewer cannot receive write authority',async()=>{
 const identity=user(),initial=await initialGitRepository();
 let repo={repositoryId:id,name:'Actual fixture',archived:false,revision:1,...initial,authority:'acl:1:org:3',permissions:['read','review'],protectedRefs:['refs/heads/main']};
 const store={get:async()=>({...repo}),commit:async()=>{throw Error('not reached')}};
 const broker=createNativeGitGrants({store}),read=await broker.issue(identity,id,'read');
 await assert.rejects(()=>broker.issue(identity,id,'write','refs/heads/work'));
 const service=createNativeGitService({enabled:true,isolated:true,origin:'https://git.fixture.invalid',store,broker,admit:async()=>true});
 const request=()=>new Request('https://git.fixture.invalid/git/'+id+'.git/info/refs?service=git-upload-pack',{headers:{authorization:'Basic '+Buffer.from('studio:'+read.secret).toString('base64')}});
 repo={...repo,authority:'acl:2:org:3'};assert.equal((await service(request())).status,409);
 repo={...repo,authority:'acl:1:org:3',revision:2};assert.equal((await service(request())).status,409);
 repo={...repo,revision:1};assert.equal((await service(request())).status,200);
 repo={...repo,permissions:['read','write'],protectedRefs:['refs/heads/main','refs/heads/release']};
 await assert.rejects(()=>broker.issue(identity,id,'write','refs/heads/release'));
});
test('collaboration UI and API require a mounted private adapter and strict same-origin UTF-8 JSON',async()=>{
 const req=new Request('https://studio.veyrost.com/git-collaboration');
 assert.equal(nativeGitCollaborationRoute(req,{}).status,503);
 const options={enabled:true,store:{collaborate(){}}};
 const response=nativeGitCollaborationRoute(new Request('https://studio.veyrost.com/git-collaboration.js'),options);
 assert.match(response.headers.get('content-security-policy'),/frame-ancestors 'none'/);
 new Function(await response.text());
 assert.equal(nativeGitCollaborationRoute(new Request('https://evil.invalid/git-collaboration'),options),null);
 const identity=user();let calls=0;
 const api=createNativeGitApi({enabled:true,origin:'https://git.fixture.invalid',store:{list:async()=>[],create:async()=>{},collaborate:async()=>{calls++;return {ok:true}}},
  broker:{issue:async()=>{}},verifyBrowserSession:async()=>identity,admit:async()=>true});
 const request=(origin,body)=>new Request('https://studio.veyrost.com/api/native-git',{method:'POST',headers:{origin,'content-type':'application/json'},body});
 assert.equal((await api(request('https://evil.invalid',JSON.stringify({action:'accessView',repositoryId:id})))).status,403);
 assert.equal((await api(request('https://studio.veyrost.com',Buffer.from([123,34,97,34,58,34,255,34,125])))).status,403);
 assert.equal((await api(request('https://studio.veyrost.com',JSON.stringify({action:'accessView',repositoryId:id,actor:person})))).status,400);
 assert.equal(calls,0);
 assert.equal((await api(request('https://studio.veyrost.com',JSON.stringify({action:'accessView',repositoryId:id})))).status,200);
 assert.equal(calls,1);
});

test('collaborative adapter rejects an unbounded private pool before acquiring a connection',()=>{
 const pool={options:{max:2,connectionTimeoutMillis:5000,query_timeout:6500},connect(){throw Error('not called')}};
 assert.doesNotThrow(()=>createCollaborativeNativeGitStore({pool,verifyLiveSession:async()=>true}));
 for(const change of [{max:3},{max:0},{connectionTimeoutMillis:0},{connectionTimeoutMillis:5001},{query_timeout:0},{query_timeout:6501}]){
  assert.throws(()=>createCollaborativeNativeGitStore({pool:{...pool,options:{...pool.options,...change}},verifyLiveSession:async()=>true}),/Bounded/);
 }
});
