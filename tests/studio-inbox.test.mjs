import test from 'node:test';
import assert from 'node:assert/strict';
import {validInboxAction,createInboxStore,createInboxControl} from '../studio/inbox-store.mjs';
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

test('inbox response is bound to the verified identity even when two users share an organization',async()=>{
 let session=identity(),returnedSubject=id;
 const app=createInboxApp({enabled:true,admit:async()=>true,verifyBrowserSession:async()=>session,
  store:{run:async()=>({subjectId:returnedSubject,items:[{title:'synthetic private activity'}]})}});
 const first=await app(request());assert.equal(first.status,200);assert.equal((await first.json()).subjectId,id);
 session={...identity(),ownerId:other,sessionId:id};returnedSubject=other;
 const second=await app(request());assert.equal(second.status,200);assert.equal((await second.json()).subjectId,other);
 returnedSubject=id;
 const mismatch=await app(request());assert.equal(mismatch.status,503);
 assert.deepEqual(await mismatch.json(),{error:'INTEGRITY'});
});
for(const scenario of ['stop','abort','expired MFA','expired session','deadline']){
 test('inbox withholds a settled private response after '+scenario,async t=>{
  let now=Date.now();t.mock.method(Date,'now',()=>now);
  const control=createInboxControl(),abort=new AbortController();
  let finish,enter,stillAllowed;
  const started=new Promise(resolve=>{enter=resolve});
  const session=identity();
  if(scenario==='expired MFA')session.mfaAt=now-299999;
  if(scenario==='expired session')session.expiresAt=now+1;
  const app=createInboxApp({enabled:true,control,admit:async()=>true,verifyBrowserSession:async()=>session,
   store:{run:async(_session,_value,allowed)=>{stillAllowed=allowed;return new Promise(resolve=>{finish=resolve;enter()})}}});
  const pending=app(new Request(request(),{signal:abort.signal}));await started;
  assert.equal(control.activeRequests,1);assert.equal(stillAllowed(),true);
  if(scenario==='stop')control.stop();
  if(scenario==='abort')abort.abort();
  if(scenario==='expired MFA'||scenario==='expired session')now+=2;
  if(scenario==='deadline')now+=8000;
  finish({subjectId:id,items:[{title:'synthetic private activity'}]});
  const response=await pending;
  const unavailable=scenario==='stop'||scenario==='deadline';
  assert.equal(control.activeRequests,0);assert.equal(control.pendingHostWork,0);
  assert.equal(response.status,unavailable?503:403);
  assert.equal(response.headers.get('cache-control'),'private, no-store');
  assert.deepEqual(await response.json(),{error:unavailable?'UNAVAILABLE':'ACCESS_DENIED'});
 });
}

for(const scenario of ['already aborted','aborted during admission','aborted during session verification']){
 test('inbox stops downstream work when request is '+scenario,async()=>{
  const control=createInboxControl(),abort=new AbortController();
  let admissions=0,verifications=0,stores=0;
  const app=createInboxApp({enabled:true,control,
   admit:async()=>{admissions++;if(scenario==='aborted during admission')abort.abort();return true},
   verifyBrowserSession:async()=>{verifications++;if(scenario==='aborted during session verification')abort.abort();return identity()},
   store:{run:async()=>{stores++;return {subjectId:id}}}});
  const req=new Request(request(),{signal:abort.signal});
  if(scenario==='already aborted')abort.abort();
  const response=await app(req);
  assert.equal(admissions,scenario==='already aborted'?0:1);
  assert.equal(verifications,scenario==='aborted during session verification'?1:0);
  assert.equal(stores,0);
  assert.equal(response.status,403);
  assert.deepEqual(await response.json(),{error:'ACCESS_DENIED'});
  assert.equal(control.activeRequests,0);
  assert.equal(control.pendingHostWork,0);
 });
}
for(const scenario of ['expired MFA','expired session']){
 test('inbox rechecks '+scenario+' after streaming body, before store admission',async t=>{
  let now=Date.now();t.mock.method(Date,'now',()=>now);
  const session=identity(),control=createInboxControl();
  if(scenario==='expired MFA')session.mfaAt=now-299999;
  else session.expiresAt=now+1;
  let stores=0,bodyController;
  const body=new ReadableStream({start(c){bodyController=c}});
  const req=new Request('https://studio.veyrost.com/api/inbox',{method:'POST',
   headers:{Origin:'https://studio.veyrost.com','Content-Type':'application/json'},body,duplex:'half'});
  const app=createInboxApp({enabled:true,control,admit:async()=>true,verifyBrowserSession:async()=>session,
   store:{run:async()=>{stores++;return {subjectId:id}}}});
  const pending=app(req);await new Promise(resolve=>setImmediate(resolve));
  assert.equal(req.body.locked,true);
  now+=2;bodyController.enqueue(new TextEncoder().encode(JSON.stringify(list)));bodyController.close();
  const response=await pending;
  assert.equal(stores,0);
  assert.equal(response.status,403);
  assert.deepEqual(await response.json(),{error:'ACCESS_DENIED'});
  assert.equal(control.activeRequests,0);
  assert.equal(control.pendingHostWork,0);
 });
}

test('inbox pre-store checks preserve valid independent synthetic identities',async()=>{
 let session=identity(),calls=[];
 const control=createInboxControl();
 const app=createInboxApp({enabled:true,control,admit:async()=>true,verifyBrowserSession:async()=>session,
  store:{run:async actor=>{calls.push(actor.ownerId);return {subjectId:actor.ownerId}}}});
 const a=await app(request());assert.equal(a.status,200);assert.equal((await a.json()).subjectId,id);
 session={...identity(),ownerId:other,sessionId:id};
 const b=await app(request());assert.equal(b.status,200);assert.equal((await b.json()).subjectId,other);
 assert.deepEqual(calls,[id,other]);assert.equal(control.activeRequests,0);assert.equal(control.pendingHostWork,0);
});

test('inbox cancellation of one concurrent identity never enters the store or blocks the other identity',async()=>{
 const control=createInboxControl(),abort=new AbortController();
 let release,entered;const started=new Promise(resolve=>{entered=resolve});
 const verifications=[],stores=[];
 const app=createInboxApp({enabled:true,control,
  admit:async req=>{if(req.headers.get('cookie')==='session=a'){entered();await new Promise(resolve=>{release=resolve})}return true},
  verifyBrowserSession:async cookie=>{verifications.push(cookie);return cookie==='session=a'?identity():{...identity(),ownerId:other,sessionId:id}},
  store:{run:async actor=>{stores.push(actor.ownerId);return {subjectId:actor.ownerId}}}});
 const a=app(new Request(request(list,{Cookie:'session=a'}),{signal:abort.signal}));await started;
 try{
  abort.abort();
  const b=await app(request(list,{Cookie:'session=b'}));assert.equal(b.status,200);assert.deepEqual(await b.json(),{subjectId:other});
 }finally{release()}
 const cancelled=await a;assert.equal(cancelled.status,403);assert.deepEqual(await cancelled.json(),{error:'ACCESS_DENIED'});
 assert.deepEqual(verifications,['session=b']);assert.deepEqual(stores,[other]);
 assert.equal(control.activeRequests,0);assert.equal(control.pendingHostWork,0);
});
