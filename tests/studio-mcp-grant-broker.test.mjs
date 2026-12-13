import test from 'node:test';
import assert from 'node:assert/strict';
import {createGrantBroker} from '../studio/mcp-grant-broker.mjs';
import {MCP_RESOURCE,callMcpTool} from '../studio/mcp-connector.mjs';
const issuer='https://auth.example.test',now=1800000000000,ownerId='11111111-1111-4111-8111-111111111111',projectId='22222222-2222-4222-8222-222222222222',sessionId='33333333-3333-4333-8333-333333333333',grantId='44444444-4444-4444-8444-444444444444',other='55555555-5555-4555-8555-555555555555';
const read='studio:project:read',propose='studio:project:propose';
const claims=()=>({iss:issuer,aud:MCP_RESOURCE,sub:ownerId,session_id:sessionId,studio_grant_id:grantId,client_id:'test-client',jti:'test-token',aal:'aal2',is_anonymous:false,iat:now/1000,exp:now/1000+600,scope:read});
const snapshot=()=>({consent:{grantId,ownerId,sessionId,clientId:'test-client',projectId,revoked:false,expiresAt:now+600000,scopes:[read]},session:{sessionId,ownerId,aal:'aal2',anonymous:false,revoked:false,expiresAt:now+600000},project:{projectId,ownerId,deleted:false},tokenRevoked:false});
const project=()=>({ownerId,projectId,name:'Test',revision:2,files:[{path:'a.txt',source:'Hello'}]});
function setup(){let c=claims(),s=snapshot(),p=project(),reads=0,auths=0,time=now;const broker=createGrantBroker({issuer,clock:()=>time,verifyToken:async token=>token==='synthetic'?c:null,store:{authorizationSnapshot:async()=>{auths++;return s},readAuthorizedProject:async()=>{reads++;return {authorization:s,project:p}}}});return {broker,get reads(){return reads},get auths(){return auths},setClaims:x=>c=x,setSnapshot:x=>s=x,setProject:x=>p=x,setTime:x=>time=x}}
const verify=b=>b.verifyAccessToken('synthetic',{resource:MCP_RESOURCE});
test('broker rejects invalid issuer, audience, token age, client, scopes and identity before reading consent',async()=>{
 for(const patch of [{iss:'https://wrong.test'},{aud:'other'},{aal:'aal1'},{is_anonymous:true},{exp:now/1000},{exp:now/1000+901},{iat:now/1000+1},{nbf:now/1000+1},{sub:other,session_id:'bad'},{client_id:''},{scope:'admin'},{scope:read+' '+read}]){
  const x=setup();x.setClaims({...claims(),...patch});assert.equal(await verify(x.broker),null);assert.equal(x.auths,0);assert.equal(x.reads,0);
 }
 const x=setup();assert.equal(await x.broker.verifyAccessToken('synthetic',{resource:'other'}),null);assert.equal(await x.broker.verifyAccessToken('bad',{resource:MCP_RESOURCE}),null);
});
test('live consent must bind the session, project owner, registered client, token and scopes',async()=>{
 for(const mutate of [s=>s.consent.revoked=true,s=>s.consent.ownerId=other,s=>s.consent.sessionId=other,s=>s.consent.clientId='other',s=>s.consent.expiresAt=now,s=>s.session.aal='aal1',s=>s.session.revoked=true,s=>s.session.anonymous=true,s=>s.session.expiresAt=now,s=>s.project.ownerId=other,s=>s.project.deleted=true,s=>s.project.projectId=other,s=>s.tokenRevoked=true,s=>delete s.tokenRevoked,s=>s.consent.scopes=[propose]]){
  const x=setup(),s=snapshot();mutate(s);x.setSnapshot(s);assert.equal(await verify(x.broker),null);assert.equal(x.reads,0);
 }
});
test('only broker-issued grant handles can read, and a revocation after verification denies access',async()=>{
 const x=setup(),g=await verify(x.broker);
 assert.ok(g);assert.equal(Object.isFrozen(g),true);assert.equal(Object.isFrozen(g.scopes),true);
 assert.equal(await x.broker.readProject({ownerId,projectId,grant:{...g}}),null);
 assert.equal(await x.broker.readProject({ownerId:other,projectId,grant:g}),null);
 assert.equal(await x.broker.readProject({ownerId,projectId:other,grant:g}),null);assert.equal(x.reads,0);
 const result=await callMcpTool('get_project',{},g,x.broker,{issuer,now});assert.equal(result.ok,true);assert.equal(result.revision,2);
 const s=snapshot();s.consent.revoked=true;x.setSnapshot(s);
 assert.equal((await callMcpTool('get_project',{},g,x.broker,{issuer,now})).code,'PROJECT_UNAVAILABLE');
 x.setSnapshot(snapshot());x.setProject({...project(),ownerId:other});
 assert.equal(await x.broker.readProject({ownerId,projectId,grant:g}),null);
 x.setTime(now+600001);assert.equal(await x.broker.readProject({ownerId,projectId,grant:g}),null);
});
