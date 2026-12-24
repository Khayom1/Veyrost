import test from 'node:test';
import assert from 'node:assert/strict';
import guest from '../studio/ide-worker.mjs';
import {createStudioGuestEntry} from '../studio/team-guest-entry.mjs';
const origin='https://studio.veyrost.com';
const req=(path,method='GET',host=origin)=>new Request(host+path,{method});
const paths=['/','/studio.css?v=workspace-navigation-9','/studio.js','/boot.js','/about','/robots.txt','/healthz','/studio-policy',
 '/workspace-start','/api/projects','/workspace-entry.js','/workspace-entry.css','/unknown'];
const responseValue=async r=>[r.status,[...r.headers],await r.text()];
const privateCalls=[];
const team={fetch(req){privateCalls.push(new URL(req.url).pathname);return new Response('account-gated fixture',{status:401});}};
const ownsTeamPath=p=>['/workspace-start','/workspace-start.css','/api/projects'].includes(p);
test('off is identity delegation: exact bytes, statuses, headers and no secret binding required',async()=>{
 const off=createStudioGuestEntry({guest,team:{get fetch(){throw Error('flag off cannot touch private binding');}},ownsTeamPath:()=>{throw Error('unreachable');}});
 assert.equal(off,guest);
 for(const path of paths)for(const method of ['GET','HEAD'])assert.deepEqual(await responseValue(await off.fetch(req(path,method))),await responseValue(await guest.fetch(req(path,method))));
 assert.equal((await off.fetch(req('/workspace-start'))).status,404);
});
test('opt-in requires a canonical fixed private binding and exposes only a fixed same-origin entry',async()=>{
 assert.throws(()=>createStudioGuestEntry({guest,enabled:true}),/private Studio route/);
 assert.throws(()=>createStudioGuestEntry({guest,enabled:true,team,ownsTeamPath:()=>true}),/private Studio route/);
 const enabled=createStudioGuestEntry({guest,enabled:true,team,ownsTeamPath});
 const original=await guest.fetch(req('/')),response=await enabled.fetch(req('/')),html=await response.text();
 assert.equal(response.status,200);
 assert.equal(response.headers.get('content-security-policy'),original.headers.get('content-security-policy'));
 assert.equal(response.headers.get('cache-control'),'private, no-store');
 for(const fragment of ['href="/workspace-start#lang=tg"','href="/workspace-entry.css"','src="/workspace-entry.js"','id="new-project-options"','id="workspace-main"','id="studio-entry-skip"'])assert.ok(html.includes(fragment),fragment);
 assert.ok(html.indexOf('id="studio-private-entry"')<html.indexOf('id="new-project-options"'));
 assert.equal(privateCalls.length,0,'never touches cookie or account on the guest shell');
 for(const path of paths.slice(1).filter(p=>!ownsTeamPath(p)&&!['/workspace-entry.js','/workspace-entry.css'].includes(p)))
  assert.deepEqual(await responseValue(await enabled.fetch(req(path))),await responseValue(await guest.fetch(req(path))));
 for(const r of [req('/?invalid'),req('/','HEAD'),req('/','GET','https://veyrost.com'),req('/workspace-entry.js?payload=x')])
  assert.deepEqual(await responseValue(await enabled.fetch(r)),await responseValue(await guest.fetch(r)));
 for(const path of ['/workspace-entry.js','/workspace-entry.css']){
  const res=await enabled.fetch(req(path));assert.equal(res.status,200);assert.equal(res.headers.get('cache-control'),'private, no-store');
  assert.equal(await (await enabled.fetch(req(path,'HEAD'))).text(),'');
  assert.equal((await enabled.fetch(req(path,'POST'))).status,(await guest.fetch(req(path,'POST'))).status);
 }
 assert.equal((await enabled.fetch(req('/workspace-start'))).status,401);
 assert.equal((await enabled.fetch(req('/api/projects','POST'))).status,401);
 assert.deepEqual(privateCalls,['/workspace-start','/api/projects']);
});
test('unknown, encoded or cookie-setting shells remain the original Response',async()=>{
 for(const [html,headers] of [
  ['<!doctype html><head></head><body>No recognized stable entry marker</body>',{'content-type':'text/html'}],
  ['<!doctype html><head></head><body><details id="new-project-options"></body>',{'content-type':'text/html','set-cookie':'mock=synthetic'}],
  ['<!doctype html><head></head><body><details id="new-project-options"></body>',{'content-type':'text/html','content-encoding':'br'}],
  ['Not HTML',{'content-type':'text/plain'}]
 ]){
  const response=new Response(html,{headers}),base={fetch:async()=>response};
  const enabled=createStudioGuestEntry({guest:base,enabled:true,team,ownsTeamPath});
  assert.equal(await enabled.fetch(req('/')),response);
 }
});
