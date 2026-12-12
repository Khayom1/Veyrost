import test from 'node:test';
import assert from 'node:assert/strict';
import {cloudIdentity,createCloudRepositoryStore} from '../studio/cloud-repository-store.mjs';
import {createCloudRepositoryHttp} from '../studio/cloud-repository-http.mjs';
const now=1800000000000,ownerId='11111111-1111-4111-8111-111111111111',sessionId='22222222-2222-4222-8222-222222222222',repositoryId='33333333-3333-4333-8333-333333333333',head='44444444-4444-4444-8444-444444444444';
const identity={ownerId,sessionId,aal:'aal2',anonymous:false,revoked:false,expiresAt:now+600000,mfaAt:now-299999};
const workspace={name:'Fixture',files:[{path:'a.txt',source:'hello'}],active:'a.txt'};
const login='studio_repo_runtime_fixture',role={active_role:'studio_repo_runtime',login,rolsuper:false,rolbypassrls:false,rolcreaterole:false,rolcreatedb:false,rolreplication:false,rolinherit:false,owner_member:false};
const write={action:'create',name:'Fixture',workspace},read={action:'snapshot',repositoryId,commitId:head};
function fixture({times=[now,now,now],row={commit_id:head,content_sha256:'a'.repeat(64),workspace},error}={}){
 let i=0;const calls=[],released=[];
 const c={query:async(sql,args=[])=>{
  calls.push(sql);
  if(sql.includes('pg_catalog.pg_roles'))return {rows:[role]};
  if(sql.includes('create_repository(')){if(error)throw Object.assign(Error('private'),{code:error});return {rows:[{repository_id:repositoryId,head,revision:'1'}]}}
  if(sql.includes('select commit_id,content_sha256,workspace'))return {rows:[{hash_valid:true,...row}]};
  return {rows:[]};
 },release:e=>released.push(e)};
 const store=createCloudRepositoryStore({pool:{connect:async()=>c},login,clock:()=>times[Math.min(i++,times.length-1)],verifyLiveSession:async()=>true});
 return {store,calls,released};
}
test('identity fails closed on invalid clocks and non-integer token times',()=>{
 for(const at of [NaN,Infinity,-1,undefined,now+0.5])assert.equal(cloudIdentity(identity,at),null);
 assert.equal(cloudIdentity({...identity,expiresAt:now+0.5},now),null);
 assert.equal(cloudIdentity({...identity,mfaAt:now-0.5},now),null);
 assert.ok(cloudIdentity(identity,now));
});
test('MFA freshness expires while waiting for live session before mutation',async()=>{
 const f=fixture({times:[now,now+2,now+2]});
 assert.deepEqual(await f.store.execute(identity,write),{ok:false,code:'FRESH_MFA_REQUIRED'});
 assert.equal(f.calls.some(x=>x.includes('create_repository(')),false);
 assert.equal(f.calls.at(-1),'rollback');
});
test('MFA freshness crossing during work rolls back rather than committing',async()=>{
 const f=fixture({times:[now,now,now+2]});
 assert.deepEqual(await f.store.execute(identity,write),{ok:false,code:'FRESH_MFA_REQUIRED'});
 assert.ok(f.calls.some(x=>x.includes('create_repository(')));assert.equal(f.calls.at(-1),'rollback');assert.equal(f.calls.includes('commit'),false);
});
test('expired, invalid or backward clocks never return private snapshot or commit transaction',async()=>{
 for(const times of [[now,now+600000,now+600000],[now,now,now+600000],[now,NaN,NaN],[now,now,NaN],[now,now-1,now-1],[now,now,now-1]]){
  const f=fixture({times});assert.deepEqual(await f.store.execute(identity,read),{ok:false,code:'ACCESS_DENIED'});
  assert.equal(f.calls.at(-1),'rollback');assert.equal(f.calls.includes('commit'),false);
 }
});
test('exact commit pin and digest shape required before snapshot disclosure',async()=>{
 const bad=fixture({row:{commit_id:sessionId,content_sha256:'a'.repeat(64),workspace}});
 assert.deepEqual(await bad.store.execute(identity,read),{ok:false,code:'NOT_FOUND'});
 for(const hash of [null,'not-a-digest','A'.repeat(64)]){
  const f=fixture({row:{commit_id:head,content_sha256:hash,workspace}});
  assert.deepEqual(await f.store.execute(identity,read),{ok:false,code:'SOURCE_UNAVAILABLE'});assert.equal(f.calls.at(-1),'rollback');
 }
});
test('unexpected SQL error keys map to stable service errors without prototype inheritance',async()=>{
 for(const error of ['toString','constructor','__proto__','unknown']){
  const f=fixture({error});assert.deepEqual(await f.store.execute(identity,write),{ok:false,code:'SERVICE_UNAVAILABLE'});assert.equal(f.calls.at(-1),'rollback');
 }
});
test('valid read and write still commit and set idle transaction deadline',async()=>{
 for(const action of [read,write]){
  const f=fixture();assert.equal((await f.store.execute(identity,action)).ok,true);
  assert.equal(f.calls.at(-1),'commit');assert.ok(f.calls.some(x=>x.includes('idle_in_transaction_session_timeout')));
 }
 const old=fixture({times:[now,now+2,now+2]});assert.equal((await old.store.execute(identity,read)).ok,true);
});
test('HTTP rechecks expiry and MFA after admission and before dispatch',async()=>{
 for(const [action,at,status,code] of [[read,now+600000,401,'ACCESS_DENIED'],[write,now+2,403,'FRESH_MFA_REQUIRED'],[read,NaN,401,'ACCESS_DENIED']]){
  let i=0,stored=0;
  const handler=createCloudRepositoryHttp({enabled:true,clock:()=>i++?at:now,requestIdentity:async()=> 'fixture',rateLimit:{consume:async()=>true},verifyOwnerSession:async()=>identity,store:{execute:async()=>{stored++;return {ok:true}}}});
  const req=new Request('https://studio.veyrost.com/api/cloud-repository',{method:'POST',headers:{origin:'https://studio.veyrost.com',authorization:'Bearer fixture','content-type':'application/json'},body:JSON.stringify(action)});
  const res=await handler(req);assert.equal(res.status,status);assert.deepEqual(await res.json(),{ok:false,code});assert.equal(stored,0);
 }
});
