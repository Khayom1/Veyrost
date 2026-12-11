import test from 'node:test';
import assert from 'node:assert/strict';
import {createOAuthHttp} from '../studio/mcp-oauth-http.mjs';
const base='https://studio.veyrost.com',issuer=base+'/mcp-oauth';
function fixture({allowed=true,broken=false,bodyDeadlineMs=10000,coreError,identity='trusted-fixture'}={}){
 const calls=[],core={metadata:()=>({issuer}),jwks:()=>({keys:[]}),begin:async p=>{calls.push(['begin',p]);return {ok:true,requestId:'fixture-request'}},exchange:async p=>{calls.push(['exchange',p]);return coreError?{ok:false,error:coreError,detail:'internal-fixture'}:{ok:true,access_token:'fixture-token',token_type:'Bearer'}},inspect:async(t,id)=>{calls.push(['inspect',t,id]);return {ok:true}},decide:async(t,p)=>{calls.push(['decide',t,p]);return {ok:true}},ownerGrants:async(t,p)=>{calls.push(['grants',t,p]);return {ok:true}}};
 const http=createOAuthHttp({enabled:true,core,bodyDeadlineMs,requestIdentity:async()=>identity,rateLimit:{consume:async()=>{if(broken)throw Error('unavailable');return allowed}}});return {http,calls};
}
test('OAuth discovery and authorization redirect never include credentials or raw request in server query',async()=>{
 const x=fixture(),meta=await x.http(new Request(base+'/.well-known/oauth-authorization-server/mcp-oauth'));assert.equal(meta.status,200);assert.equal((await meta.json()).issuer,issuer);
 const r=await x.http(new Request(issuer+'/authorize?state=fixture'));assert.equal(r.status,303);assert.equal(r.headers.get('location'),base+'/mcp-consent#request=fixture-request');assert.equal(r.headers.get('cache-control'),'no-store');
 assert.equal((await x.http(new Request(issuer+'/authorize?state=a&state=b'))).status,400);
 assert.equal((await x.http(new Request(issuer+'/authorize?state='+ 'a'.repeat(4097)))).status,400);
 assert.equal(x.calls.length,1);
});
test('token form is bounded, duplicate-free and no-store',async()=>{
 const x=fixture(),post=(body,headers={})=>new Request(issuer+'/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded',...headers},body});
 const res=await x.http(post('code=fixture'));assert.equal(res.status,200);assert.equal((await res.json()).access_token,'fixture-token');assert.equal(res.headers.get('cache-control'),'no-store');
 assert.equal((await x.http(post('code=a&code=b'))).status,400);assert.equal((await x.http(post('code='+ 'a'.repeat(4097)))).status,400);assert.equal((await x.http(post('code=a',{authorization:'Bearer fixture'}))).status,400);assert.equal(x.calls.length,1);
});
test('owner-only endpoints reject cross-origin, missing bearer and wrong media type',async()=>{
 const x=fixture(),post=(path,headers,body)=>new Request(base+path,{method:'POST',headers,body});
 const route='/api/mcp-oauth/inspect',good={origin:base,authorization:'Bearer owner','content-type':'application/json'};
 assert.equal((await x.http(post(route,{...good,origin:'https://foreign.test'},'{}'))).status,403);
 assert.equal((await x.http(post(route,{origin:base,'content-type':'application/json'},'{}'))).status,401);
 assert.equal((await x.http(post(route,{...good,'content-type':'text/plain'},'{}'))).status,415);
 assert.equal((await x.http(post(route,good,JSON.stringify({requestId:'fixture'})))).status,200);
 assert.equal((await x.http(post('/api/mcp-oauth/grants',good,JSON.stringify({action:'list',grantId:null})))).status,200);assert.equal(x.calls.length,2);
});
test('mandatory limiter fails closed and disabled runtime does not call core',async()=>{
 const x=fixture({allowed:false}),y=fixture({broken:true}),r=new Request(issuer+'/authorize?state=fixture');
 assert.equal((await x.http(r)).status,429);assert.equal((await y.http(r)).status,503);assert.equal(x.calls.length+y.calls.length,0);
 assert.equal((await createOAuthHttp()(r)).status,503);assert.throws(()=>createOAuthHttp({enabled:true}));
});

const enc=new TextEncoder();
function tokenRequest(body,headers={},signal){
 return new Request(issuer+'/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded',...headers},body,signal,duplex:'half'});
}
async function within(p){
 let timer;
 try{return await Promise.race([p,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('OAuth body did not settle')),1000)})])}finally{clearTimeout(timer)}
}
test('OAuth body rejects inconsistent lengths, unsupported encoding and malformed UTF-8 before dispatch',async()=>{
 const x=fixture();
 for(const headers of [{'content-length':'0'},{'content-length':'99'},{'content-length':'1.5'},{'content-length':'4097'},{'content-encoding':'gzip'}]){
  const r=await x.http(tokenRequest('code=fixture',headers));assert.equal(r.status,400);assert.deepEqual(await r.json(),{error:'invalid_request'});
 }
 const bad=await x.http(tokenRequest(Uint8Array.of(0xff)));assert.equal(bad.status,400);assert.equal(x.calls.length,0);
 const good=await x.http(tokenRequest('code=fixture',{'content-length':'12','content-encoding':'identity'}));assert.equal(good.status,200);assert.equal(x.calls.length,1);
});
test('OAuth oversized and stalled streams fail without waiting for cancellation',async()=>{
 for(const oversized of [true,false]){
  const x=fixture({bodyDeadlineMs:20});let canceled=0;
  const body=new ReadableStream({start(c){if(oversized)c.enqueue(new Uint8Array(4097))},cancel(){canceled++;return new Promise(()=>{})}});
  const r=await within(x.http(tokenRequest(body)));assert.equal(r.status,400);assert.equal(canceled,1);assert.equal(body.locked,false);assert.equal(x.calls.length,0);
 }
});
test('OAuth aborted streams and late valid bodies never reach the core',async()=>{
 const x=fixture({bodyDeadlineMs:5}),ctl=new AbortController();ctl.abort();
 assert.equal((await within(x.http(tokenRequest('code=fixture',{},ctl.signal)))).status,400);
 const y=fixture({bodyDeadlineMs:20});let c;
 const body=new ReadableStream({start(controller){c=controller}});
 const pending=y.http(tokenRequest(body));
 // Allow the async ingress admission and reader to start before the bounded stall.
 await new Promise(resolve=>setTimeout(resolve,5));const until=performance.now()+35;while(performance.now()<until){}
 c.enqueue(enc.encode('code=fixture'));c.close();
 assert.equal((await within(pending)).status,400);assert.equal(body.locked,false);assert.equal(x.calls.length+y.calls.length,0);
});
test('OAuth rejects malformed ingress identity and maps unknown core errors to a stable safe response',async()=>{
 const x=fixture({identity:'bad\u0000identity'});
 assert.equal((await x.http(tokenRequest('code=fixture'))).status,503);assert.equal(x.calls.length,0);
 for(const coreError of ['constructor','internal-fixture']){
  const y=fixture({coreError});const r=await y.http(tokenRequest('code=fixture'));assert.equal(r.status,503);assert.deepEqual(await r.json(),{error:'temporarily_unavailable'});
 }
});
