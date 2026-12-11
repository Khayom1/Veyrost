import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../hosting/portal-worker.mjs';
const request=(path,method='GET')=>new Request('https://veyrost.com'+path,{method});
const provider=fetch=>({ASSETS:{fetch}});
const html='<p>fixture</p>';
test('HEAD releases unused provider bodies without waiting for cancellation',async()=>{
 for(const path of ['/account','/orders','/dashboard','/moderator','/assets/platform-core.mjs']){
  let cancelled=0,timer;
  const body=new ReadableStream({cancel(){cancelled++;return new Promise(()=>{})}});
  try{
   const r=await Promise.race([worker.fetch(request(path,'HEAD'),provider(()=>new Response(body,{headers:{'content-type':'text/html'}}))),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('HEAD stalled')),1000)})]);
   assert.equal(r.status,200);assert.equal(await r.text(),'');assert.equal(cancelled,1);assert.equal(body.locked,false);
  }finally{clearTimeout(timer)}
 }
});
test('complete HTML routes reject disguised partial 200 representations',async()=>{
 for(const path of ['/account','/orders','/dashboard','/moderator','/unknown-route'])for(const method of ['GET','HEAD']){
  const r=await worker.fetch(request(path,method),provider(()=>new Response(method==='HEAD'?null:html,{headers:{'content-type':'text/html','content-range':'bytes 0-13/100'}})));
  assert.equal(r.status,path==='/unknown-route'?404:503);
  assert.match(r.headers.get('content-type'),/^text\/plain/);assert.equal(r.headers.get('cache-control'),'no-store');
  assert.doesNotMatch(await r.text(),/fixture/);
 }
});
test('protected and fallback HTML reject inconsistent identity body lengths',async()=>{
 for(const path of ['/account','/unknown-route']){
  for(const size of ['0','1','100','13, 13','9007199254740992']){
   const r=await worker.fetch(request(path),provider(()=>new Response(html,{headers:{'content-type':'text/html','content-length':size}})));
   assert.equal(r.status,path==='/unknown-route'?404:503);assert.doesNotMatch(await r.text(),/fixture/);
  }
  const valid=await worker.fetch(request(path),provider(()=>new Response(html,{headers:{'content-type':'text/html','content-length':String(new TextEncoder().encode(html).length)}})));
  assert.equal(valid.status,path==='/unknown-route'?404:200);assert.equal(await valid.text(),html);
 }
});
test('transformed protected HTML does not advertise stale representation validators',async()=>{
 const r=await worker.fetch(request('/account'),provider(()=>new Response(html,{headers:{'content-type':'text/html','accept-ranges':'bytes','content-digest':'sha-256=:fixture:','repr-digest':'sha-256=:fixture:','digest':'sha-256=fixture','content-md5':'fixture'}})));
 assert.equal(r.status,200);assert.equal(await r.text(),html);
 for(const name of ['accept-ranges','content-digest','repr-digest','digest','content-md5'])assert.equal(r.headers.get(name),null,name);
});
