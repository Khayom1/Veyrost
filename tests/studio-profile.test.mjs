import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {validProfileAction,validPublicProfileAction,validPublicProfileResult,createProfileStore} from '../studio/profile-store.mjs';
import {createProfileApp,createStudioProfileBackend} from '../studio/profile-app.mjs';
const identity=()=>({ownerId:randomUUID(),sessionId:randomUUID(),mfaAt:Date.now(),expiresAt:Date.now()+120000,aal:'aal2',anonymous:false,revoked:false});
const boundedPool={max:2,connectionTimeoutMillis:5000,query_timeout:6500};
const create={action:'create',username:'developer-one',displayName:'A developer',biography:'Literal <script>\ntext'};
test('profile API rejects identity injection, mutable username, reserved names and coercion',()=>{
 assert.equal(validProfileAction(create),true);
 for(const value of [
  {...create,subjectId:randomUUID()},{...create,email:'fixture@example.invalid'},{...create,role:'owner'},
  {...create,username:'account'},{...create,username:'veyrost-team'},{...create,username:['developer-one']},
  {...create,username:'ab'},{...create,username:'A-user'},{...create,displayName:' '},
  {...create,biography:'x'.repeat(513)},{...create,displayName:'\ud800'},
  {action:'save',revision:1,username:'changed',displayName:'A',biography:''},
  {action:'save',revision:1.5,displayName:'A',biography:''},
  {action:'publish',revision:1,confirmation:['PUBLISH developer-one']},
  {action:'publish',revision:1,confirmation:'true'},{action:'withdraw',revision:258},
  {action:'save',revision:1,displayName:'A',biography:''},
  {action:'save',revision:1,expectedUsername:['developer-one'],displayName:'A',biography:''},
  {action:'withdraw',revision:1},{action:'withdraw',revision:1,expectedUsername:['developer-one']},
  {action:'get',subjectId:randomUUID()},null,[],{}
 ])assert.equal(validProfileAction(value),false);
 assert.equal(validProfileAction({action:'publish',revision:1,confirmation:'PUBLISH abc'}),true);
 assert.equal(validProfileAction({action:'publish',revision:1,confirmation:'PUBLISH '+'x'.repeat(32)}),true);
 assert.equal(validProfileAction({action:'withdraw',revision:257,expectedUsername:'developer-one'}),true);
});
test('anonymous commands and result shape cannot carry Account or draft metadata',()=>{
 assert.equal(validPublicProfileAction({action:'lookup',username:'developer-one'}),true);
 for(const value of [{action:'lookup',username:['developer-one']},{action:'lookup',username:'../private'},
  {action:'search',query:'',after:'',subjectId:randomUUID()},{action:'search',query:'x'.repeat(81),after:''},
  {action:'get'},null])assert.equal(!!validPublicProfileAction(value),false);
 const profile={username:'developer-one',displayName:'A developer',biography:'Published text'};
 assert.equal(validPublicProfileResult({profile},'lookup'),true);
 assert.equal(validPublicProfileResult({profile:null},'lookup'),true);
 for(const extra of [{subjectId:randomUUID()},{email:'not-public@example.invalid'},{revision:2},{organizations:[]},{draft:'secret'}])
  assert.equal(validPublicProfileResult({profile:{...profile,...extra}},'lookup'),false);
 assert.equal(validPublicProfileResult({profiles:Array(12).fill(profile)},'search'),false);
 assert.equal(validPublicProfileResult({profiles:[profile],totalPrivate:1},'search'),false);
});
test('malformed, revoked, stale-MFA or cancelled private operations do not reach the database',async()=>{
 let connected=0;
 const store=createProfileStore({pool:{options:boundedPool,connect:async()=>{connected++;throw Error('unexpected')}},verifyLiveSession:async()=>true});
 await assert.rejects(()=>store.run(identity(),{...create,role:'admin'}),{code:'INVALID_ARGUMENTS'});
 await assert.rejects(()=>store.run({...identity(),revoked:true},{action:'get'}),{code:'ACCESS_DENIED'});
 await assert.rejects(()=>store.run({...identity(),mfaAt:Date.now()-300001},{action:'get'}),{code:'ACCESS_DENIED'});
 await assert.rejects(()=>store.run(identity(),{action:'get'},()=>false),{code:'ACCESS_DENIED'});
 await assert.rejects(()=>store.publicRead({action:'lookup',username:'../a'}),{code:'INVALID_ARGUMENTS'});
 assert.equal(connected,0);
});
test('private writes require same origin and server identity; public release gate is separate',async()=>{
 const origin='https://studio.veyrost.com',who=identity();let calls=0,proofs=0;
 const options={enabled:true,store:{run:async(i)=>{calls++;assert.equal(i.ownerId,who.ownerId);return {profile:null,events:[]}},publicRead:async()=>({profile:null})},
  verifyBrowserSession:async cookie=>{proofs++;return cookie==='__Host-studio-session=fixture'?who:null},admit:async()=>true};
 const app=createProfileApp(options),request=(value,headers={})=>new Request(origin+'/api/profile',{method:'POST',
  headers:{origin,'content-type':'application/json',cookie:'__Host-studio-session=fixture',...headers},body:JSON.stringify(value)});
 assert.equal((await app(request({action:'get'}))).status,200);
 for(const req of [request(create,{origin:'https://other.invalid'}),request(create,{authorization:'Bearer forbidden'}),
  request(create,{'content-encoding':'gzip'}),request(create,{'sec-fetch-site':'cross-site'}),request(create,{cookie:''}),
  request({...create,subjectId:randomUUID()})])assert.ok((await app(req)).status>=400);
 assert.equal(calls,1);
 assert.equal((await app(request({action:'publish',revision:1,confirmation:'PUBLISH developer-one'}))).status,503);assert.equal(calls,1);
 assert.equal((await app(new Request(origin+'/developers'))).status,503);
 assert.equal((await createStudioProfileBackend().fetch(new Request(origin+'/profile'))).status,503);
 const enabled=createProfileApp({...options,publicEnabled:true}),before=proofs;
 const miss=await enabled(new Request(origin+'/api/developers/unknown-user'));
 assert.equal(miss.status,404);assert.deepEqual(await miss.json(),{error:'NOT_FOUND'});assert.equal(proofs,before);
 const denied=createProfileApp({...options,publicEnabled:true,admit:async()=>false});
 assert.equal((await denied(new Request(origin+'/api/developers?query=&after='))).status,429);
});
test('public response allowlist denies accidental extra fields and redirects without leaking them',async()=>{
 const app=createProfileApp({enabled:true,publicEnabled:true,admit:async()=>true,verifyBrowserSession:async()=>{throw Error('never')},
  store:{run:async()=>{throw Error('never')},publicRead:async()=>({profile:{username:'developer-one',displayName:'A',biography:'B',email:'secret@example.invalid'}})}});
 const response=await app(new Request('https://studio.veyrost.com/api/developers/developer-one'));
 assert.equal(response.status,503);assert.equal((await response.text()).includes('secret'),false);
 assert.match(response.headers.get('cache-control'),/no-store/);
 for(const path of ['/developers/developer-one?owner=1','/api/developers?query=&after=&after=x','/api/developers/../profile'])
  assert.ok((await app(new Request('https://studio.veyrost.com'+path))).status>=400);
});

