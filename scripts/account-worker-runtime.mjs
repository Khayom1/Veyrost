// Execute the Cloudflare entrypoint and SQLite Durable Objects in workerd.
// Every upstream request is intercepted. No remote bindings, routes or credentials.
import {createHash} from "node:crypto";
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {resolve} from "node:path";
const {Miniflare}=createRequire(import.meta.url)("miniflare");

const auth="https://abcdefghijklmnopqrst.supabase.co";
let attempts=0,rotations=0;
const bundle=resolve(process.argv[2]);
async function checkRuntime(version,stale){
 const previous=version==="rollback-workerd";
 let logoutUnavailable=false;
 const host=previous?"https://accounts.veyrost.com":"https://account.veyrost.com";
 const root=resolve(bundle,version,"source");
 const mf=new Miniflare({
 modules:true,modulesRoot:root,scriptPath:resolve(root,"hosting/account-center-worker.mjs"),
 compatibilityDate:"2025-12-01",
 durableObjects:{ACCOUNT_SESSIONS:{className:"AccountPilotSession",useSQLite:true}},
 bindings:{
  ACCOUNT_ISOLATED_TEST:"true",ACCOUNT_SERVER_PILOT:"true",ACCOUNT_TEST_REFRESH:"true",
  ACCOUNT_TEST_AUTH_ORIGIN:auth,ACCOUNT_TEST_PUBLISHABLE_KEY:"sb_publishable_fixture",
  ACCOUNT_TEST_TURNSTILE_SITE_KEY:"fixture_sitekey",ACCOUNT_TEST_OAUTH:"true",
  ACCOUNT_TEST_TURNSTILE_SECRET:"fixture",ACCOUNT_TEST_BREACH_SCREEN:"true",ACCOUNT_TEST_EMAIL_OPS:"true"
 },
 outboundService:async request=>{
  const u=new URL(request.url);
  if(u.origin==="https://challenges.cloudflare.com"&&u.pathname==="/turnstile/v0/siteverify"){
   return Response.json({success:true,hostname:new URL(host).hostname});
  }
  if(u.origin==="https://api.pwnedpasswords.com"){
   const hash=createHash("sha1").update("Synthetic-Only-003").digest("hex").toUpperCase();
   assert.equal(u.pathname,"/range/"+hash.slice(0,5));
   return new Response(hash.slice(5)+":1",{headers:{"content-type":"text/plain"}});
  }
  assert.equal(u.origin,auth);
  if(u.pathname==="/auth/v1/token"){
   if(u.searchParams.get("grant_type")==="refresh_token"){
    rotations++;
    return Response.json({access_token:"rotated",refresh_token:"rotated-again",expires_in:600});
   }
   if((await request.json()).email==="redirect@example.invalid")return Response.redirect("https://blocked.invalid/",302);
   attempts++;
   return Response.json({access_token:"initial",refresh_token:"temporary",expires_in:60});
  }
  if(u.pathname==="/auth/v1/user")return Response.json({id:"synthetic",email:"user@example.invalid",email_confirmed_at:"today"});
  if(u.pathname==="/auth/v1/logout")return new Response(null,{status:logoutUnavailable?503:204});
  return new Response(null,{status:404});
 }
});
try{
 const post=(op,cookie="",data={},ip="192.0.2.15")=>mf.dispatchFetch(host+"/api/session/"+op,{method:"POST",headers:{"Content-Type":"application/json",Origin:host,Cookie:cookie,"CF-Connecting-IP":ip},body:JSON.stringify(data)});
 const login=async()=>{
  const result=await post("login","",{email:"user@example.invalid",password:"dummy-fixture",captchaToken:"dummy"});
  assert.equal(result.status,200);
  const cookie=result.headers.get("set-cookie").split(";")[0];
  assert.match(cookie,/^__Host-veyrost-account=[0-9a-f]{64}$/);
  return cookie;
 };
 if(version==="fallback"){
  assert.ok(stale);
  assert.equal((await mf.dispatchFetch(host+"/api/session",{headers:{Cookie:stale}})).status,401);
 }
 const first=await login();
 if(previous||version==="fallback"){
  const info=await mf.dispatchFetch(host+"/api/session",{headers:{Cookie:first}});
  assert.equal((await info.json()).user.id,"synthetic");
  assert.equal((await post("logout",first)).status,200);
  assert.equal((await mf.dispatchFetch(host+"/api/session",{headers:{Cookie:first}})).status,401);
  console.log("PASS workerd rollback compatibility, login and logout",version);
  return;
 }
 const second=await login();
 const both=await Promise.all([post("refresh",first),post("refresh",first)]);
 assert.deepEqual(both.map(r=>r.status),[200,200]);
 assert.equal(rotations,1);
 const {devices}=await (await post("devices",first)).json();
 assert.equal(devices.length,2);
 const remove=await post("disconnect",first,{id:devices.find(d=>!d.current).id,confirm:true});
 assert.equal(remove.status,200);
 assert.equal((await post("devices",second)).status,401);
 logoutUnavailable=true;
 assert.equal((await post("logout",first)).status,503);
 assert.equal((await post("devices",first)).status,401);
 assert.equal((await post("refresh",first)).status,401);
 logoutUnavailable=false;
 assert.equal((await post("logout",first)).status,200);
 assert.equal((await post("devices",first)).status,401);
 assert.equal((await post("login","",{email:"redirect@example.invalid",password:"dummy-fixture",captchaToken:"dummy"})).status,503);
 const breach=await post("signup","",{email:"user@example.invalid",password:"Synthetic-Only-003",captchaToken:"fixture"});
 assert.equal(breach.status,400);
 assert.equal((await breach.json()).error,"password_policy");
 for(const provider of ["google","github"]){
  const start=await post("oauth/start","",{provider,captchaToken:"fixture"});
  assert.equal(start.status,200);
  assert.equal(new URL((await start.json()).url).searchParams.get("provider"),provider);
 }
 const rejected=await Promise.all(Array.from({length:8},()=>post("login")));
 assert.equal(rejected.filter(r=>r.status===429).length,2);
 assert.equal(attempts,2);
 // Preserve one live cookie so the clean fallback must reject it.
 const live=await mf.dispatchFetch(host+"/api/session/login",{method:"POST",headers:{"Content-Type":"application/json",Origin:host,"CF-Connecting-IP":"192.0.2.77"},body:JSON.stringify({email:"other@example.invalid",password:"dummy-fixture",captchaToken:"dummy"})});
 assert.equal(live.status,200);
 const cookie=live.headers.get("set-cookie").split(";")[0];
 assert.equal((await mf.dispatchFetch(host+"/api/session",{headers:{Cookie:cookie}})).status,200);
 const targets=[];
 for(let i=0;i<2;i++){
  const login=await post("login","",{email:"user@example.invalid",password:"dummy-fixture",captchaToken:"dummy"},"192.0.2.77");
  assert.equal(login.status,200);targets.push(login.headers.get("set-cookie").split(";")[0]);
 }
 logoutUnavailable=true;
 assert.equal((await post("logout-others",cookie,{confirm:true})).status,503);
 for(const target of targets){
  assert.equal((await mf.dispatchFetch(host+"/api/session",{headers:{Cookie:target}})).status,401);
  assert.equal((await post("refresh",target)).status,401);
 }
 assert.equal((await mf.dispatchFetch(host+"/api/session",{headers:{Cookie:cookie}})).status,200);
 const pending=await (await post("devices",cookie)).json();
 assert.equal(pending.devices.filter(device=>device.revocationPending).length,2);
 logoutUnavailable=false;
 assert.equal((await post("logout-others",cookie,{confirm:true})).status,200);
 assert.equal((await (await post("devices",cookie)).json()).devices.length,1);
 assert.equal((await mf.dispatchFetch(host+"/api/session",{headers:{Cookie:cookie}})).status,200);
 console.log("PASS workerd and SQLite Durable Objects: rotation concurrency, device revocation, current and other-session logout failure/retry, throttling");
 return cookie;
}finally{await mf.dispose();}
}
const stale=await checkRuntime("candidate");
await checkRuntime("fallback",stale);
await checkRuntime("rollback-workerd");
