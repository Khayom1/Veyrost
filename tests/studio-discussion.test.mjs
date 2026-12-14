import test from 'node:test';
import assert from 'node:assert/strict';
import {validDiscussionAction,createDiscussionStore} from '../studio/discussion-store.mjs';
import {createDiscussionApp,createStudioDiscussionBackend} from '../studio/discussion-app.mjs';

const id='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222';
const identity=()=>({ownerId:id,sessionId:other,aal:'aal2',mfaAt:Date.now(),expiresAt:Date.now()+240000,anonymous:false,revoked:false});
const post={action:'post',channelId:id,parentId:null,body:'Hello\nСалом',idempotencyKey:other};
const request=(body=post,headers={})=>new Request('https://studio.veyrost.com/api/discussions',{method:'POST',
 headers:{Origin:'https://studio.veyrost.com','Content-Type':'application/json',...headers},body:JSON.stringify(body)});

test('discussion actions reject forged identities, coercible IDs, stale revisions, nested threads and oversized UTF-8',()=>{
 assert.equal(validDiscussionAction(post),true);
 for(const value of [
  {...post,subjectId:id},{...post,role:'owner'},{...post,channelId:[id]},{...post,idempotencyKey:[other]},
  {...post,parentId:{}},{...post,body:' '},{...post,body:'😀'.repeat(513)},{...post,body:'a\u0000b'},
  {action:'edit',channelId:id,messageId:other,revision:0,body:'changed'},
  {action:'mark_read',channelId:id,cursor:129},{action:'mark_read',channelId:id,cursor:'1'},
  {action:'resolve_report',channelId:id,reportId:other,state:'pending'},
  {action:'create_channel',orgId:id,teamId:null,slug:'xx',name:'x'}
 ])assert.equal(validDiscussionAction(value),false);
 assert.equal(validDiscussionAction({action:'create_channel',orgId:id,teamId:null,slug:'team-chat',name:'Team'}),true);
});

test('private store refuses an unbounded pool and the default backend never activates routes',async()=>{
 for(const options of [{},{max:3,connectionTimeoutMillis:5000,query_timeout:6500},{max:2,connectionTimeoutMillis:0,query_timeout:6500},
  {max:2,connectionTimeoutMillis:5000,query_timeout:0}])
  assert.throws(()=>createDiscussionStore({pool:{connect:async()=>{},options},verifyLiveSession:async()=>true}));
 const backend=createStudioDiscussionBackend();
 for(const path of ['/discussions','/discussion.js','/discussion.css','/api/discussions'])
  assert.equal((await backend.fetch(new Request('https://studio.veyrost.com'+path))).status,503);
 assert.throws(()=>createStudioDiscussionBackend({enabled:true}));
});

test('discussion HTTP rejects CSRF, bearer authority, malformed input, denied admission and stale sessions before persistence',async()=>{
 let calls=0,admitted=true,session=identity();
 const store={run:async()=>{calls++;return {subjectId:id}}};
 const app=createDiscussionApp({enabled:true,store,organizations:store,verifyBrowserSession:async()=>session,admit:async()=>admitted});
 assert.equal((await app(request())).status,200);assert.equal(calls,1);
 for(const headers of [{Origin:'https://evil.invalid'},{Authorization:'Bearer untrusted'},{'Sec-Fetch-Site':'cross-site'},
  {'Content-Encoding':'gzip'},{'Content-Type':'text/plain'}])assert.ok((await app(request(post,headers))).status>=400);
 assert.equal((await app(request({...post,ownerId:id}))).status,400);
 assert.equal((await app(request({...post,body:'x'.repeat(7000)}))).status,413);
 admitted=false;assert.equal((await app(request())).status,429);admitted=true;
 session={...identity(),revoked:true};assert.equal((await app(request())).status,401);
 session={...identity(),mfaAt:Date.now()-300001};assert.equal((await app(request())).status,401);
 assert.equal(calls,1);
});

test('responses are private and bounded; unexpected internal errors never expose credentials or SQL',async()=>{
 const store={run:async()=>{throw Error('secret database connection details')}};
 const app=createDiscussionApp({enabled:true,store,organizations:store,verifyBrowserSession:async()=>identity(),admit:async()=>true});
 const r=await app(request());assert.equal(r.status,503);assert.deepEqual(await r.json(),{error:'UNAVAILABLE'});
 assert.equal(r.headers.get('cache-control'),'private, no-store');
 const html=await app(new Request('https://studio.veyrost.com/discussions'));
 assert.equal(html.headers.get('referrer-policy'),'no-referrer');
 assert.match(html.headers.get('content-security-policy'),/frame-ancestors 'none'/);
 assert.doesNotMatch(await html.text(),new RegExp(id));
});
