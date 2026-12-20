import test from 'node:test';
import assert from 'node:assert/strict';
import {validCollaborationAction,collaborationIdentity} from '../studio/collaboration-store.mjs';
import {createCollaborationApp,createStudioCollaborationBackend} from '../studio/collaboration-app.mjs';
const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222';
const identity=()=>({ownerId:a,sessionId:b,aal:'aal2',anonymous:false,revoked:false,mfaAt:Date.now(),expiresAt:Date.now()+120000});
const valid={action:'invite',orgId:a,revision:1,recipient:b,role:'developer',hours:24};
test('collaboration accepts only exact shapes, real roles and bounded invitation lifetime',()=>{
 assert.equal(validCollaborationAction(valid),true);
 for(const v of [
  {...valid,ownerId:a},{...valid,recipient:'user@example.invalid'},{...valid,role:'owner'},{...valid,role:'superadmin'},
  {...valid,hours:0},{...valid,hours:169},{...valid,revision:0},{...valid,revision:1.5},
  {...valid,tokenHash:'0'.repeat(64)},{action:'get',orgId:a,role:'owner'},{action:'list',subjectId:a},
  {action:'create',slug:'UPPER',name:'Alpha',description:''},{action:'create',slug:'root',name:' ',description:''},
  {action:'create',slug:'valid-org',name:'Bad\nName',description:''},{action:'accept',token:a+'.'+'x'.repeat(42)},
  {action:'team_member',orgId:a,revision:1,teamId:b,subjectId:a,role:'owner'}
 ])assert.equal(validCollaborationAction(v),false);
 assert.equal(validCollaborationAction({action:'accept',token:a+'.'+'x'.repeat(43)}),true);
 assert.equal(validCollaborationAction({action:'member_role',orgId:a,revision:1,subjectId:b,role:'owner',confirmation:'alpha-org'}),true);
});
test('collaboration requires current non-anonymous MFA Account identity',()=>{
 assert.ok(collaborationIdentity(identity()));
 for(const patch of [{anonymous:true},{revoked:true},{aal:'aal1'},{mfaAt:Date.now()-300001},{expiresAt:Date.now()-1},{ownerId:'not-a-subject'}])
  assert.equal(collaborationIdentity({...identity(),...patch}),null);
});
const request=(data,headers={},path='/api/collaboration',method='POST')=>new Request('https://studio.veyrost.com'+path,{method,
 headers:{origin:'https://studio.veyrost.com','content-type':'application/json',...headers},
 ...(method==='GET'?{}:{body:typeof data==='string'?data:JSON.stringify(data)})});
test('disabled collaboration factory cannot enable route, database or identity access',async()=>{
 const app=createCollaborationApp();assert.equal((await app(request({action:'list'}))).status,503);
 assert.equal((await createStudioCollaborationBackend().fetch(request({action:'list'}))).status,503);
 assert.throws(()=>createCollaborationApp({enabled:true}),/admission/);
});
test('API enforces origin, method, request shape, limiter and server identity before persistence',async()=>{
 let calls=0,limited=false,session=identity();
 const app=createCollaborationApp({enabled:true,admit:async()=>!limited,verifyBrowserSession:async()=>session,
  store:{async run(i,v){calls++;assert.equal(i.ownerId,a);assert.deepEqual(v,{action:'list'});return {organizations:[]}}}});
 assert.equal((await app(request({action:'list'}))).status,200);assert.equal(calls,1);
 for(const r of [
  request({action:'list'},{origin:'https://evil.invalid'}),request({action:'list'},{authorization:'Bearer fixture'}),
  request({action:'list'},{'sec-fetch-site':'cross-site'}),request({action:'list'},{'content-encoding':'gzip'}),
  request({action:'list'},{'content-type':'text/plain'}),request({action:'list',ownerId:b}),
  request({action:'list'},{},'/api/collaboration?owner='+b),request(undefined,{},'/api/collaboration','GET'),
  request('{broken'),request(' '.repeat(4097))
 ])assert.ok((await app(r)).status>=400);
 assert.equal(calls,1);
 limited=true;assert.equal((await app(request({action:'list'}))).status,429);limited=false;
 session=null;assert.equal((await app(request({action:'list'}))).status,401);assert.equal(calls,1);
});
test('API returns bounded generic errors without database contents and safe static assets',async()=>{
 const app=createCollaborationApp({enabled:true,admit:async()=>true,verifyBrowserSession:async()=>identity(),
  store:{async run(){throw Object.assign(Error('private connection details'),{code:'42501',query:'private'})}}});
 const r=await app(request({action:'list'}));assert.equal(r.status,503);
 assert.deepEqual(await r.json(),{error:'UNAVAILABLE'});
 for(const path of ['/organizations','/collaboration.js','/collaboration.css']){
  const response=await app(request(undefined,{},path,'GET'));
  assert.equal(response.status,200);assert.match(response.headers.get('cache-control'),/no-store/);
  assert.match(response.headers.get('content-security-policy'),/frame-ancestors 'none'/);
  assert.equal(response.headers.get('referrer-policy'),'no-referrer');
 }
});

test('membership actor assertion can only deny and does not reach the store',async()=>{
 const calls=[];
 const app=createCollaborationApp({enabled:true,admit:async()=>true,verifyBrowserSession:async()=>identity(),
  store:{async run(verified,p){calls.push([verified.ownerId,p]);return {}}}});
 const actions=[
  {action:'leave',orgId:b,revision:1},
  {action:'member_role',orgId:b,revision:1,subjectId:b,role:'owner',confirmation:'alpha-org'},
  {action:'remove_member',orgId:b,revision:1,subjectId:b},
  valid,
  {action:'revoke_invitation',orgId:b,revision:1,inviteId:a}
 ];
 for(const plain of actions){
  for(const expectedSubject of [b,null,[a]])assert.equal((await app(request({...plain,expectedSubject}))).status,403);
 }
 assert.deepEqual(calls,[]);
 for(const plain of actions)assert.equal((await app(request({...plain,expectedSubject:a}))).status,200);
 assert.deepEqual(calls,actions.map(action=>[a,action]));
 assert.equal((await app(request({action:'accept',token:b+'.'+'x'.repeat(43),expectedSubject:a}))).status,400);
});

test('each organization read is bound to the verified Account independently',async()=>{
 let actor=identity();
 const app=createCollaborationApp({enabled:true,admit:async()=>true,verifyBrowserSession:async()=>actor,
  store:{async run(){return {subjectId:'ignored-store-actor',synthetic:true}}}});
 for(const value of [{action:'list'},{action:'inbox'},{action:'get',orgId:b}]){
  assert.deepEqual(await (await app(request(value))).json(),{subjectId:a,synthetic:true});
 }
 actor={...actor,ownerId:b};
 assert.deepEqual(await (await app(request({action:'inbox'}))).json(),{subjectId:b,synthetic:true});
});
