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

test('static storage receives no OAuth query, session headers or browser navigation context',async()=>{
 const sensitive={cookie:'fixture=session',authorization:'Bearer fixture',referer:'https://veyrost.com/account?code=fixture',origin:'https://studio.veyrost.com','x-custom-token':'fixture','accept-encoding':'gzip',range:'bytes=0-5','if-none-match':'"fixture"'};
 for(const path of ['/account.html?code=fixture&next=%2Forders','/orders?private=fixture','/assets/platform-core.mjs?v=fixture','/unknown?private=fixture']){
  for(const method of ['GET','HEAD']){
   const response=await worker.fetch(new Request('https://veyrost.com'+path,{method,headers:sensitive}),provider(req=>{
    assert.equal(new URL(req.url).search,'');
    assert.equal(req.method,method);
    for(const name of ['cookie','authorization','referer','origin','x-custom-token'])assert.equal(req.headers.get(name),null,name);
    assert.equal(req.headers.get('accept-encoding'),'gzip');
    assert.equal(req.headers.get('range'),path.startsWith('/assets/')?'bytes=0-5':null);
    assert.equal(req.headers.get('if-none-match'),path.startsWith('/assets/')?'"fixture"':null);
    return new Response(method==='HEAD'?null:html,{headers:{'content-type':'text/html'}});
   }));
   assert.equal(response.status,path.startsWith('/unknown')?404:200);
  }
 }
 const redirect=await worker.fetch(request('/orders.html?next=%2Faccount'),provider(()=>{throw Error('must not fetch')}));
 assert.equal(redirect.headers.get('location'),'https://veyrost.com/orders?next=%2Faccount');
});
test('static responses cannot create portal sessions or grant credentialed CORS',async()=>{
 for(const path of ['/','/account','/assets/platform-core.mjs']){
  for(const method of ['GET','HEAD']){
   const r=await worker.fetch(request(path,method),provider(()=>new Response(method==='HEAD'?null:html,{headers:{
    'content-type':'text/html','set-cookie':'fixture=value; Path=/','set-cookie2':'fixture=value',
    'www-authenticate':'Basic realm="fixture"','proxy-authenticate':'Basic realm="fixture"',
    'access-control-allow-origin':'https://studio.veyrost.com','access-control-allow-credentials':'true',
    'access-control-allow-headers':'authorization','access-control-allow-methods':'GET',
    'access-control-expose-headers':'fixture','access-control-max-age':'600'
   }})));
   assert.equal(r.status,200);
   for(const name of ['set-cookie','set-cookie2','www-authenticate','proxy-authenticate','access-control-allow-origin','access-control-allow-credentials','access-control-allow-headers','access-control-allow-methods','access-control-expose-headers','access-control-max-age'])assert.equal(r.headers.get(name),null,name);
  }
 }
});
test('protected HEAD does not advertise untransformed representation metadata',async()=>{
 const validators={'content-length':'13','content-encoding':'gzip',etag:'"fixture"','last-modified':'Thu, 01 Jan 1970 00:00:00 GMT','accept-ranges':'bytes','content-digest':'fixture','repr-digest':'fixture',digest:'fixture','content-md5':'fixture'};
 const r=await worker.fetch(request('/account','HEAD'),provider(()=>new Response(null,{headers:{'content-type':'text/html',...validators}})));
 assert.equal(r.status,200);assert.equal(await r.text(),'');
 for(const name of Object.keys(validators))assert.equal(r.headers.get(name),null,name);
 assert.match(r.headers.get('cache-control'),/no-store/);
});
