import test from 'node:test';
import assert from 'node:assert/strict';
import {createCloudRepositoryHttp} from '../studio/cloud-repository-http.mjs';
const now=1800000000000;
const identity={ownerId:'11111111-1111-4111-8111-111111111111',sessionId:'22222222-2222-4222-8222-222222222222',aal:'aal2',anonymous:false,revoked:false,expiresAt:now+600000,mfaAt:now-1000};
const origin='https://studio.veyrost.com';
const req=(signal,body='{"action":"list"}')=>new Request(origin+'/api/cloud-repository',{method:'POST',headers:{origin,'content-type':'application/json',authorization:'Bearer fixture'},body,signal,duplex:'half'});
const fixture=({stall,deadline=50,storeDelay=0}={})=>{
 const calls=[];let release;
 const step=async(name,value)=>{calls.push(name);if(stall===name)return new Promise(resolve=>{release=()=>resolve(value)});return value};
 const http=createCloudRepositoryHttp({enabled:true,admissionDeadlineMs:deadline,clock:()=>now,requestIdentity:()=>step('ingress','fixture'),rateLimit:{consume:({bucket})=>step(bucket,true)},verifyOwnerSession:()=>step('auth',identity),store:{execute:async()=>{calls.push('store');if(storeDelay)await new Promise(resolve=>setTimeout(resolve,storeDelay));return {ok:true,repositories:[]}}}});
 return {http,calls,release:()=>release?.()};
};
test('each stalled pre-dispatch provider step expires without reaching the database',async()=>{
 for(const stage of ['ingress','cloud-repository-ingress','auth','cloud-repository-owner']){
  const f=fixture({stall:stage});
  const r=await f.http(req());
  assert.equal(r.status,408,stage);assert.deepEqual(await r.json(),{ok:false,code:'REQUEST_TIMEOUT'});
  assert.equal(r.headers.get('cache-control'),'no-store');
  assert.equal(f.calls.includes('store'),false);
  f.release();await new Promise(resolve=>setTimeout(resolve,0));
  assert.equal(f.calls.includes('store'),false);
 }
});
test('pre-dispatch abort never continues into later admission or store execution',async()=>{
 const f=fixture({stall:'auth',deadline:1000}),controller=new AbortController();
 const pending=f.http(req(controller.signal));
 for(let i=0;i<100&&!f.calls.includes('auth');i++)await new Promise(resolve=>setTimeout(resolve,0));
 assert.ok(f.calls.includes('auth'));
 controller.abort();const r=await pending;assert.equal(r.status,400);
 f.release();await new Promise(resolve=>setTimeout(resolve,0));
 assert.equal(f.calls.includes('cloud-repository-owner'),false);assert.equal(f.calls.includes('store'),false);
});
test('already aborted admission never invokes a trusted adapter',async()=>{
 const f=fixture(),controller=new AbortController();controller.abort();
 const r=await f.http(req(controller.signal));assert.equal(r.status,400);assert.deepEqual(f.calls,[]);
});
test('body admission uses the remaining shared deadline and never dispatches a stalled body',async()=>{
 const f=fixture({deadline:50});let cancelled=0;
 const body=new ReadableStream({cancel(){cancelled++;return new Promise(()=>{})}});
 const r=await f.http(req(undefined,body));
 assert.equal(r.status,408);assert.equal(f.calls.includes('store'),false);assert.equal(cancelled,1);
});
test('a dispatched transaction is not raced against the admission timer',async()=>{
 const f=fixture({deadline:500,storeDelay:550});
 const r=await f.http(req());assert.equal(r.status,200);assert.equal(f.calls.at(-1),'store');
 assert.deepEqual(await r.json(),{ok:true,repositories:[]});
});
