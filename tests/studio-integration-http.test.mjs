import test from 'node:test';
import assert from 'node:assert/strict';
import {integrationCookie,readIntegrationCookie,fetchIntegrationJson,fetchIntegrationStatus} from '../studio/integration-http.mjs';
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
