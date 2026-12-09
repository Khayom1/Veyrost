import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import worker from '../studio/ide-worker.mjs';
const origin='https://studio.veyrost.com';
const override='veyrost-studio-preview="73c5817b-3e60-443e-a596-5c3a13afad37"';
const hash=bytes=>createHash('sha256').update(Buffer.from(bytes)).digest('hex');
test('v22 release-only HTTPS verification', {timeout:60000}, async()=>{
 const baseline=await fetch(origin+'/studio.js',{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000)});
 assert.equal(baseline.status,200);
 const candidate=await worker.fetch(new Request(origin+'/studio.js'),{});
 assert.notEqual(hash(await baseline.arrayBuffer()),hash(await candidate.arrayBuffer()),'candidate must differ from normal traffic before rollout');
 for(const path of ['/','/studio.js','/studio.css','/about','/studio-policy','/api/capabilities','/github/api/status','/robots.txt','/sitemap.xml']){
  const expected=await worker.fetch(new Request(origin+path),{});
  const live=await fetch(origin+path,{headers:{'Cloudflare-Workers-Version-Overrides':override},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000)});
  assert.equal(live.status,expected.status,path+' status');
  assert.equal(hash(await live.arrayBuffer()),hash(await expected.arrayBuffer()),path+' exact candidate response');
  for(const name of ['content-type','cache-control','content-security-policy','x-content-type-options','x-robots-tag'])if(expected.headers.has(name))assert.equal(live.headers.get(name),expected.headers.get(name),path+' '+name);
  console.log('PASS HTTPS '+path);
 }
});
