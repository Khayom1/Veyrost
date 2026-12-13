import test from 'node:test';
import assert from 'node:assert/strict';
import {createOAuthPostgresStore} from '../studio/mcp-oauth-postgres-store.mjs';
import {createHash} from 'node:crypto';
const ownerId='11111111-1111-4111-8111-111111111111',sessionId='22222222-2222-4222-8222-222222222222',projectId='33333333-3333-4333-8333-333333333333',grantId='44444444-4444-4444-8444-444444444444',other='55555555-5555-4555-8555-555555555555',now=1800000000000;
const issuerLogin='studio_mcp_issuer_fixture',requestId='A'.repeat(43),codeHash='B'.repeat(43);
const reviewer={ownerId,sessionId,expiresAt:now+600000,authenticatedAt:now};
function fixture({unsafe=false,quota=0,revoked=false,rolePatch={}}={}){
 const calls=[],released=[];const out=rows=>({rows,rowCount:rows.length});
 const client={release:e=>released.push(e),query:async(sql,args=[])=>{
  calls.push({sql,args});
  if(sql.includes('pg_catalog.pg_roles'))return out([{role:'studio_mcp_issuer',login:issuerLogin,rolsuper:unsafe,rolbypassrls:false,rolcreaterole:false,rolcreatedb:false,rolreplication:false,rolinherit:false,other_member:false,limiter_member:false,...rolePatch}]);
  if(sql.includes('count(*)'))return out([{count:quota}]);
  if(sql.includes('live_session'))return out([{session_id:sessionId,owner_id:ownerId,aal:'aal2',anonymous:false,not_after:null}]);
  if(sql.includes('select owner_id,project_id from public.studio_projects'))return out([{owner_id:ownerId,project_id:projectId}]);
  if(sql.includes('select params,created_at'))return out([{params:{state:'synthetic'},created_at:new Date(now),expires_at:new Date(now+600000)}]);
  if(sql.includes('select owner_id from studio_mcp_private.authorization_codes'))return out([{owner_id:ownerId}]);
  if(sql.includes('select code_hash,grant_id'))return out([{code_hash:codeHash,grant_id:grantId,owner_id:ownerId,client_id:'fixture',redirect_uri:'https://client.example.test/callback',resource:'https://studio.veyrost.com/mcp',challenge:'C'.repeat(43),expires_at:new Date(now+120000)}]);
  if(sql.includes('select grant_id,owner_id'))return out([{grant_id:grantId,owner_id:ownerId,project_id:projectId,session_id:sessionId,client_id:'fixture',scopes:['studio:project:read'],expires_at:new Date(now+600000),revoked}]);
  if(sql.startsWith('delete ')||sql.startsWith('update '))return {rows:[],rowCount:1};
  return out([]);
 }};
 return {store:createOAuthPostgresStore({pool:{connect:async()=>client},issuerLogin}),calls,released};
}
test('request admission uses hashes, fixed parameters and bounded queue',async()=>{
 const x=fixture();await x.store.transaction(tx=>tx.insertAuthorizationRequest({id:requestId,params:{state:'synthetic'},createdAt:now,expiresAt:now+600000}));
 const insert=x.calls.find(x=>x.sql.startsWith('insert into'));assert.equal(insert.args[0],createHash('sha256').update(requestId).digest('base64url'));assert.ok(!JSON.stringify(x.calls).includes(requestId));assert.equal(x.calls.at(-1).sql,'commit');
 const full=fixture({quota:500});await assert.rejects(()=>full.store.transaction(tx=>tx.insertAuthorizationRequest({id:requestId,params:{},createdAt:now,expiresAt:now+600000})));assert.equal(full.calls.at(-1).sql,'rollback');
});
test('owner binding, grant write and authorization request consumption are transactional',async()=>{
 const x=fixture();await x.store.transaction(async tx=>{
  assert.equal((await tx.lockOwnerSession(reviewer,now)).ownerId,ownerId);
  assert.equal((await tx.lockAuthorizationRequest(requestId)).id,requestId);
  assert.equal(await tx.bindAuthorizationRequest(requestId,reviewer),true);
  assert.equal((await tx.lockOwnerProject(ownerId,projectId)).projectId,projectId);
  await tx.insertGrant({ownerId,sessionId,projectId,grantId,clientId:'fixture',scopes:['studio:project:read'],expiresAt:now+600000,revoked:false});
  await tx.insertCode({ownerId,grantId,codeHash,challenge:'C'.repeat(43),clientId:'fixture',redirectUri:'https://client.example.test/callback',resource:'https://studio.veyrost.com/mcp',expiresAt:now+120000});
  assert.equal(await tx.consumeAuthorizationRequest(requestId),true);
 });
 assert.ok(x.calls.some(x=>x.sql.startsWith('insert into studio_mcp_private.consents')));assert.ok(x.calls.some(x=>x.sql.startsWith('insert into studio_mcp_private.authorization_codes')));assert.equal(x.calls.at(-1).sql,'commit');
 assert.ok(!x.calls.some(x=>/select .*workspace/.test(x.sql)));
 const y=fixture();await assert.rejects(()=>y.store.transaction(async tx=>{await tx.lockOwnerSession(reviewer,now);await tx.lockOwnerProject(other,projectId)}));assert.equal(y.calls.at(-1).sql,'rollback');
});
test('exchange locks owner before code, rechecks grant and rejects unsafe roles',async()=>{
 const x=fixture();await x.store.transaction(async tx=>{const e=await tx.lockCode(codeHash);assert.equal(e.ownerId,ownerId);assert.equal((await tx.lockExchangeGrant(e,now)).grantId,grantId);assert.equal(await tx.consumeCode(codeHash),true)});
 const a=x.calls.findIndex(x=>x.sql.includes('824031')),b=x.calls.findIndex(x=>x.sql.includes('824034'));assert.ok(a>=0&&b>a);
 const y=fixture({revoked:true});await y.store.transaction(async tx=>{const e=await tx.lockCode(codeHash);assert.equal(await tx.lockExchangeGrant(e,now),null)});
 const z=fixture({unsafe:true});await assert.rejects(()=>z.store.transaction(()=>true));assert.equal(z.calls.at(-1).sql,'rollback');assert.equal(z.released.length,1);
});


test('Issuer rejects inherited, replicated or mixed-role login before invoking transaction callback',async()=>{
 for(const flag of ['rolinherit','rolreplication','other_member','limiter_member']){
  for(const value of [true,undefined]){
   const f=fixture({rolePatch:{[flag]:value}});let called=false;
   await assert.rejects(()=>f.store.transaction(async()=>{called=true}),/Unsafe issuer role/);
   assert.equal(called,false);assert.equal(f.calls.at(-1).sql,'rollback');assert.equal(f.released.length,1);
  }
 }
 const valid=fixture();assert.equal(await valid.store.transaction(async()=>true),true);assert.equal(valid.calls.at(-1).sql,'commit');
});