test('profile stores refuse an unbounded or oversized pool before any connection',()=>{
 let connected=0;const connect=async()=>{connected++;throw Error('must not connect')};
 for(const options of [undefined,{...boundedPool,max:3},{...boundedPool,connectionTimeoutMillis:0},{...boundedPool,query_timeout:0}]){
  assert.throws(()=>createProfileStore({pool:{connect,options},verifyLiveSession:async()=>true}),/Bounded private profile pool/);
 }
 assert.equal(connected,0);
});

for(const scenario of ['abort','session-expiry','mfa-expiry','deadline']){
 test('private profile responses deny '+scenario+' after a pending store command settles',async t=>{
  const origin='https://studio.veyrost.com',start=Date.now();let now=start;
  t.mock.method(Date,'now',()=>now);
  const who=identity(),controller=new AbortController();
  if(scenario==='session-expiry')who.expiresAt=start+1;
  if(scenario==='mfa-expiry')who.mfaAt=start-299999;
  let releaseStore,notifyStarted,allowedAtStore,calls=0;
  const storeResult=new Promise(resolve=>{releaseStore=resolve});
  const storeStarted=new Promise(resolve=>{notifyStarted=resolve});
  const privateResult={profile:{username:'developer-one',displayName:'Private draft',
   biography:'UNPUBLISHED_PROFILE_SENTINEL'},events:[{note:'PRIVATE_EVENT_SENTINEL'}]};
  const app=createProfileApp({enabled:true,admit:async()=>true,verifyBrowserSession:async()=>who,
   store:{run:async(i,value,allowed)=>{
    calls++;assert.equal(i.ownerId,who.ownerId);assert.deepEqual(value,{action:'get'});
    assert.equal(allowed(),true);allowedAtStore=allowed;notifyStarted();return storeResult;
   },publicRead:async()=>{throw Error('private request reached public storage')}}});
  const pending=app(new Request(origin+'/api/profile',{method:'POST',signal:controller.signal,
   headers:{origin,'content-type':'application/json'},body:JSON.stringify({action:'get'})}));
  await storeStarted;
  if(scenario==='abort')controller.abort();
  else now=start+(scenario==='deadline'?8000:1);
  releaseStore(privateResult);
  const response=await pending;
  assert.equal(calls,1);assert.equal(response.status,403);
  assert.deepEqual(await response.json(),{error:'ACCESS_DENIED'});
  assert.equal(allowedAtStore(),false);
  assert.match(response.headers.get('cache-control'),/no-store/);
 });
}

