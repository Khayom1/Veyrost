import test from 'node:test';
import assert from 'node:assert/strict';
import {protectMcpHttp} from '../studio/mcp-rate-limit.mjs';
import {createOAuthHttp} from '../studio/mcp-oauth-http.mjs';
const base='https://studio.veyrost.com';
const deferred=()=>{let resolve;const promise=new Promise(r=>{resolve=r});return {promise,resolve}};
const request=(path,signal)=>new Request(base+path,{signal});
const setup=(opts={})=>{
 let dispatched=0,charges=0;
 const config={admissionDeadlineMs:30,requestIdentity:async()=> 'fixture',rateLimit:{consume:async()=>{charges++;return true}},...opts};
 const core={metadata:()=>({issuer:base+'/mcp-oauth'}),jwks:()=>({keys:[]}),begin:async()=>{dispatched++;return {ok:true,requestId:'fixture'}},exchange:async()=>({ok:true}),inspect:async()=>({ok:true}),decide:async()=>({ok:true}),ownerGrants:async()=>({ok:true})};
 return {counts:()=>[dispatched,charges],mcp:protectMcpHttp(async()=>{dispatched++;return new Response('ok')},config),oauth:createOAuthHttp({enabled:true,core,...config})};
};
const routes=[['mcp','/mcp'],['oauth','/mcp-oauth/authorize?state=fixture']];
async function within(p){let timer;try{return await Promise.race([p,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('admission did not terminate')),1500)})])}finally{clearTimeout(timer)}}
test('stalled trusted identity fails closed and late completion never reaches quota or handler',async()=>{
 for(const [kind,path] of routes){
  const identity=deferred(),f=setup({requestIdentity:()=>identity.promise});
  assert.equal((await within(f[kind](request(path)))).status,503);
  identity.resolve('fixture');await new Promise(r=>setTimeout(r,0));
  assert.deepEqual(f.counts(),[0,0]);
 }
});
test('stalled rate limiter fails closed and late approval cannot dispatch business operation',async()=>{
 for(const [kind,path] of routes){
  const limit=deferred();let entered=0;const f=setup({rateLimit:{consume:()=>{entered++;return limit.promise}}});
  assert.equal((await within(f[kind](request(path)))).status,503);assert.equal(entered,1);
  limit.resolve(true);await new Promise(r=>setTimeout(r,0));assert.equal(f.counts()[0],0);
 }
});
test('abort interrupts admission without allowing late identity to charge quota',async()=>{
 for(const [kind,path] of routes){
  const identity=deferred(),abort=new AbortController(),f=setup({requestIdentity:()=>identity.promise});
  const p=f[kind](request(path,abort.signal));abort.abort();
  assert.equal((await within(p)).status,400);identity.resolve('fixture');
  await new Promise(r=>setTimeout(r,0));assert.deepEqual(f.counts(),[0,0]);
 }
});
test('normal admission, explicit rate denial and malformed identities preserve contracts',async()=>{
 for(const [kind,path] of routes){
  const ok=setup({admissionDeadlineMs:1000});
  assert.equal((await ok[kind](request(path))).status,kind==='mcp'?200:303);
  assert.deepEqual(ok.counts(),[1,1]);
  const deny=setup({rateLimit:{consume:async()=>false}});
  const r=await deny[kind](request(path));assert.equal(r.status,429);assert.equal(r.headers.get('retry-after'),'60');assert.equal(deny.counts()[0],0);
  const invalid=setup({requestIdentity:async()=>String.fromCharCode(0xd800)});
  assert.equal((await invalid[kind](request(path))).status,503);assert.deepEqual(invalid.counts(),[0,0]);
 }
});
