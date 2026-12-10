import test from 'node:test';
import assert from 'node:assert/strict';
import {consentRequestId,safeCallback,createOwnerApi} from '../studio/mcp-owner-ui.mjs';
const base='https://studio.veyrost.com',issuer=base+'/mcp-oauth',id='A'.repeat(43),cb='https://client.example.test/callback?existing=1';
test('fragment parsing and callback verification prevent duplicate or foreign redirects',()=>{
 assert.equal(consentRequestId('#request='+id),id);
 for(const bad of ['', '#request=short','#request='+id+'&request='+id,'#request='+id+'&other=x'])assert.equal(consentRequestId(bad),null);
 const callback=new URL(cb);callback.searchParams.set('code',id);callback.searchParams.set('state','fixture');callback.searchParams.set('iss',issuer);
 assert.equal(safeCallback(callback.href,cb),callback.href);
 for(const url of [callback.href.replace('client.example.test','foreign.example.test'),callback.href+'&code='+id,callback.href+'&error=access_denied',callback.href.replace('existing=1','existing=2'),callback.href.replace(encodeURIComponent(issuer),encodeURIComponent('https://wrong.test')),callback.href+'#fragment','javascript:alert(1)'])assert.equal(safeCallback(url,cb),null);
});
test('owner API uses only fixed same-origin routes, fresh bearer and no credential persistence',async()=>{
 let requests=0,tokens=0;
 const api=createOwnerApi({getOwnerToken:async()=>{tokens++;return 'synthetic-owner'},fetchImpl:async(url,options)=>{requests++;assert.equal(url,base+'/api/mcp-oauth/inspect');assert.equal(options.credentials,'omit');assert.equal(options.redirect,'error');assert.equal(options.cache,'no-store');assert.equal(options.headers.Authorization,'Bearer synthetic-owner');assert.equal(JSON.parse(options.body).requestId,id);return Response.json({ok:true})}});
 await api('/api/mcp-oauth/inspect',{requestId:id});assert.equal(requests,1);assert.equal(tokens,1);
 await assert.rejects(()=>api('https://foreign.test',{}));assert.equal(tokens,1);
 const unauth=createOwnerApi({getOwnerToken:async()=>null,fetchImpl:async()=>{throw Error('must not fetch')}});await assert.rejects(()=>unauth('/api/mcp-oauth/inspect',{}));
});
