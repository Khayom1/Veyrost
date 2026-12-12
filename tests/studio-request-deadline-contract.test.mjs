import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {marketplaceWebhook} from '../studio/marketplace-webhook.mjs';
import {createStudioMcp} from '../studio/mcp-connector.mjs';
import {createOwnerReviewHttp} from '../studio/mcp-runtime-candidate.mjs';
const origin='https://studio.veyrost.com',secret='fixture-only-'.repeat(3);
const payload=JSON.stringify({action:'purchased',marketplace_purchase:{account:{id:1},plan:{id:2}}});
const rpc=JSON.stringify({jsonrpc:'2.0',id:1,method:'ping'});
const fixtures=()=>{
 let writes=0,reviews=0;
 const env={STUDIO_MARKETPLACE_WEBHOOK_SECRET:secret,STUDIO_MARKETPLACE_DB:{prepare(){return {bind(){return {async run(){writes++}}}}}}};
 const broker={verifyAccessToken:async()=>null,readProject:async()=>null};
 const review={review:async()=>{reviews++;return {ok:true}},decide:async()=>{reviews++;return {ok:true}}};
 const sig='sha256='+createHmac('sha256',secret).update(payload).digest('hex');
 return {counts:()=>[writes,reviews],cases:[
  {name:'webhook',path:'/github/marketplace/webhook',body:payload,headers:{'X-GitHub-Delivery':'abcdef01-2345-6789-abcd-ef0123456789','X-GitHub-Event':'marketplace_purchase','X-Hub-Signature-256':sig},run:req=>marketplaceWebhook(req,env,{bodyDeadlineMs:40}),timeout:408,oversize:413,max:262144},
  {name:'mcp',path:'/mcp',body:rpc,headers:{'content-type':'application/json'},run:createStudioMcp({enabled:true,issuer:'https://auth.example.test',broker,bodyDeadlineMs:40}),timeout:400,oversize:400,max:131072},
  {name:'review',path:'/api/mcp-review',body:'{}',headers:{origin,authorization:'Bearer fixture','content-type':'application/json'},run:createOwnerReviewHttp(review,{bodyDeadlineMs:40}),timeout:400,oversize:400,max:4096}
 ]};
};
const request=(c,body,headers={},signal)=>new Request(origin+c.path,{method:'POST',headers:{...c.headers,...headers},body,duplex:'half',signal});
async function bounded(p){
 let timer;try{return await Promise.race([p,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('request did not terminate')),1500)})])}finally{clearTimeout(timer)}
}
test('stalled request bodies terminate and never dispatch mutations',async()=>{
 const f=fixtures();
 for(const c of f.cases){
  let cancelled=0;const body=new ReadableStream({cancel(){cancelled++;return new Promise(()=>{})}});
  const r=await bounded(c.run(request(c,body)));assert.equal(r.status,c.timeout,c.name);assert.equal(cancelled,1,c.name);assert.equal(body.locked,false);
 }
 assert.deepEqual(f.counts(),[0,0]);
});
test('immediately available empty chunks cannot starve deadlines',async()=>{
 const f=fixtures();
 for(const c of f.cases){
  let cancelled=0;const body=new ReadableStream({pull(ctrl){ctrl.enqueue(new Uint8Array(0))},cancel(){cancelled++}});
  assert.equal((await bounded(c.run(request(c,body)))).status,c.timeout,c.name);assert.equal(cancelled,1,c.name);
 }
 assert.deepEqual(f.counts(),[0,0]);
});
test('oversized body cleanup never waits on a cancellation promise',async()=>{
 const f=fixtures();
 for(const c of f.cases){
  let cancelled=0;const body=new ReadableStream({start(ctrl){ctrl.enqueue(new Uint8Array(c.max+1))},cancel(){cancelled++;return new Promise(()=>{})}});
  assert.equal((await bounded(c.run(request(c,body)))).status,c.oversize,c.name);assert.equal(cancelled,1,c.name);assert.equal(body.locked,false);
 }
 assert.deepEqual(f.counts(),[0,0]);
});
test('abort interrupts pending reads before dispatch',async()=>{
 const f=fixtures();
 for(const c of f.cases){
  const abort=new AbortController();let cancelled=0;const body=new ReadableStream({cancel(){cancelled++}});
  const p=c.run(request(c,body,{},abort.signal));abort.abort();
  assert.equal((await bounded(p)).status,400,c.name);assert.equal(cancelled,1,c.name);
 }
 assert.deepEqual(f.counts(),[0,0]);
});
test('mismatched lengths and unsupported encodings fail before mutation',async()=>{
 const f=fixtures();
 for(const c of f.cases){
  assert.equal((await c.run(request(c,c.body,{'content-length':String(c.body.length+1)}))).status,400,c.name);
  assert.equal((await c.run(request(c,c.body,{'content-encoding':'gzip'}))).status,415,c.name);
 }
 assert.deepEqual(f.counts(),[0,0]);
});
test('valid signed and JSON requests remain functional',async()=>{
 const f=fixtures();
 for(const c of f.cases)assert.equal((await c.run(request(c,c.body,{'content-length':String(c.body.length)}))).status,200,c.name);
 assert.deepEqual(f.counts(),[1,1]);
});
