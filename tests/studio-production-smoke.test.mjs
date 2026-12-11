import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../studio/ide-worker.mjs';
import {surfaces,verifyStudioProduction} from '../scripts/studio-production-smoke.mjs';
const origin='https://studio.veyrost.com';
const reference=url=>worker.fetch(new Request(url),{});
test('Studio evidence uses eight fixed sequential public credential-free requests',async()=>{
 const paths=[];
 const results=await verifyStudioProduction((url,options)=>{
  assert.equal(new URL(url).origin,origin);assert.equal(options.method,'GET');
  assert.equal(options.credentials,'omit');assert.equal(options.redirect,'manual');
  assert.equal(options.cache,'no-store');assert.ok(options.signal instanceof AbortSignal);
  assert.equal(options.headers,undefined);paths.push(new URL(url).pathname);return reference(url);
 });
 assert.deepEqual(paths,[...surfaces]);assert.equal(results.length,8);assert.ok(results.every(r=>r.ok));
});
test('Studio evidence fails closed on changed bytes, headers, routing and network',async()=>{
 const results=await verifyStudioProduction(async url=>{
  const path=new URL(url).pathname;
  if(path==='/about')return Response.redirect(origin+'/',302);
  if(path==='/boot.js')throw Error('private fixture');
  const r=await reference(url),headers=new Headers(r.headers);
  if(path==='/')headers.delete('x-robots-tag');
  if(path==='/robots.txt')headers.set('content-type','text/html');
  if(path==='/sitemap.xml')headers.set('set-cookie','fixture=1');
  if(path==='/studio-policy')headers.delete('x-content-type-options');
  return new Response(path==='/studio.js'?'stale bytes':await r.text(),{headers});
 });
 assert.deepEqual(results.filter(r=>r.ok).map(r=>r.path),['/studio.css']);
 assert.deepEqual(Object.fromEntries(results.filter(r=>!r.ok).map(r=>[r.path,r.reason])),{'/':'SECURITY_HEADER_MISMATCH','/studio.js':'CONTENT_MISMATCH','/boot.js':'UNVERIFIED','/about':'HTTP_MISMATCH','/studio-policy':'SECURITY_HEADER_MISMATCH','/robots.txt':'MEDIA_TYPE_MISMATCH','/sitemap.xml':'UNEXPECTED_COOKIE'});
 assert.doesNotMatch(JSON.stringify(results),/private fixture|stale bytes/);
});
test('Studio sample deadlines and response limits preserve the remaining checks',async()=>{
 let cancelled=false;
 const results=await verifyStudioProduction(async url=>{
  const path=new URL(url).pathname;
  if(path==='/')return new Promise(()=>{});
  if(path==='/studio.js'){
   const expected=await reference(url);
   return new Response(new ReadableStream({cancel(){cancelled=true;return new Promise(()=>{});}}),{headers:expected.headers});
  }
  if(path==='/studio.css'){
   const expected=await reference(url);
   return new Response(new Uint8Array(2*1024*1024+1),{headers:expected.headers});
  }
  return reference(url);
 },{timeoutMs:75});
 assert.equal(results.filter(r=>r.ok).length,5);
 assert.ok(results.slice(0,3).every(r=>r.reason==='UNVERIFIED'));
 assert.equal(cancelled,true);
});
