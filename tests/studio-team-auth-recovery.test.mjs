import test from 'node:test';
import assert from 'node:assert/strict';
import {authRecoveryScript,presentAuthRecovery} from '../studio/team-auth-recovery.mjs';
import {createStudioTeamRuntime,ownsStudioTeamPath,studioOrigin as origin} from '../studio/team-runtime.mjs';

const sessionCookie='__Host-studio-session=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0';
const flowCookie='__Host-studio-flow=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0';
const callback=origin+'/auth/callback?code=ignored-fixture-value';
const make=(auth,admit=async()=>true,enabled=true)=>createStudioTeamRuntime({enabled,admit,gateway:{
 verifyBrowserSession:async()=>null,verifyLiveSession:async()=>false,revocation:{fixture:true},auth},
 pool:{connect(){throw Error('A callback must not use the team pool');},options:{user:'studio_collab_runtime_backend',
 database:'veyrost_studio',max:2,connectionTimeoutMillis:5000,query_timeout:6500,ssl:{rejectUnauthorized:true,ca:'fake'}}}});
test('failed slim browser callback keeps upstream status and cookies, with no request details',async()=>{
 for(const failure of [401,403]){
  const auth=async request=>{
   assert.equal(request.url,callback);
   return new Response(null,{status:failure,headers:[['Set-Cookie',flowCookie],['Set-Cookie',sessionCookie]]});
  };
  const res=await make(auth).fetch(new Request(callback));
  assert.equal(res.status,failure);assert.deepEqual(res.headers.getSetCookie(),[flowCookie,sessionCookie]);
  assert.equal(res.headers.get('cache-control'),'private, no-store');assert.equal(res.headers.get('referrer-policy'),'no-referrer');
  assert.match(res.headers.get('content-security-policy'),/form-action 'none'/);
  const text=await res.text();
  assert.match(text,/href="\/workspace-start"/);assert.match(text,/Sign-in didn’t finish/);
  assert.match(text,new RegExp(authRecoveryScript.replace('.','\\.')));
  assert.doesNotMatch(text,/ignored-fixture|__Host|https?:\/\//);
 }
});
test('do not rewrite successes, interruptions, bodyful provider replies, or other auth routes',async()=>{
 const types=[
  new Response(null,{status:303,headers:{location:origin+'/repositories','Set-Cookie':sessionCookie}}),
  new Response(null,{status:503}),new Response('existing error',{status:401}),
  new Response(null,{status:401,headers:{'WWW-Authenticate':'Basic'}}),
  new Response(null,{status:403,headers:{location:origin+'/other'}})
 ];
 for(const r of types)assert.equal(await make(async()=>r).fetch(new Request(callback)),r);
 const r=new Response(null,{status:403});
 assert.equal(await make(async()=>r).fetch(new Request(origin+'/auth/start',{method:'POST'})),r);
 assert.equal(await make(async()=>r).fetch(new Request(origin+'/auth/callback',{method:'POST'})),r);
 assert.equal(await make(async()=>r).fetch(new Request(origin+'/auth/logout',{method:'POST'})),r);
 assert.equal(presentAuthRecovery(r).status,403);
});
test('recovery asset exact origin/method, same admission, and default-off',async()=>{
 const request=(suffix='',method='GET')=>new Request(origin+authRecoveryScript+suffix,{method});
 let used=0;
 const makeAsset=make(async()=>{throw Error('Asset must never call auth');},async()=>{used++;return true});
 assert.equal(ownsStudioTeamPath(authRecoveryScript),true);
 const res=await makeAsset.fetch(request());assert.match(await res.text(),/studio\.locale/);
 assert.equal(res.headers.get('content-type'),'text/javascript; charset=utf-8');
 assert.equal(await (await makeAsset.fetch(request('','HEAD'))).text(),'');
 for(const rejected of [request('?extra=x'),request('','POST'),new Request('https://else.invalid'+authRecoveryScript)]){
  assert.equal((await makeAsset.fetch(rejected)).status,404);
 }
 assert.equal(used,2);
 assert.equal((await make(()=>{},async()=>false).fetch(request())).status,429);
 assert.equal((await make(()=>{},async()=>true,false).fetch(request())).status,503);
});
