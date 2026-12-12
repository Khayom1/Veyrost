// Execute the Cloudflare entrypoint and SQLite Durable Objects in workerd.
// Every upstream request is intercepted. No remote bindings, routes or credentials.
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {resolve} from "node:path";
const {Miniflare}=createRequire(import.meta.url)("miniflare");
const host="https://accounts.veyrost.com";
const auth="https://abcdefghijklmnopqrst.supabase.co";
let attempts=0,rotations=0;
const bundle=resolve(process.argv[2]);
async function checkRuntime(version){
 const previous=version==="rollback-workerd";
 const root=resolve(bundle,version,"source");
 const mf=new Miniflare({
 modules:true,modulesRoot:root,scriptPath:resolve(root,"hosting/account-center-worker.mjs"),
 compatibilityDate:"2025-12-01",
 durableObjects:{ACCOUNT_SESSIONS:{className:"AccountPilotSession",useSQLite:true}},
 bindings:{
  ACCOUNT_ISOLATED_TEST:"true",ACCOUNT_SERVER_PILOT:"true",ACCOUNT_TEST_REFRESH:"true",
  ACCOUNT_TEST_AUTH_ORIGIN:auth,ACCOUNT_TEST_PUBLISHABLE_KEY:"sb_publishable_fixture",
  ACCOUNT_TEST_TURNSTILE_SITE_KEY:"fixture_sitekey"
 },
 outboundService:async request=>{
  const u=new URL(request.url);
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
  if(u.pathname==="/auth/v1/logout")return new Response(null,{status:204});
  return new Response(null,{status:404});
 }
});
try{
 const post=(op,cookie="",data={})=>mf.dispatchFetch(host+"/api/session/"+op,{method:"POST",headers:{"Content-Type":"application/json",Origin:host,Cookie:cookie,"CF-Connecting-IP":"192.0.2.15"},body:JSON.stringify(data)});
 const login=async()=>{
  const result=await post("login","",{email:"user@example.invalid",password:"dummy-fixture",captchaToken:"dummy"});
  assert.equal(result.status,200);
  const cookie=result.headers.get("set-cookie").split(";")[0];
  assert.match(cookie,/^__Host-veyrost-account=[0-9a-f]{64}$/);
  return cookie;
 };
 const first=await login();
 if(previous){
  const info=await mf.dispatchFetch(host+"/api/session",{headers:{Cookie:first}});
  assert.equal((await info.json()).user.id,"synthetic");
  assert.equal((await post("logout",first)).status,200);
  assert.equal((await mf.dispatchFetch(host+"/api/session",{headers:{Cookie:first}})).status,401);
  console.log("PASS workerd rollback compatibility, login and logout");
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
 assert.equal((await post("logout",first)).status,200);
 assert.equal((await post("devices",first)).status,401);
 assert.equal((await post("login","",{email:"redirect@example.invalid",password:"dummy-fixture",captchaToken:"dummy"})).status,503);
 const rejected=await Promise.all(Array.from({length:11},()=>post("login")));
 assert.equal(rejected.filter(r=>r.status===429).length,2);
 assert.equal(attempts,2);
 console.log("PASS workerd and SQLite Durable Objects: rotation concurrency, device revocation, logout and throttling");
}finally{await mf.dispose();}
}
await checkRuntime("candidate");
await checkRuntime("rollback-workerd");
