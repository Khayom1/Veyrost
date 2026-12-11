import test from 'node:test';
import assert from 'node:assert/strict';
import {cloudIdentity,createCloudRepositoryStore} from '../studio/cloud-repository-store.mjs';
const now=1800000000000,ownerId='11111111-1111-4111-8111-111111111111',sessionId='22222222-2222-4222-8222-222222222222',repositoryId='33333333-3333-4333-8333-333333333333',head='44444444-4444-4444-8444-444444444444',other='55555555-5555-4555-8555-555555555555';
const identity={ownerId,sessionId,aal:'aal2',anonymous:false,revoked:false,expiresAt:now+600000,mfaAt:now-299999};
const login='studio_repo_runtime_fixture',role={active_role:'studio_repo_runtime',login,rolsuper:false,rolbypassrls:false,rolcreaterole:false,rolcreatedb:false,rolreplication:false,rolinherit:false,owner_member:false};
const workspace={name:'Fixture',files:[{path:'a.txt',source:'fixture'}],active:'a.txt'};
const create={action:'create',name:'Fixture',workspace},snapshot={action:'snapshot',repositoryId,commitId:head},get={action:'get',repositoryId};
function fixture({liveTime=now,operationTime=liveTime,live=true,throwOn=null,errorCode='unexpected',rollbackError=false,rowPin=head,rootPin=repositoryId,hash='a'.repeat(64)}={}){
 let t=now;const calls=[],released=[];
 const client={query:async(sql,args=[])=>{
  calls.push({sql,args});
  if(sql===throwOn)throw Object.assign(Error('private detail'),{code:errorCode});
  if(sql==='rollback'&&rollbackError)throw Error('rollback failed');
  if(sql.includes('pg_catalog.pg_roles'))return {rows:[role]};
  if(sql.includes('create_repository(')){t=operationTime;if(throwOn==='write')throw Object.assign(Error('private detail'),{code:errorCode});return {rows:[{repository_id:repositoryId,head,revision:'1'}]}}
  if(sql.includes('select commit_id,content_sha256,workspace')){t=operationTime;return {rows:[{commit_id:rowPin,content_sha256:hash,workspace,hash_valid:true}]}}
  if(sql.includes('select repository_id,name,revision,created_at')&&sql.includes('repository_id=$2'))return {rows:[{repository_id:rootPin,name:'Fixture',revision:'1'}]};
  return {rows:[]};
 },release:e=>released.push(e)};
 const store=createCloudRepositoryStore({pool:{connect:async()=>client},login,clock:()=>t,verifyLiveSession:async()=>{t=liveTime;return live}});
 return {store,calls,released};
}
const hasWrite=f=>f.calls.some(x=>x.sql.includes('create_repository('));
const committed=f=>f.calls.some(x=>x.sql==='commit');
test('invalid clocks and fractional timestamps fail closed',()=>{
 for(const n of [NaN,Infinity,-1,now+0.5])assert.equal(cloudIdentity(identity,n),null);
 assert.equal(cloudIdentity({...identity,mfaAt:now-0.5},now),null);
 assert.equal(cloudIdentity({...identity,expiresAt:now+0.5},now),null);
});
test('MFA expiry during live verification denies mutation before SQL write',async()=>{
 const f=fixture({liveTime:now+2});assert.deepEqual(await f.store.execute(identity,create),{ok:false,code:'FRESH_MFA_REQUIRED'});
 assert.equal(hasWrite(f),false);assert.equal(committed(f),false);assert.equal(f.calls.at(-1).sql,'rollback');
});
test('MFA expiry after mutation but before commit rolls back',async()=>{
 const f=fixture({operationTime:now+2});assert.deepEqual(await f.store.execute(identity,create),{ok:false,code:'FRESH_MFA_REQUIRED'});
 assert.equal(hasWrite(f),true);assert.equal(committed(f),false);assert.equal(f.calls.at(-1).sql,'rollback');
});
test('session expiry during a private snapshot read prevents returning contents',async()=>{
 const f=fixture({operationTime:now+600000});assert.deepEqual(await f.store.execute(identity,snapshot),{ok:false,code:'ACCESS_DENIED'});
 assert.equal(committed(f),false);assert.equal(f.calls.at(-1).sql,'rollback');
});
test('read does not require fresh MFA, but invalid or reversed clock denies',async()=>{
 const f=fixture({operationTime:now+5});assert.equal((await f.store.execute(identity,snapshot)).ok,true);
 for(const operationTime of [NaN,identity.mfaAt-1]){const g=fixture({operationTime});assert.deepEqual(await g.store.execute(identity,snapshot),{ok:false,code:'ACCESS_DENIED'});assert.equal(committed(g),false)}
});
test('five-minute MFA boundary is inclusive and valid writes still commit',async()=>{
 const f=fixture({operationTime:now+1});assert.equal((await f.store.execute(identity,create)).ok,true);assert.equal(committed(f),true);assert.equal(f.released.length,1);assert.equal(f.released[0],undefined);
});
test('uncertain begin or commit failures discard the pooled connection',async()=>{
 for(const throwOn of ['begin isolation level repeatable read','commit']){
  const f=fixture({throwOn});assert.deepEqual(await f.store.execute(identity,create),{ok:false,code:'SERVICE_UNAVAILABLE'});
  assert.equal(f.released.length,1);assert.ok(f.released[0] instanceof Error);
 }
});
test('rollback failure discards the connection and never returns success',async()=>{
 const f=fixture({operationTime:now+2,rollbackError:true});assert.deepEqual(await f.store.execute(identity,create),{ok:false,code:'SERVICE_UNAVAILABLE'});
 assert.equal(committed(f),false);assert.ok(f.released[0] instanceof Error);
});
test('error mapper rejects inherited and non-string provider codes',async()=>{
 for(const errorCode of ['__proto__','constructor','toString',{},['42501']]){
  const f=fixture({throwOn:'write',errorCode});assert.deepEqual(await f.store.execute(identity,create),{ok:false,code:'SERVICE_UNAVAILABLE'});
 }
 const f=fixture({throwOn:'write',errorCode:'40001'});assert.deepEqual(await f.store.execute(identity,create),{ok:false,code:'REVISION_CONFLICT'});
});
test('private snapshot response must match requested immutable pin and hash shape',async()=>{
 const f=fixture({rowPin:other});assert.deepEqual(await f.store.execute(identity,snapshot),{ok:false,code:'NOT_FOUND'});
 const g=fixture({hash:'invalid'});assert.deepEqual(await g.store.execute(identity,snapshot),{ok:false,code:'SOURCE_UNAVAILABLE'});
 const valid=fixture();assert.equal((await valid.store.execute(identity,snapshot)).ok,true);
});
test('repository metadata root mismatch stops before child reads',async()=>{
 const f=fixture({rootPin:other});assert.deepEqual(await f.store.execute(identity,get),{ok:false,code:'NOT_FOUND'});
 assert.equal(f.calls.some(x=>x.sql.includes('from studio_repo_private.refs')),false);
});
