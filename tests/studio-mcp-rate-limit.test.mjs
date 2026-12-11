import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {createPostgresRateLimiter,protectMcpHttp} from '../studio/mcp-rate-limit.mjs';
const base='https://studio.veyrost.com',login='studio_mcp_limiter_fixture';
async function fixture({unsafe=false,denyGlobal=false,denyIdentity=false,rolePatch={},window='100'}={}){
 const calls=[],releases=[];let bumps=0;
 const key=await webcrypto.subtle.generateKey({name:'HMAC',hash:'SHA-256',length:256},false,['sign']);
 const c={query:async(sql,args=[])=>{calls.push({sql,args});if(sql.includes('pg_catalog.pg_roles'))return {rows:[{role:'studio_mcp_limiter',login,rolsuper:unsafe,rolbypassrls:false,rolcreaterole:false,rolcreatedb:false,rolreplication:false,rolinherit:false,runtime_member:false,issuer_member:false,...rolePatch}]};if(sql.includes('floor(extract'))return {rows:[{window}]};if(sql.startsWith('insert')){bumps++;return {rows:(bumps===1&&denyGlobal||bumps===2&&denyIdentity)?[]:[{hits:1}]}}return {rows:[]}},release:e=>releases.push(e)};
 return {limiter:createPostgresRateLimiter({pool:{connect:async()=>c},limiterLogin:login,hmacKey:key}),calls,releases};
}
test('atomic global and identity quotas, database clock and hashed identities',async()=>{
 const x=await fixture(),r=await x.limiter.consume({bucket:'/mcp',identity:'fixture-ingress'});assert.equal(r,true);
 const bumps=x.calls.filter(x=>x.sql.startsWith('insert'));assert.equal(bumps.length,2);assert.equal(bumps[0].args[3],600);assert.equal(bumps[1].args[3],60);assert.equal(bumps[0].args[2],100);assert.match(bumps[0].args[1],/^[0-9a-f]{64}$/);assert.notEqual(bumps[0].args[1],bumps[1].args[1]);assert.ok(!JSON.stringify(x.calls).includes('fixture-ingress'));assert.equal(x.calls.at(-1).sql,'commit');
 for(const opts of [{denyGlobal:true},{denyIdentity:true}]){const y=await fixture(opts);assert.equal(await y.limiter.consume({bucket:'/mcp',identity:'fixture'}),false);assert.equal(y.calls.at(-1).sql,'commit')}
 const y=await fixture({unsafe:true});await assert.rejects(()=>y.limiter.consume({bucket:'/mcp',identity:'fixture'}));assert.equal(y.calls.at(-1).sql,'rollback');
 assert.equal(await x.limiter.consume({bucket:'/unknown',identity:'fixture'}),false);
});
test('HTTP guard blocks before handler and fails closed',async()=>{
 let handled=0;const handler=async()=>{handled++;return new Response('ok')};
 const req=new Request(base+'/mcp',{method:'POST'});
 for(const [opts,status] of [[{requestIdentity:async()=>null,rateLimit:{consume:async()=>true}},503],[{requestIdentity:async()=> 'fixture',rateLimit:{consume:async()=>false}},429],[{requestIdentity:async()=> 'fixture',rateLimit:{consume:async()=>{throw Error('unavailable')}}},503]])assert.equal((await protectMcpHttp(handler,opts)(req)).status,status);
 assert.equal(handled,0);const guard=protectMcpHttp(handler,{requestIdentity:async()=> 'fixture',rateLimit:{consume:async()=>true}});
 assert.equal((await guard(req)).status,200);assert.equal(handled,1);assert.equal((await guard(new Request('https://foreign.test/mcp'))).status,403);
});


test('route-scoped admission rejects unrelated paths and control-character identities before quota use',async()=>{
 let admitted=0,handled=0;const handler=async()=>{handled++;return new Response('ok')};
 const opts={requestIdentity:async()=> 'fixture',rateLimit:{consume:async()=>{admitted++;return true}},routes:['/mcp']};
 const guard=protectMcpHttp(handler,opts);
 assert.equal((await guard(new Request(base+'/api/mcp-review'))).status,403);
 assert.equal((await guard(new Request(base+'/.well-known/oauth-authorization-server/mcp-oauth'))).status,403);
 assert.equal((await protectMcpHttp(handler,{...opts,requestIdentity:async()=> 'bad\nidentity'})(new Request(base+'/mcp'))).status,503);
 assert.equal(admitted,0);assert.equal(handled,0);
 assert.equal((await guard(new Request(base+'/mcp'))).status,200);assert.equal(admitted,1);assert.equal(handled,1);
 assert.throws(()=>protectMcpHttp(handler,{...opts,routes:[]}),/route scope/);
});


test('limiter denies inherited, replication and cross-role credentials before counter mutation',async()=>{
 for(const flag of ['rolreplication','rolinherit','runtime_member','issuer_member']){
  for(const value of [true,undefined]){
   const f=await fixture({rolePatch:{[flag]:value}});
   await assert.rejects(()=>f.limiter.consume({bucket:'/mcp',identity:'fixture'}),/Unsafe limiter role/);
   assert.equal(f.calls.some(x=>x.sql.startsWith('insert')),false);assert.equal(f.calls.at(-1).sql,'rollback');
  }
 }
});
test('limiter fails closed on missing or malformed database time; accepts explicit zero and numeric strings',async()=>{
 for(const window of [null,'',false,' ','01','1e2','-1',-1,NaN,Infinity,1.5,'9007199254740992']){
  const f=await fixture({window});await assert.rejects(()=>f.limiter.consume({bucket:'/mcp',identity:'fixture'}),/Invalid database clock/);
  assert.equal(f.calls.some(x=>x.sql.startsWith('insert')),false);assert.equal(f.calls.at(-1).sql,'rollback');
 }
 for(const window of [0,'0','100',100]){
  const f=await fixture({window});assert.equal(await f.limiter.consume({bucket:'/mcp',identity:'fixture'}),true);
  assert.ok(f.calls.some(x=>x.sql.includes('idle_in_transaction_session_timeout')));
 }
});
