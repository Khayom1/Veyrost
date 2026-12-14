import test from 'node:test';
import assert from 'node:assert/strict';
import {validInboxAction,createInboxStore} from '../studio/inbox-store.mjs';
import {createInboxApp,createStudioInboxBackend} from '../studio/inbox-app.mjs';
const id='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222';
const identity=()=>({ownerId:id,sessionId:other,aal:'aal2',mfaAt:Date.now(),expiresAt:Date.now()+240000,anonymous:false,revoked:false});
const list={action:'list',orgId:id,kind:'all',query:'',unreadOnly:false,cursor:null};
const mark={action:'mark',orgId:id,kind:'discussion',sourceId:other,position:1,expectedSubject:id};
const request=(body=list,headers={})=>new Request('https://studio.veyrost.com/api/inbox',{method:'POST',
 headers:{Origin:'https://studio.veyrost.com','Content-Type':'application/json',...headers},body:JSON.stringify(body)});
test('private activity protocol rejects coerced IDs, forged authority, invalid watermarks and unbounded cursor/search',()=>{
 for(const value of [list,mark,{action:'organizations'},{...list,query:'.*%literal'},{...list,cursor:{at:'2026-12-14T12:00:00.123456Z',kind:'project',sourceId:id,position:4096}}])
  assert.equal(validInboxAction(value),true);
 for(const value of [null,[],{...list,actor:id},{...list,orgId:[id]},{...list,query:'x'.repeat(81)},{...list,query:'x\u0000y'},
  {...list,unreadOnly:'false'},{...list,cursor:{at:'now',kind:'project',sourceId:id,position:1}},
  {...list,cursor:{at:'2026-12-14T12:00:00.123456Z',kind:'discussion',sourceId:id,position:129}},
  {...mark,expectedSubject:[id]},{...mark,position:0},{...mark,position:129},{...mark,position:'1'},{...mark,role:'owner'},
  {action:'organizations',orgId:id},{action:'erase',orgId:id}])assert.equal(validInboxAction(value),false);
});
test('inbox cannot activate without bounded private pool, Account gateway and explicit enablement',async()=>{
 for(const options of [{},{max:3,connectionTimeoutMillis:5000,query_timeout:6500},{max:2,connectionTimeoutMillis:0,query_timeout:6500},
  {max:2,connectionTimeoutMillis:5000,query_timeout:0}])
  assert.throws(()=>createInboxStore({pool:{connect:async()=>{},options},verifyLiveSession:async()=>true}));
 assert.throws(()=>createStudioInboxBackend({enabled:true}));
 for(const enabled of [false,1,'true',{},[]])for(const path of ['/inbox','/inbox.js','/inbox.css','/api/inbox'])
  assert.equal((await createStudioInboxBackend({enabled}).fetch(new Request('https://studio.veyrost.com'+path))).status,503);
});
test('CSRF, bearer headers, failed admission, revoked sessions and malformed bodies never reach persistence',async()=>{
 let calls=0,admitted=true,session=identity();
 const app=createInboxApp({enabled:true,store:{run:async()=>{calls++;return {subjectId:id}}},admit:async()=>admitted,verifyBrowserSession:async()=>session});
 assert.equal((await app(request())).status,200);
 for(const headers of [{Origin:'https://evil.invalid'},{Authorization:'Bearer untrusted'},{'Sec-Fetch-Site':'cross-site'},
  {'Content-Encoding':'gzip'},{'Content-Type':'text/plain'}])assert.ok((await app(request(list,headers))).status>=400);
 assert.equal((await app(request({...list,query:'x'.repeat(3000)}))).status,413);
 assert.equal((await app(request({...list,ownerId:id}))).status,400);
 admitted=false;assert.equal((await app(request())).status,429);admitted=true;
 session={...identity(),revoked:true};assert.equal((await app(request())).status,401);
 session={...identity(),expiresAt:Date.now()-1};assert.equal((await app(request())).status,401);
 session={...identity(),mfaAt:Date.now()-300001};assert.equal((await app(request())).status,401);
 assert.equal(calls,1);
});
test('private response bounds, exact router ownership and sanitized errors preserve source boundaries',async()=>{
 let result={subjectId:id};
 const app=createInboxApp({enabled:true,store:{run:async()=>{if(result instanceof Error)throw result;return result}},admit:async()=>true,verifyBrowserSession:async()=>identity()});
 result={subjectId:id,unexpected:'x'.repeat(65536)};assert.equal((await app(request())).status,503);
 result=Error('secret database URL and private message');const response=await app(request());assert.equal(response.status,503);assert.deepEqual(await response.json(),{error:'UNAVAILABLE'});
 assert.equal(response.headers.get('cache-control'),'private, no-store');
 for(const path of ['/projects','/discussions','/inbox?org='+id,'/api/inbox/'])assert.equal((await app(new Request('https://studio.veyrost.com'+path))).status,404);
 const page=await app(new Request('https://studio.veyrost.com/inbox'));
 assert.equal(page.headers.get('referrer-policy'),'no-referrer');assert.match(page.headers.get('content-security-policy'),/frame-ancestors 'none'/);
 assert.doesNotMatch(await page.text(),new RegExp(id));
});

