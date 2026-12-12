import test from 'node:test';
import assert from 'node:assert/strict';
import {readCloudJsonBody} from '../studio/cloud-repository-admission.mjs';
const encoder=new TextEncoder();
const bad={ok:false,status:400,code:'INVALID_ARGUMENTS'};
const large={ok:false,status:413,code:'BODY_TOO_LARGE'};
const req=(body,headers={},signal)=>new Request('https://studio.veyrost.com/api/cloud-repository',{method:'POST',body,headers,signal,duplex:'half'});
const stream=(chunks,cancel)=>new ReadableStream({start(c){for(const chunk of chunks)c.enqueue(chunk);if(!cancel)c.close()},cancel});
async function bounded(p){
 let timer;
 try{return await Promise.race([p,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('body reader did not settle')),1000)})])}
 finally{clearTimeout(timer)}
}
test('valid JSON accepts split UTF-8 sequences and verifies declared byte length',async()=>{
 const payload=encoder.encode(JSON.stringify({name:'Салом'}));
 assert.deepEqual(await readCloudJsonBody(req(stream([...payload].map(b=>Uint8Array.of(b))),{'content-length':String(payload.length)})),{ok:true,value:{name:'Салом'}});
 assert.deepEqual(await readCloudJsonBody(req('{}')),{ok:true,value:{}});
});
test('declared invalid lengths and missing or mismatched bodies fail closed',async()=>{
 for(const header of ['-1','1.5','1,2','0x2'])assert.deepEqual(await readCloudJsonBody(req('{}',{'content-length':header})),bad);
 for(const header of ['0','1','3'])assert.deepEqual(await readCloudJsonBody(req('{}',{'content-length':header})),bad);
 assert.deepEqual(await readCloudJsonBody(req(null)),bad);
 assert.deepEqual(await readCloudJsonBody(req('{}',{'content-length':'99999999999999999999'})),large);
});
test('exact byte boundary accepted; excessive declared size rejected',async()=>{
 const json=JSON.stringify('x'.repeat(524286));
 assert.equal(encoder.encode(json).length,524288);
 const ok=await readCloudJsonBody(req(json,{'content-length':'524288'}));assert.equal(ok.ok,true);assert.equal(ok.value.length,524286);
 assert.deepEqual(await readCloudJsonBody(req('{}',{'content-length':'524289'})),large);
});
test('oversized stream is rejected without waiting for pending cancellation',async()=>{
 let calls=0;const body=stream([new Uint8Array(524289)],()=>{calls++;return new Promise(()=>{})});
 assert.deepEqual(await bounded(readCloudJsonBody(req(body))),large);
 assert.equal(calls,1);assert.equal(body.locked,false);
});
test('invalid UTF-8 and broken reads do not leak stream errors or wait for cancellation',async()=>{
 let calls=0;const body=stream([Uint8Array.of(0xff)],()=>{calls++;return Promise.reject(Error('private stream detail'))});
 assert.deepEqual(await bounded(readCloudJsonBody(req(body))),bad);assert.equal(calls,1);assert.equal(body.locked,false);
 const broken=new ReadableStream({pull(c){c.error(Error('private stream detail'))}});
 assert.deepEqual(await readCloudJsonBody(req(broken)),bad);assert.equal(broken.locked,false);
 assert.deepEqual(await readCloudJsonBody(req('{')),bad);
});
test('stalled body terminates at its bounded deadline with reader released',async()=>{
 let calls=0;const body=new ReadableStream({pull(){return new Promise(()=>{})},cancel(){calls++;return new Promise(()=>{})}});
 assert.deepEqual(await bounded(readCloudJsonBody(req(body),{deadlineMs:20})),{ok:false,status:408,code:'REQUEST_TIMEOUT'});
 assert.equal(calls,1);assert.equal(body.locked,false);
});
test('aborted request terminates without waiting for stalled body',async()=>{
 const controller=new AbortController();let calls=0;
 const body=new ReadableStream({pull(){return new Promise(()=>{})},cancel(){calls++;return new Promise(()=>{})}});
 const pending=readCloudJsonBody(req(body,{},controller.signal));controller.abort();
 assert.deepEqual(await bounded(pending),bad);assert.equal(calls,1);assert.equal(body.locked,false);
 assert.deepEqual(await readCloudJsonBody(req('{}',{},controller.signal)),bad);
});
test('already locked stream returns stable validation failure',async()=>{
 const body=stream([encoder.encode('{}')]);const request=req(body);const reader=request.body.getReader();
 try{assert.deepEqual(await readCloudJsonBody(request),bad)}finally{reader.releaseLock()}
});

test('continuously ready empty chunks cannot starve the deadline',async()=>{
 let reads=0,cancels=0;
 const body=new ReadableStream({pull(c){if(++reads>100000){c.close();return}c.enqueue(new Uint8Array(0))},cancel(){cancels++}});
 assert.deepEqual(await bounded(readCloudJsonBody(req(body),{deadlineMs:5})),{ok:false,status:408,code:'REQUEST_TIMEOUT'});
 assert.equal(cancels,1);assert.equal(body.locked,false);
});
test('scheduled abort interrupts a continuously ready stream',async()=>{
 const controller=new AbortController();let reads=0,cancels=0;
 const body=new ReadableStream({pull(c){if(++reads>100000){c.close();return}c.enqueue(new Uint8Array(0))},cancel(){cancels++}});
 const timer=setTimeout(()=>controller.abort(),0);
 try{assert.deepEqual(await bounded(readCloudJsonBody(req(body,{},controller.signal))),bad);assert.equal(cancels,1);assert.equal(body.locked,false)}
 finally{clearTimeout(timer)}
});

test('a ready valid body cannot be admitted after the monotonic deadline even if the timer has not run',async()=>{
 const body=new ReadableStream({pull(c){
  // Synthetic bounded CPU stall in the local test only; no network or real user data.
  const until=performance.now()+25;
  while(performance.now()<until){}
  c.enqueue(encoder.encode('{}'));c.close();
 }});
 assert.deepEqual(await bounded(readCloudJsonBody(req(body),{deadlineMs:5})),{ok:false,status:408,code:'REQUEST_TIMEOUT'});
 assert.equal(body.locked,false);
});

test('early rejected streams are cancelled without reading or awaiting provider cleanup',async()=>{
 const controller=new AbortController();controller.abort();
 for(const [headers,signal,expected] of [[{'content-length':'bad'},undefined,bad],[{'content-length':'524289'},undefined,large],[{},controller.signal,bad]]){
  let calls=0,reads=0;
  const body=new ReadableStream({pull(){reads++;return new Promise(()=>{})},cancel(){calls++;return new Promise(()=>{})}},{highWaterMark:0});
  assert.deepEqual(await bounded(readCloudJsonBody(req(body,headers,signal))),expected);
  assert.equal(calls,1);assert.equal(reads,0);assert.equal(body.locked,false);
 }
});
