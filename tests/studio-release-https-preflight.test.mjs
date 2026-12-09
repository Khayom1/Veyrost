import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import worker from '../studio/ide-worker.mjs';

const origin='https://studio.veyrost.com';
const override='veyrost-studio-preview="d4bfdc9d-d183-474b-8c5b-56e29c8f1b26"';
const hash=bytes=>createHash('sha256').update(Buffer.from(bytes)).digest('hex');
test('release-only HTTPS verification: candidate bytes, security headers and disabled integrations', {timeout:60000}, async()=>{
 const jsPath='/studio.js';
 const baseline=await fetch(origin+jsPath,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000)});
 assert.equal(baseline.status,200);
 const candidateJS=await worker.fetch(new Request(origin+jsPath),{});
 assert.notEqual(hash(await baseline.arrayBuffer()),hash(await candidateJS.arrayBuffer()),'baseline must differ from the candidate before rollout');
 for(const path of ['/',jsPath,'/studio.css','/about','/studio-policy','/api/capabilities','/github/api/status','/robots.txt','/sitemap.xml']){
  const expected=await worker.fetch(new Request(origin+path),{});
  const live=await fetch(origin+path,{headers:{'Cloudflare-Workers-Version-Overrides':override},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000)});
  assert.equal(live.status,expected.status,path+' HTTP status');
  assert.equal(hash(await live.arrayBuffer()),hash(await expected.arrayBuffer()),path+' exact candidate response');
  for(const name of ['content-type','cache-control','content-security-policy','x-content-type-options','x-robots-tag']){
   if(expected.headers.has(name))assert.equal(live.headers.get(name),expected.headers.get(name),path+' '+name);
  }
  console.log('PASS HTTPS '+path);
 }
});
