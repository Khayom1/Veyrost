import test from 'node:test';
import assert from 'node:assert/strict';
import {verifiedStudioClaims,createStudioSupabaseOwnerVerifier,createStudioCloudRepositoryRuntime} from '../studio/cloud-repository-auth.mjs';
const now=1800000000000,issuer='https://fixture.example.invalid/auth/v1',ownerId='11111111-1111-4111-8111-111111111111',sessionId='22222222-2222-4222-8222-222222222222';
const claims={iss:issuer,sub:ownerId,session_id:sessionId,role:'authenticated',aud:'authenticated',aal:'aal2',is_anonymous:false,iat:now/1000-10,exp:now/1000+3500,amr:[{method:'password',timestamp:now/1000-50},{method:'totp',timestamp:now/1000-20}]};
const account={id:ownerId,is_anonymous:false,email_confirmed_at:new Date(now-86400000).toISOString()};
const identity=verifiedStudioClaims(claims,issuer,now);
test('verified claims bind exact issuer, subject, session, AAL2 and TOTP time',()=>{
 assert.deepEqual(identity,{ownerId,sessionId,aal:'aal2',anonymous:false,revoked:false,expiresAt:now+3500000,mfaAt:now-20000});
 assert.equal(Object.isFrozen(identity),true);
 assert.deepEqual(verifiedStudioClaims({...claims,aud:['authenticated']},issuer,now),identity)
});
test('foreign issuer, broad audiences, anonymous, malformed claims and future MFA fail closed',()=>{
 for(const patch of [{iss:'https://foreign.invalid/auth/v1'},{role:'service_role'},{aud:['authenticated','other']},{aal:'aal1'},{is_anonymous:true},{sub:'bad'},{session_id:'bad'},{exp:now/1000},{exp:claims.iat+3601},{iat:now/1000+1},{nbf:now/1000+1},{amr:undefined},{amr:[{method:'password',timestamp:claims.iat}]},{amr:[{method:'totp',timestamp:claims.iat+1}]}])assert.equal(verifiedStudioClaims({...claims,...patch},issuer,now),null,JSON.stringify(patch));
 assert.equal(verifiedStudioClaims(claims,'http://fixture.example.invalid/auth/v1',now),null);
 assert.equal(verifiedStudioClaims({...claims,user_metadata:{aal:'aal1',role:'service_role',owner_id:'foreign'}},issuer,now).ownerId,ownerId)
});
function fixture({claimResult={data:{claims}},userResult={data:{user:account}},throws=false}={}){
 const calls=[];
 const client={auth:{getClaims:async token=>{calls.push(['claims',token]);if(throws)throw Error('private detail');return claimResult},getUser:async token=>{calls.push(['user',token]);return userResult}}};
 return {client,calls,verify:createStudioSupabaseOwnerVerifier({client,issuer,clock:()=>now})}
}
test('official SDK must verify the same token before independent account lookup',async()=>{
 const f=fixture();assert.deepEqual(await f.verify('fixture-token'),identity);assert.deepEqual(f.calls,[['claims','fixture-token'],['user','fixture-token']]);
 for(const input of ['', 'a b','x'.repeat(4097)])assert.equal(await f.verify(input),null);
 assert.equal(f.calls.length,2)
});
test('direct Studio owner verifier rejects all delegated OAuth tokens before account lookup',async()=>{
 for(const client_id of ['33333333-3333-4333-8333-333333333333',null,'',false,undefined]){
  const delegated={...claims,client_id};
  assert.equal(verifiedStudioClaims(delegated,issuer,now),null);
  const f=fixture({claimResult:{data:{claims:delegated}}});
  assert.equal(await f.verify('delegated-fixture-token'),null);
  assert.deepEqual(f.calls,[['claims','delegated-fixture-token']]);
 }
 assert.deepEqual(await fixture().verify('direct-fixture-token'),identity);
});
test('account mismatch, unconfirmed, banned, deleted and provider failures never authorize',async()=>{
 const badClaims=fixture({claimResult:{error:{message:'fixture'}}});assert.equal(await badClaims.verify('fixture-token'),null);assert.equal(badClaims.calls.length,1);
 for(const user of [{...account,id:sessionId},{...account,is_anonymous:true},{...account,email_confirmed_at:null},{...account,banned_until:new Date(now+1).toISOString()},{...account,deleted_at:'fixture'}]){
  const f=fixture({userResult:{data:{user}}});assert.equal(await f.verify('fixture-token'),null)
 }
 assert.equal(await fixture({throws:true}).verify('fixture-token'),null);
 assert.equal(await fixture({userResult:{error:{message:'fixture'}}}).verify('fixture-token'),null)
});
test('runtime is disabled by default and cannot enable with missing live session verifier or quota service',async()=>{
 const req=new Request('https://studio.veyrost.com/api/cloud-repository',{method:'POST'});
 assert.equal((await createStudioCloudRepositoryRuntime()(req)).status,503);
 const {client}=fixture();const base={enabled:true,client,issuer,pool:{connect:async()=>{}},login:'studio_repo_runtime_fixture',clock:()=>now};
 assert.throws(()=>createStudioCloudRepositoryRuntime(base),/store configuration required/);
 assert.throws(()=>createStudioCloudRepositoryRuntime({...base,verifyLiveSession:async()=>true}),/admission configuration required/)
});
