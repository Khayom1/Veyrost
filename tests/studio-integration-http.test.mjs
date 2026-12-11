import test from 'node:test';
import assert from 'node:assert/strict';
import {integrationCookie,readIntegrationCookie,fetchIntegrationJson,fetchIntegrationStatus,sameOriginIntegrationPost} from '../studio/integration-http.mjs';
const name='__Host-studio-gh-state',value='synthetic.fixture';
test('integration cookie attributes and lifetime are explicit and host-only',()=>{
 assert.equal(integrationCookie(name,value,600),name+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=600');
 assert.equal(integrationCookie(name,'',0),name+'=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0');
 for(const args of [[name,value,1801],[name,value,-1],[name,value,0],[name,'',600],['wrong',value,600],[name,'a'.repeat(3501)+'.b',600],[name,'a; b',600]])assert.throws(()=>integrationCookie(...args));
});
test('ambiguous and malformed cookies are not used as a session',()=>{
 const read=header=>readIntegrationCookie(new Request('https://studio.veyrost.com',{headers:{cookie:header}}),name);
 assert.equal(read('other=fixture; '+name+'='+value),value);
 for(const header of [name+'='+value+'; '+name+'='+value,name+'=invalid',name+'=a'.repeat(4000),name+'=', 'other=fixture'])assert.equal(read(header),'');
});

test('provider requests have bounded size, deadline and explicit origin',async()=>{
 const url='https://api.github.com/fixture';
 const result=await fetchIntegrationJson(url,{},{fetcher:async()=>Response.json({ok:true})});
 assert.deepEqual(result,{ok:true,status:200,data:{ok:true}});
 await assert.rejects(fetchIntegrationJson('https://example.invalid/',{},{fetcher:async()=>{throw Error('must not call');}}),/invalid provider origin/);
 await assert.rejects(fetchIntegrationJson(url,{},{fetcher:async()=>new Promise(()=>{}),deadlineMs:20}),/provider deadline/);
 let cancelled=false;
 await assert.rejects(fetchIntegrationJson(url,{},{fetcher:async()=>new Response(new ReadableStream({cancel(){cancelled=true;return new Promise(()=>{});}})),deadlineMs:20}),/provider deadline/);
 assert.equal(cancelled,true);
 await assert.rejects(fetchIntegrationJson(url,{},{fetcher:async()=>new Response('x'.repeat(33)),maxBytes:32}),/provider response limit/);
});
test('provider failures and status-only responses discard their body without waiting for cleanup',async()=>{
 let cancelled=0;
 const response=status=>new Response(new ReadableStream({cancel(){cancelled++;return new Promise(()=>{});}}),{status});
 const url='https://api.github.com/fixture';
 assert.deepEqual(await fetchIntegrationJson(url,{},{fetcher:async()=>response(503)}),{ok:false,status:503,data:null});
 assert.deepEqual(await fetchIntegrationStatus(url,{},{fetcher:async()=>response(200)}),{ok:true,status:200,data:null});
 assert.equal(cancelled,2);
});

test('cookie-authenticated POST requires exact origin and consistent Fetch Metadata',()=>{
 const origin='https://studio.veyrost.com';
 const req=(headers,method='POST')=>new Request(origin+'/github/api/disconnect',{method,headers});
 assert.equal(sameOriginIntegrationPost(req({origin})),true);
 assert.equal(sameOriginIntegrationPost(req({origin,'sec-fetch-site':'same-origin'})),true);
 for(const site of ['cross-site','same-site','none',''])assert.equal(sameOriginIntegrationPost(req({origin,'sec-fetch-site':site})),false);
 assert.equal(sameOriginIntegrationPost(req({origin:'https://veyrost.com'})),false);
 assert.equal(sameOriginIntegrationPost(req({})),false);
 assert.equal(sameOriginIntegrationPost(req({origin},'GET')),false);
 assert.throws(()=>integrationCookie([name],value,600));
 assert.equal(readIntegrationCookie(req({cookie:name+'='+value}),[name]),'');
});
test('provider cancellation prevents dispatch and terminates stalled fetches and bodies',async()=>{
 const url='https://api.github.com/fixture',pre=new AbortController();
 pre.abort();let calls=0;
 await assert.rejects(fetchIntegrationJson(url,{signal:pre.signal},{fetcher:async()=>{calls++;return Response.json({ok:true})}}),/provider cancelled/);
 assert.equal(calls,0);
 const pending=new AbortController();let forwarded;
 const stalled=fetchIntegrationJson(url,{},{signal:pending.signal,fetcher:async(_,init)=>{forwarded=init.signal;return new Promise(()=>{})}});
 pending.abort();
 await assert.rejects(stalled,/provider cancelled/);
 assert.equal(forwarded.aborted,true);
 const reading=new AbortController();let cancelCount=0;
 let started;const ready=new Promise(resolve=>{started=resolve});
 const response=new Response(new ReadableStream({pull(){started();return new Promise(()=>{})},cancel(){cancelCount++;return new Promise(()=>{})}}));
 const body=fetchIntegrationJson(url,{},{signal:reading.signal,fetcher:async()=>response});
 await ready;await new Promise(resolve=>setTimeout(resolve,0));reading.abort();
 await assert.rejects(body,/provider cancelled/);
 assert.equal(cancelCount,1);
});