test('standalone profile activation requires literal true and preserves private API admission',async()=>{
 const origin='https://studio.veyrost.com';
 let admissions=0,sessions=0,connections=0;
 const options={origin,publicEnabled:true,
  pool:{options:boundedPool,connect:async()=>{connections++;throw Error('Unexpected database connection')}},
  gateway:{verifyBrowserSession:async()=>{sessions++;return null},verifyLiveSession:async()=>false},
  admit:async()=>{admissions++;return true}};
 const request=path=>path==='/api/profile'?new Request(origin+path,{method:'POST',
  headers:{origin,'content-type':'application/json'},body:JSON.stringify({action:'get'})}):new Request(origin+path);
 for(const enabled of ['false','true',1,{},[],false,0,null]){
  const backend=createStudioProfileBackend({...options,enabled});
  for(const path of ['/profile','/profile.js','/profile.css','/api/profile','/developers','/api/developers?query=&after=']){
   const response=await backend.fetch(request(path));
   assert.equal(response.status,503,path+' must remain disabled for '+String(enabled));
   assert.match(response.headers.get('cache-control'),/no-store/);
  }
 }
 assert.deepEqual({admissions,sessions,connections},{admissions:0,sessions:0,connections:0});
 const enabled=createStudioProfileBackend({...options,enabled:true,publicEnabled:false});
 assert.equal((await enabled.fetch(request('/profile'))).status,200);
 const denied=await enabled.fetch(request('/api/profile'));
 assert.equal(denied.status,401);assert.deepEqual(await denied.json(),{error:'ACCESS_DENIED'});
 assert.equal((await enabled.fetch(request('/developers'))).status,503);
 assert.deepEqual({admissions,sessions,connections},{admissions:1,sessions:1,connections:0});
});