test('thrown getters, proxies and prototype-looking codes are sanitized without evaluating attacker-controlled accessors',async()=>{
 let accessed=0;
 const errors=[{code:'constructor'},{code:'__proto__'},Object.create({code:'ACCESS_DENIED'}),
  Object.defineProperty({},'code',{get(){accessed++;throw Error('private detail')}}),
  new Proxy({},{getOwnPropertyDescriptor(){throw Error('private detail')}})];
 for(const error of errors){
  const app=createInboxApp({enabled:true,store:{run:async()=>{throw error}},admit:async()=>true,verifyBrowserSession:async()=>identity()});
  const response=await app(request());assert.equal(response.status,503);assert.deepEqual(await response.json(),{error:'UNAVAILABLE'});
 }
 assert.equal(accessed,0);
});
test('retained host-work slots cap timed-out callbacks; stop is one-way and reports genuine pending work',async()=>{
 const held=[];let downstream=0;
 const backend=createStudioInboxBackend({enabled:true,pool:{options:{max:2,connectionTimeoutMillis:5000,query_timeout:6500},
  connect:async()=>{downstream++;throw Error('Unexpected database call')}},
  gateway:{verifyBrowserSession:async()=>{downstream++;return identity()},verifyLiveSession:async()=>true},
  admit:()=>new Promise(resolve=>{held.push(resolve)})});
 const batch=()=>[backend.fetch(request()),backend.fetch(request())];
 const first=batch();await new Promise(resolve=>setImmediate(resolve));
 assert.equal(backend.activeRequests,2);assert.equal(backend.pendingHostWork,2);
 assert.equal((await backend.fetch(request())).status,429);
 assert.deepEqual((await Promise.all(first)).map(x=>x.status),[503,503]);
 assert.equal(backend.activeRequests,0);assert.equal(backend.pendingHostWork,2);
 assert.deepEqual((await Promise.all(batch())).map(x=>x.status),[503,503]);
 assert.equal(backend.activeRequests,0);assert.equal(backend.pendingHostWork,4);assert.equal(held.length,4);
 assert.equal((await backend.fetch(request())).status,429);assert.equal(held.length,4);
 backend.stop();assert.equal((await backend.fetch(request())).status,503);assert.equal(backend.pendingHostWork,4);
 for(const resolve of held)resolve(true);
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(backend.pendingHostWork,0);assert.equal(backend.activeRequests,0);assert.equal(backend.activeStoreCommands,0);assert.equal(downstream,0);
 backend.stop();assert.equal((await backend.fetch(request())).status,503);
});
test('stop during a held browser-session proof keeps its slot until settlement and denies continuation',async()=>{
 let release,entered,downstream=0;
 const started=new Promise(resolve=>{entered=resolve});
 const backend=createStudioInboxBackend({enabled:true,pool:{options:{max:2,connectionTimeoutMillis:5000,query_timeout:6500},
  connect:async()=>{downstream++;throw Error('Unexpected database call')}},
  gateway:{verifyBrowserSession:()=>new Promise(resolve=>{release=resolve;entered()}),verifyLiveSession:async()=>true},admit:async()=>true});
 const pending=backend.fetch(request());await started;
 assert.equal(backend.activeRequests,1);assert.equal(backend.pendingHostWork,1);backend.stop();
 assert.equal((await backend.fetch(request())).status,503);assert.equal(backend.pendingHostWork,1);
 release(identity());assert.equal((await pending).status,503);
 assert.equal(backend.activeRequests,0);assert.equal(backend.pendingHostWork,0);assert.equal(downstream,0);
});
