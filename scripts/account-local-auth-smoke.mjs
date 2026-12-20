// Integration against the CLI's disposable Auth service, never a hosted project.
// This checks actual upstream settings and the unconfirmed-account boundary.
import {productClient,productRevocationService} from "../hosting/account-product-client.mjs";
import assert from "node:assert/strict";
import {rehearseEdgeRollback} from "./edge-rollback-drill.mjs";
import {verifyPortalCatalog} from "./account-sso-catalog-portal.mjs";
import {pathToFileURL} from "node:url";
import {resolve} from "node:path";
import {readFile} from "node:fs/promises";
import {randomUUID,createHash,createHmac,createPublicKey,verify} from "node:crypto";
import {execFileSync} from "node:child_process";
import {DatabaseSync} from "node:sqlite";
assert.equal(process.argv.length,4,"Required arguments: local status JSON and candidate bundle");
const bundle=resolve(process.argv[3]);
const head=execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim();
async function verifiedWorker(version,commit){
 const root=resolve(bundle,version);
 const manifest=JSON.parse(await readFile(resolve(root,"manifest.json"),"utf8"));
 assert.equal(manifest.commit,commit);
 for(const [group,prefix] of [["worker","source/hosting"],["files","veyrost-account-pilot-release"]]){
  const expected=group==="worker"?
   ["account-center-worker.mjs","account-server-session.mjs","portal-security.mjs","account-center-wrangler.example.jsonc",...(version==="candidate"?["account-privacy-requests.mjs","account-recovery-requests.mjs"]:version==="recovery-rollback"?["account-privacy-requests.mjs"]:[])]:
   ["account.html","assets/account-pilot.mjs","assets/account-pilot.css","assets/veyrost-emblem.png","assets/veyrost-emblem.svg"];
  assert.deepEqual(manifest[group].map(entry=>entry.path).sort(),expected.sort(),"Exact version-specific manifest allowlist");
  for(const {path,sha256} of manifest[group]){
   const bytes=await readFile(resolve(root,prefix,path));
   assert.equal(createHash("sha256").update(bytes).digest("hex"),sha256);
   if(group==="worker")assert.deepEqual(bytes,execFileSync("git",["cat-file","blob",commit+":hosting/"+path]),"Worker bytes match pinned source");
  }
 }
 const file=resolve(root,"source/hosting/account-server-session.mjs");
 assert.deepEqual(await readFile(file),execFileSync("git",["cat-file","blob",commit+":hosting/account-server-session.mjs"]));
 return import(pathToFileURL(file));
}
const {handleAccountSession,AccountPilotSession,SESSION_COOKIE,studioAccountBinding}=await verifiedWorker("candidate",head);
const {consumeRecoveryProof,AccountRecoveryLedger}=await import(pathToFileURL(resolve(bundle,"candidate/source/hosting/account-recovery-requests.mjs")));
await verifiedWorker("recovery-rollback","70aad0155ef739036074991e84093da465d73e0a");
const fallback=await verifiedWorker("fallback","cd14f93b468774de0cfac96f55564d92e17bfb52");
const legacy=await verifiedWorker("rollback","2b4e2af4447b96b632c616c3b95d2c117db64ca1");
const config=JSON.parse(await readFile(process.argv[2],"utf8"));
const base=new URL(config.API_URL);
assert.ok(["127.0.0.1","localhost"].includes(base.hostname)&&base.protocol==="http:"&&base.port==="54321","Refusing non-local Auth service");
const key=config.PUBLISHABLE_KEY||config.ANON_KEY;
assert.equal(typeof key,"string");
assert.ok(key.length>0);
const directAuthFetch=globalThis.fetch;
const {createProxyHandler}=await import('../supabase/functions/veyrost-proxy/proxy-core.ts');
const proxy=createProxyHandler({env:{get:name=>({SUPABASE_URL:base.origin,SUPABASE_PUBLISHABLE_KEY:key})[name]},
 authFetchImpl:(url,init)=>{
  const target=new URL(url);assert.equal(target.origin,base.origin);assert.equal(target.pathname,'/auth/v1/user');
  return directAuthFetch(target,init);
 },fetchImpl:async()=>{throw Error('No provider calls in session admission fixture');}});
const proxyHealth=token=>proxy(new Request('https://fixture.invalid/functions/v1/veyrost-proxy',{
 method:'POST',headers:{apikey:key,authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify({action:'health'})}));
async function request(path,method="GET",data){
 const url=new URL("/auth/v1"+path,base);
 const response=await directAuthFetch(url,{method,headers:{apikey:key,"Content-Type":"application/json"},body:data===undefined?undefined:JSON.stringify(data),redirect:"error",signal:AbortSignal.timeout(10000)});
 let result;try{result=await response.json();}catch{result=null;}
 return {status:response.status,result};
}
const settings=await request("/settings");
assert.equal(settings.status,200,"local Auth settings");
assert.equal(settings.result.external.email,true,"local email provider is enabled");
assert.equal(settings.result.external.google??false,false);
assert.equal(settings.result.external.github??false,false);
const sample={email:"account-test-"+randomUUID()+"@example.invalid",password:"Fixture-"+randomUUID()};
const weakFixture={email:"short-password-"+randomUUID()+"@example.invalid",password:"TooShort!9"};
const weakSignup=await request("/signup","POST",weakFixture);
assert.equal(weakSignup.status,422,"Auth rejects a short password on its public signup endpoint");
assert.equal(weakSignup.result?.error_code,"weak_password","Upstream reports its configured password policy");
const created=await request("/signup","POST",sample);
assert.ok(created.status>=200&&created.status<300,"local signup succeeded");
assert.ok(created.result?.id||created.result?.user?.id,"local Auth returned an identity");
assert.equal(Boolean(created.result?.access_token),false,"email confirmation required before session");
const blocked=await request("/token?grant_type=password","POST",sample);
assert.ok(blocked.status>=400&&blocked.status<500,"unconfirmed account may not sign in");
assert.equal(Boolean(blocked.result?.access_token),false,"no session before email confirmation");
console.log("PASS disposable Supabase Auth: settings, synthetic signup, email confirmation boundary; no hosted service or real email used");

// All mail belongs to this newly created disposable stack, never a real mailbox.
// Use the public Mailpit integration-testing endpoint for the unique synthetic recipient.
const mail=new URL(config.MAILPIT_URL||config.INBUCKET_URL||"http://127.0.0.1:54324");
assert.ok(["localhost","127.0.0.1"].includes(mail.hostname)&&mail.protocol==="http:"&&mail.port==="54324","Refusing non-local mail service");
async function readOtp(email,marker,fetchMail=fetch){
 const url=new URL("/view/latest.html",mail);
 url.searchParams.set("query","to:"+email);
 const deadline=Date.now()+45000;
 const pattern=new RegExp(marker+":\\s*([0-9]{8})(?![0-9])");
 while(Date.now()<deadline){
  const message=await fetchMail(url,{redirect:"error",signal:AbortSignal.timeout(5000)});
  if(message.ok){
   const code=(await message.text()).match(pattern)?.[1];
   if(code)return code;
  }
  // Mailpit HTML previews may be wrapped or disabled. Check only the
  // exact synthetic recipient through the local API, with the same OTP rule.
  const search=new URL("/api/v1/search",mail);
  search.search=url.search;
  const list=await fetchMail(search,{redirect:"error",signal:AbortSignal.timeout(5000)});
  if(list.ok){
   for(const row of (await list.json()).messages.slice(0,5)){
    if(!row.To?.some(to=>to.Address===email)||!/^[a-zA-Z0-9_-]+$/.test(row.ID))continue;
    const detail=await fetchMail(new URL("/api/v1/message/"+row.ID,mail),{redirect:"error",signal:AbortSignal.timeout(5000)});
    if(!detail.ok)continue;
    const body=await detail.json();
    const code=body.HTML?.match(pattern)?.[1]||body.Text?.match(pattern)?.[1];
    if(code)return code;
   }
  }
  await new Promise(resolve=>setTimeout(resolve,400));
 }
 throw Error("Expected code-only isolated message was not delivered");
}
const confirmation=await readOtp(sample.email,"VEYROST_FIXTURE_CONFIRMATION_CODE");
const wrongCode=confirmation==="00000000"?"11111111":"00000000";
const verifySignup=token=>request("/verify","POST",{type:"signup",email:sample.email,token});
assert.equal((await verifySignup(wrongCode)).status,403,"Wrong confirmation OTP is rejected");
const confirmed=await verifySignup(confirmation);
assert.equal(confirmed.status,200,"Local confirmation OTP accepted");
assert.equal((await verifySignup(confirmation)).status,403,"Used confirmation OTP is rejected");
// Age an independent fixture beyond the configured expiry without changing the Auth policy.
const expired={email:"expired-otp-"+randomUUID()+"@example.invalid",password:"Fixture-"+randomUUID()};
assert.equal((await request("/signup","POST",expired)).status,200);
const expiredCode=await readOtp(expired.email,"VEYROST_FIXTURE_CONFIRMATION_CODE");
const database=new URL(config.DB_URL);
assert.ok(["localhost","127.0.0.1"].includes(database.hostname)&&database.port==="54322"&&database.protocol==="postgresql:","Refusing non-local database");
assert.ok(!database.search && !database.hash, "Unexpected local connection overrides");
const fixtureQuery=input=>{
 const result=execFileSync("psql",["-X","-qAtw","-v","ON_ERROR_STOP=1"],{
  input,encoding:"utf8",timeout:15000,stdio:["pipe","pipe","ignore"],
  env:{PATH:process.env.PATH,PGHOST:database.hostname,PGPORT:database.port,
   PGDATABASE:database.pathname.slice(1),PGUSER:decodeURIComponent(database.username),
   PGPASSWORD:decodeURIComponent(database.password)}
 });
 return result.trim();
};
verifyPortalCatalog(fixtureQuery);
const sql="UPDATE auth.users SET confirmation_sent_at = now() - interval '2 days' WHERE email = :'fixture' AND email_confirmed_at IS NULL RETURNING 1;";
const aged=execFileSync("psql",[database.href,"-X","-qAt","-v","ON_ERROR_STOP=1","-v","fixture="+expired.email],{
 input:sql,encoding:"utf8",stdio:["pipe","pipe","ignore"]
}).trim();
assert.equal(aged,"1","Exactly one disposable confirmation was aged");
assert.equal((await request("/verify","POST",{type:"signup",email:expired.email,token:expiredCode})).status,403,"Expired confirmation OTP is rejected");
console.log("PASS synthetic OTP rejection: wrong, expired, and previously used confirmation codes");
const signed=await request("/token?grant_type=password","POST",sample);
assert.equal(signed.status,200,"Confirmed synthetic account can sign in");
assert.ok(typeof signed.result?.access_token==="string"&&signed.result.access_token.length>0,"Auth issues a session");
const profile=await fetch(new URL("/auth/v1/user",base),{headers:{apikey:key,Authorization:"Bearer "+signed.result.access_token},redirect:"error",signal:AbortSignal.timeout(10000)});
assert.equal(profile.status,200,"Auth validates the issued session");
const identity=await profile.json();
assert.equal(identity.email,sample.email,"Confirmed synthetic identity matches");
assert.ok(identity.email_confirmed_at,"Email is confirmed");
assert.equal(identity.id,created.result?.user?.id||created.result?.id,"Confirmation preserves account ID");
assert.ok(identity.factors===undefined||(Array.isArray(identity.factors)&&identity.factors.length===0),"Fresh disposable account has no MFA factors");
// Exercise two real sessions belonging only to the disposable synthetic identity.
const second=await request("/token?grant_type=password","POST",sample);
assert.equal(second.status,200,"Second synthetic session created");
const other=await fetch(new URL("/auth/v1/logout?scope=others",base),{method:"POST",headers:{apikey:key,Authorization:"Bearer "+signed.result.access_token},redirect:"error",signal:AbortSignal.timeout(10000)});
assert.ok(other.ok,"Other-session revocation succeeds");
const otherRefresh=await request("/token?grant_type=refresh_token","POST",{refresh_token:second.result.refresh_token});
assert.ok(otherRefresh.status>=400&&otherRefresh.status<500,"Revoked other session cannot refresh");
const ownRefresh=await request("/token?grant_type=refresh_token","POST",{refresh_token:signed.result.refresh_token});
assert.equal(ownRefresh.status,200,"Current session can still refresh");
assert.ok(ownRefresh.result.refresh_token!==signed.result.refresh_token,"Auth rotates the current refresh token");
console.log("PASS disposable Auth other-session revocation and current-session refresh rotation");
const signedOut=await fetch(new URL("/auth/v1/logout?scope=local",base),{method:"POST",headers:{apikey:key,Authorization:"Bearer "+ownRefresh.result.access_token},redirect:"error",signal:AbortSignal.timeout(10000)});
assert.ok(signedOut.ok,"Local session logout succeeds");
console.log("PASS disposable Auth confirmed-account lifecycle: isolated mail, confirmation, preserved identity, sign-in, verified user and logout; no real mailbox or external provider");


// Verify the actual account Worker session implementation against the same
// disposable Auth instance. Only the test harness translates the fixture URL;
// deployed Workers retain the existing production-denial and environment gates.
const fixtureOrigin="https://abcdefghijklmnopqrst.supabase.co";
const accountOrigin="https://account.veyrost.com";
const objects=new Map();
const env={
 ACCOUNT_SERVER_PILOT:"true",
 ACCOUNT_TEST_AUTH_ORIGIN:fixtureOrigin,
 ACCOUNT_TEST_PUBLISHABLE_KEY:"sb_publishable_local_fixture",
 ACCOUNT_TEST_REFRESH:"true",
 ACCOUNT_TEST_EMAIL_OPS:"true",
 ACCOUNT_SESSIONS:{
  idFromName:name=>name,
  get:name=>{
   if(!objects.has(name)){
    const values=new Map();
    const storage={get:async k=>values.get(k),put:async(k,v)=>values.set(k,v),setAlarm:async()=>{},deleteAll:async()=>values.clear(),transaction:async fn=>fn(storage)};
    objects.set(name,new AccountPilotSession({storage},env));
   }
   return {fetch:(url,init)=>objects.get(name).fetch(new Request(url,init))};
  }
 }
};
const actualFetch=globalThis.fetch;
let upstream=0;
globalThis.fetch=async(url,init)=>{
 const target=new URL(url);
 assert.equal(target.origin,fixtureOrigin,"Worker may reach only the synthetic Auth endpoint");
 assert.ok(target.pathname.startsWith("/auth/v1/"),"Only local Auth routes are permitted");
 const local=new URL(target.pathname+target.search,base);
 assert.equal(local.origin,base.origin);
 const headers=new Headers(init?.headers);headers.set("apikey",key);
 upstream++;
 return actualFetch(local,{...init,headers,redirect:"error"});
};
const sessionRequest=(path,method="GET",cookie="",body,origin=accountOrigin)=>new Request(origin+path,{method,headers:{Origin:origin,Cookie:cookie,"Content-Type":"application/json"},body:body===undefined?undefined:JSON.stringify(body)});
// Read only the private in-memory store belonging to this disposable fixture.
// The actual Worker never exposes this binding or a token to the browser.
async function fixtureAccessToken(cookie){
 const handle=cookie.split('=')[1];assert.match(handle,/^[a-f0-9]{64}$/);
 const saved=await env.ACCOUNT_SESSIONS.get(handle).fetch('https://internal/read');
 assert.equal(saved.status,200);return (await saved.json()).accessToken;
}
try{
 const absent=await handleAccountSession(sessionRequest("/api/session"),env);
 assert.equal(absent.status,401);
 const signedIn=await handleAccountSession(sessionRequest("/api/session/login","POST","",{...sample,captchaToken:"local-fixture-only"}),env);
 assert.equal(signedIn.status,200,"Worker signs in a confirmed disposable Auth identity");
 const issued=await signedIn.json();
 assert.equal(issued.user.id,identity.id);assert.equal(issued.user.email,sample.email);
 assert.equal(issued.refreshable,true);
 assert.deepEqual(Object.keys(issued).sort(),["authenticated","expiresIn","refreshable","user"]);
 const cookie=signedIn.headers.get("set-cookie");
 assert.match(cookie,/^__Host-veyrost-account=[a-f0-9]{64};/);
 assert.match(cookie,/; Secure; HttpOnly; SameSite=Lax$/);
 const sessionCookie=cookie.split(";")[0];
 const manage=(action,session,body={})=>handleAccountSession(sessionRequest("/api/session/"+action,"POST",session,body),env);
 const policy=await manage("signup","",{...weakFixture,captchaToken:"local-fixture-only"});
 assert.equal(policy.status,400);
 assert.equal((await policy.json()).error,"password_policy");
 const directSession=await request("/token?grant_type=password","POST",sample);
 assert.equal(directSession.status,200);
 const directUpdate=await actualFetch(new URL("/auth/v1/user",base),{
  method:"PUT",headers:{apikey:key,authorization:"Bearer "+directSession.result.access_token,"content-type":"application/json"},
  body:JSON.stringify({password:weakFixture.password}),redirect:"error",signal:AbortSignal.timeout(10000)
 });
 assert.equal(directUpdate.status,422,"Auth rejects short passwords on direct authenticated update");
 assert.equal((await directUpdate.json()).error_code,"weak_password");
 console.log("PASS password length enforced by Account and direct disposable Auth signup and update");

 const fixtureAdmin=config.SERVICE_ROLE_KEY;
 assert.ok(typeof fixtureAdmin==="string"&&fixtureAdmin.length>0);
 const adminHeaders={apikey:fixtureAdmin,authorization:"Bearer "+fixtureAdmin,"content-type":"application/json"};
 const otherSample={email:"isolation-"+randomUUID()+"@example.invalid",password:"Fixture-"+randomUUID()};
 const otherCreated=await actualFetch(new URL("/auth/v1/admin/users",base),{
  method:"POST",headers:adminHeaders,body:JSON.stringify({...otherSample,email_confirm:true}),
  redirect:"error",signal:AbortSignal.timeout(10000)
 });
 assert.equal(otherCreated.status,200);
 const otherId=(await otherCreated.json()).id;
 assert.match(otherId,/^[0-9a-f-]{36}$/i);
 assert.notEqual(otherId,identity.id);
 async function signOther(){
  const result=await manage("login","",{...otherSample,captchaToken:"local-fixture-only"});
  assert.equal(result.status,200);
  assert.equal((await result.json()).user.id,otherId);
  return result.headers.get("set-cookie").split(";")[0];
 }
 const otherCookie=await signOther();
 await manage("profile",sessionCookie,{name:"Synthetic Owner A"}).then(r=>assert.equal(r.status,200));
 await manage("profile",otherCookie,{name:"Synthetic Owner B"}).then(r=>assert.equal(r.status,200));
 const ownerExport=(session,body={confirm:true})=>manage("export",session,body);
 assert.equal((await ownerExport(sessionCookie,{confirm:true,userId:otherId})).status,400);
 assert.deepEqual(await (await ownerExport(sessionCookie)).json(),{id:identity.id,email:sample.email,name:"Synthetic Owner A"});
 assert.deepEqual(await (await ownerExport(otherCookie)).json(),{id:otherId,email:otherSample.email,name:"Synthetic Owner B"});
 const listDevices=async session=>{
  const result=await manage("devices",session);
  assert.equal(result.status,200);
  return (await result.json()).devices;
 };
 const extraCookie=await signOther();
 const deviceB=(await listDevices(otherCookie)).find(d=>!d.current);
 assert.ok(deviceB);
 assert.equal((await listDevices(sessionCookie)).some(d=>d.id===deviceB.id),false);
 assert.equal((await manage("disconnect",sessionCookie,{id:deviceB.id,confirm:true})).status,400);
 assert.equal((await listDevices(extraCookie)).some(d=>d.current),true);
 assert.equal((await manage("disconnect",otherCookie,{id:deviceB.id,confirm:true})).status,200);
 assert.equal((await manage("devices",extraCookie)).status,401);
 const logoutOtherFixture=await signOther();
 assert.equal((await manage("logout-others",otherCookie,{confirm:true})).status,200);
 assert.equal((await manage("devices",logoutOtherFixture)).status,401);
 assert.equal((await manage("devices",sessionCookie)).status,200);
 assert.equal((await manage("devices",otherCookie)).status,200);
 console.log("PASS two isolated accounts: profile export, device separation, targeted and other-session revocation");

 // Hard deletion is operator-only. Only this just-created fixture UUID can be targeted.
 const removeUrl=new URL("/auth/v1/admin/users/"+otherId,base);
 const ownerAuth=await request("/token?grant_type=password","POST",sample);
 assert.equal(ownerAuth.status,200);
 const deniedDeletion=await actualFetch(removeUrl,{
  method:"DELETE",headers:{apikey:key,authorization:"Bearer "+ownerAuth.result.access_token},
  redirect:"error",signal:AbortSignal.timeout(10000)
 });
 assert.ok([401,403].includes(deniedDeletion.status),"Public and ordinary user credentials cannot delete another identity");
 assert.equal((await manage("devices",otherCookie)).status,200);
 const deletedUserToken=await fixtureAccessToken(otherCookie);
 assert.equal((await proxyHealth(deletedUserToken)).status,200);
 const deleted=await actualFetch(removeUrl,{
  method:"DELETE",headers:adminHeaders,redirect:"error",signal:AbortSignal.timeout(10000)
 });
 assert.equal(deleted.status,200,"Local admin removes only the new disposable identity");
 const noIdentity=await actualFetch(removeUrl,{headers:adminHeaders,redirect:"error",signal:AbortSignal.timeout(10000)});
 assert.equal(noIdentity.status,404);
 assert.equal((await manage("login","",{...otherSample,captchaToken:"local-fixture-only"})).status,401);
 assert.equal((await manage("devices",otherCookie)).status,401);
 assert.equal((await manage("devices",sessionCookie)).status,200);
 assert.equal((await proxyHealth(deletedUserToken)).status,401,'Deleted identity cannot reuse an unexpired access JWT');
 console.log("PASS isolated operator deletion removes the fixture and invalidates its Account access only");
 console.log("PASS proxy deleted-user admission against actual disposable Auth");

 const read=await handleAccountSession(sessionRequest("/api/session","GET",sessionCookie),env);
 assert.equal(read.status,200);
 assert.equal((await read.json()).user.id,identity.id);
 {
  // Only this disposable loopback project receives its own CLI-generated admin key.
  const admin=config.SERVICE_ROLE_KEY;
  assert.ok(typeof admin==="string"&&admin.length>0,"Local service role required for fixture registration");
  async function register(redirect){
  const registration=await actualFetch(new URL("/auth/v1/admin/oauth/clients",base),{
   method:"POST",redirect:"error",signal:AbortSignal.timeout(10000),
   headers:{apikey:admin,authorization:"Bearer "+admin,"content-type":"application/json"},
   body:JSON.stringify({client_name:"Synthetic Account",redirect_uris:[redirect],grant_types:["authorization_code"],token_endpoint_auth_method:"none",client_type:"public"})
  });
  assert.equal(registration.status,201,"Local public client registration");
  const client=await registration.json();
  assert.equal(client.client_type,"public");
  assert.ok(client.client_id,"Client ID required");
  return client;
  }
  const client=await register("https://client.example.invalid/cb");
  env.ACCOUNT_TEST_SSO="true";
  env.ACCOUNT_TEST_CLIENT_ID=client.client_id;
  env.ACCOUNT_TEST_CLIENT_CALLBACK="https://client.example.invalid/cb";
  let result;
  const adapter=productClient({local:true,issuer:base.origin+"/auth/v1",clientId:client.client_id,redirect:env.ACCOUNT_TEST_CLIENT_CALLBACK,allowEmail:true,
   transport:async(url,init)=>{
    assert.equal(new URL(url).origin,base.origin);
    const response=await actualFetch(url,{...init,headers:{apikey:key}});
    if(url.endsWith("/oauth/token"))result=response.clone();
    return response;
   }});
  const {url,transaction}=await adapter.start();
  const {verifier,state,nonce}=transaction;
  assert.equal(new URL(url).origin,base.origin);
  const grant=await actualFetch(url,{redirect:"manual",headers:{apikey:key}});
  assert.ok([302,303].includes(grant.status),"Authorization redirect "+grant.status);
  const authorizationId=new URL(grant.headers.get("location")).searchParams.get("authorization_id");
  assert.ok(authorizationId,"Broker generated consent request");
  const consent=action=>handleAccountSession(sessionRequest("/api/session/consent","POST",sessionCookie,{action,authorizationId,subject:identity.id}),env);
  assert.equal((await consent("inspect")).status,403,"No product email access by default");
  env.ACCOUNT_TEST_CLIENT_EMAIL="true";
  const inspect=await consent("inspect");
  assert.equal(inspect.status,200,"OIDC inspect");
  assert.deepEqual((await inspect.json()).scopes.sort(),["email","openid"]);
  const approved=await consent("approve");
  assert.equal(approved.status,200,"OIDC approve");
  const callback=new URL((await approved.json()).url);
  assert.equal(callback.searchParams.get("state"),state);
  const exchange=()=>actualFetch(new URL("/auth/v1/oauth/token",base),{method:"POST",redirect:"error",headers:{apikey:key},body:new URLSearchParams({client_id:env.ACCOUNT_TEST_CLIENT_ID,grant_type:"authorization_code",code:callback.searchParams.get("code"),redirect_uri:env.ACCOUNT_TEST_CLIENT_CALLBACK,code_verifier:verifier})});
  let available=transaction;
  const take=async()=>{const once=available;available=null;return once;};
  // Disposable product stores exercise the private Account binding with real
  // Auth grants. SQLite atomicity and quotas are tested separately.
  function relyingParty(adapter,id){
   const records=new Map();
   const store={
    create(key,value){records.set(key,value);return true;},
    admit(key,operation){const row=records.get(key);return row&&{...row,operation};},
    revoke(subject){for(const [key,row] of records)if(row.subject===subject)records.delete(key);}
   };
   const service=productRevocationService(id,store);
   env["PRODUCT_"+id.replaceAll("-","").toUpperCase()]={fetch:(url,init)=>service.fetch(new Request(url,init))};
   return adapter.sessions({store,permissions:["read"]});
  }
  const firstParty=relyingParty(adapter,client.client_id);
  const {identity:member,handle:firstHandle}=await firstParty.login(callback.href,take);
  assert.equal(member.subject,identity.id);
  assert.deepEqual(Object.keys(member).filter(k=>k.includes("token")),[]);
  await assert.rejects(adapter.finish(callback.href,take),/invalid transaction/);
  console.log("PASS product OIDC client login and one-use browser transaction");
  assert.equal(result.status,200,"OIDC exchange");
  const {id_token,access_token}=await result.json();
  assert.ok(access_token);
  await rehearseEdgeRollback({authOrigin:base.origin,key,credentials:sample,subject:identity.id,productToken:access_token,localFetch:directAuthFetch});
  const api=(path,token,method="GET")=>actualFetch(new URL("/rest/v1/"+path,base),{method,redirect:"error",headers:{apikey:key,authorization:"Bearer "+token}});
  assert.equal((await api("orders?select=id",signed.result.access_token)).status,200,"Direct portal API available");
  for(const [path,method] of [["orders?select=id","GET"],["studio_projects?select=slot","GET"],["rpc/moderator_order_queue","POST"]]){
   const denied=await api(path,access_token,method);
   assert.equal(denied.status,403,"Delegated client must be denied before dispatch");
   assert.equal((await denied.json()).message,"direct_session_required");
  }
  console.log("PASS signed OAuth token denied at REST and RPC boundaries");
  // Both tokens represent the same subject. A different owner would mask a missing client guard.
  const bucket="sso-"+randomUUID();
  const storage=(path,token,method="GET",body,type="application/json")=>actualFetch(new URL("/storage/v1/"+path,base),{
   method,body,redirect:"error",signal:AbortSignal.timeout(10000),
   headers:{apikey:token===admin?admin:key,authorization:"Bearer "+token,"content-type":type}
  });
  const direct=directSession.result.access_token;
  assert.equal(directSession.result.user.id,member.subject);
  assert.ok((await storage("bucket",admin,"POST",JSON.stringify({id:bucket,name:bucket,public:false}))).ok);
  // Add permissive owner policies only to the disposable bucket. Restrictive RLS still applies.
  fixtureQuery(`
   create policy fixture_sso_read on storage.objects for select to authenticated
    using (bucket_id='${bucket}' and owner_id=(select auth.uid())::text);
   create policy fixture_sso_write on storage.objects for insert to authenticated
    with check (bucket_id='${bucket}' and owner_id=(select auth.uid())::text);
  `);
  const upload=(name,token)=>storage("object/"+bucket+"/"+name,token,"POST","fixture","text/plain");
  const download=token=>storage("object/authenticated/"+bucket+"/private.txt",token);
  assert.ok((await upload("private.txt",direct)).ok,"Direct owner can upload");
  assert.equal(await (await download(direct)).text(),"fixture");
  const blockedRead=await download(access_token);
  assert.ok([400,403,404].includes(blockedRead.status),"Product token cannot read private bytes");
  const blockedWrite=await upload("blocked.txt",access_token);
  assert.ok([400,403].includes(blockedWrite.status),"Product token cannot create objects");
  assert.equal(fixtureQuery(`select count(*) from storage.objects where bucket_id='${bucket}';`),"1");
  assert.equal(await (await download(direct)).text(),"fixture");
  assert.ok((await storage("object/"+bucket,admin,"DELETE",JSON.stringify({prefixes:["private.txt"]}))).ok);
  assert.ok((await storage("bucket/"+bucket,admin,"DELETE")).ok);
  fixtureQuery("drop policy fixture_sso_write on storage.objects; drop policy fixture_sso_read on storage.objects;");
  console.log("PASS signed OAuth token denied private Storage read and write for the same owner");
  const [head,payload,sig]=id_token.split(".");
  const header=JSON.parse(Buffer.from(head,"base64url"));
  assert.equal(header.alg,"ES256");
  const jwks=await actualFetch(new URL("/auth/v1/.well-known/jwks.json",base),{redirect:"error",headers:{apikey:key}});
  const jwk=(await jwks.json()).keys.find(k=>k.kid===header.kid&&k.kty==="EC"&&k.crv==="P-256");
  assert.ok(jwk);
  assert.ok(verify("sha256",Buffer.from(head+"."+payload),{key:createPublicKey({key:jwk,format:"jwk"}),dsaEncoding:"ieee-p1363"},Buffer.from(sig,"base64url")));
  const claims=JSON.parse(Buffer.from(payload,"base64url"));
  assert.equal(claims.iss,base.origin+"/auth/v1");
  assert.equal(claims.sub,identity.id);assert.equal(claims.nonce,nonce);
  assert.equal(claims.aud,env.ACCOUNT_TEST_CLIENT_ID);
  assert.ok(claims.exp>Date.now()/1000);
  const replay=await exchange();
  assert.equal(replay.status,400,"Replayed code must produce a protocol rejection");
  assert.equal((await replay.json()).error,"invalid_grant");
  const manageGrant=(action,body)=>handleAccountSession(sessionRequest("/api/session/"+action,"POST",sessionCookie,body),env);
  const listed=await manageGrant("grants",{});
  assert.equal(listed.status,200,"List authorized products");
  const grants=(await listed.json()).grants;
  assert.equal(grants.length,1,"Expected pinned grant");
  assert.equal(grants[0].id,client.client_id);
  assert.ok(grants[0].scopes.includes("openid"));
  assert.equal((await manageGrant("revoke-grant",{id:randomUUID(),confirm:true})).status,400);
  const secondRedirect="https://second.example.invalid/login";
  const other=await register(secondRedirect);
  env.ACCOUNT_TEST_CLIENTS=JSON.stringify([
   {id:client.client_id,redirect:env.ACCOUNT_TEST_CLIENT_CALLBACK,email:true},
   {id:other.client_id,redirect:secondRedirect}
  ]);
  const secondProduct=productClient({local:true,issuer:base.origin+"/auth/v1",clientId:other.client_id,redirect:secondRedirect,
   transport:(url,init)=>{assert.equal(new URL(url).origin,base.origin);return actualFetch(url,{...init,headers:{apikey:key}});}});
  const start=await secondProduct.start();
  const nextGrant=await actualFetch(start.url,{redirect:"manual",headers:{apikey:key}});
  const secondId=new URL(nextGrant.headers.get("location")).searchParams.get("authorization_id");
  const inspectSecond=await manageGrant("consent",{authorizationId:secondId,action:"inspect"});
  assert.deepEqual((await inspectSecond.json()).scopes,["openid"]);
  const allow=await manageGrant("consent",{authorizationId:secondId,action:"approve",subject:identity.id});
  const secondParty=relyingParty(secondProduct,other.client_id);
  const {identity:otherIdentity,handle:secondHandle}=await secondParty.login((await allow.json()).url,async()=>start.transaction);
  assert.deepEqual(otherIdentity,{subject:identity.id,issuer:base.origin+"/auth/v1"});
  assert.equal((await (await manageGrant("grants",{})).json()).grants.length,2);
  assert.equal((await firstParty.authorize(firstHandle,"read")).status,200);
  assert.equal((await secondParty.authorize(firstHandle,"read")).status,401);
  assert.equal((await manageGrant("revoke-grant",{id:client.client_id,confirm:true})).status,200);
  assert.equal((await firstParty.authorize(firstHandle,"read")).status,401);
  assert.equal((await secondParty.authorize(secondHandle,"read")).status,200);
  assert.deepEqual((await (await manageGrant("grants",{})).json()).grants.map(g=>g.id),[other.client_id]);
  assert.equal((await manageGrant("revoke-grant",{id:other.client_id,confirm:true})).status,200);
  assert.equal((await secondParty.authorize(secondHandle,"read")).status,401);
  console.log("PASS two product SSO clients, same user, independent permissions and selective revocation");
  assert.equal((await (await manageGrant("grants",{})).json()).grants.length,0);
  console.log("PASS local client grant list, cross-client rejection and revocation");
  console.log("PASS local OAuth server consent, product email opt-in, S256 PKCE and code replay rejection");
  console.log("PASS signed OIDC ES256, JWKS, issuer, audience, subject, nonce and expiry");
 }
 const out=await handleAccountSession(sessionRequest("/api/session/logout","POST",sessionCookie,{}),env);
 assert.equal(out.status,200);
 assert.match(out.headers.get("set-cookie"),/Max-Age=0/);
 assert.equal((await handleAccountSession(sessionRequest("/api/session","GET",sessionCookie),env)).status,401);
 assert.ok(upstream>=4);
 console.log("PASS actual account Worker session lifecycle against disposable Supabase Auth: identity, opaque cookie, server-only storage and logout");
 // Recover only the unique synthetic identity created above. Read the test mail
 // using actualFetch, which is restricted to the already validated local mail origin.
 const startRecovery=await handleAccountSession(sessionRequest("/api/session/recover","POST","",{email:sample.email,captchaToken:"local-fixture-only"}),env);
 assert.equal(startRecovery.status,202);
 assert.equal(startRecovery.headers.has("set-cookie"),false);
 const code=await readOtp(sample.email,"VEYROST_FIXTURE_RECOVERY_CODE",actualFetch);
 const replacement="Fixture-"+randomUUID();
 const recovered=await handleAccountSession(sessionRequest("/api/session/reset","POST","",{email:sample.email,password:replacement,otp:code,captchaToken:"local-fixture-only"}),env);
 assert.equal(recovered.status,200,"Recovery through actual Worker and Auth succeeds");
 assert.equal((await recovered.json()).passwordChanged,true);
 assert.equal(recovered.headers.has("set-cookie"),false);
 const replay=await handleAccountSession(sessionRequest("/api/session/reset","POST","",{
  email:sample.email,password:"Fixture-"+randomUUID(),otp:code,captchaToken:"local-fixture-only"
 }),env);
 assert.equal(replay.status,400,"Used recovery OTP is rejected");

 const old=await handleAccountSession(sessionRequest("/api/session/login","POST","",{...sample,captchaToken:"local-fixture-only"}),env);
 assert.equal(old.status,401,"Old password is rejected");
 const next=await handleAccountSession(sessionRequest("/api/session/login","POST","",{email:sample.email,password:replacement,captchaToken:"local-fixture-only"}),env);
 assert.equal(next.status,200,"New password is accepted");
 assert.equal((await next.json()).user.id,identity.id,"Recovery preserves identity");
 const nextCookie=next.headers.get("set-cookie").split(";")[0];
 env.ACCOUNT_TEST_MFA="true";
 const post=(action,cookie,body)=>handleAccountSession(sessionRequest("/api/session/"+action,"POST",cookie,body),env);
 const enrolled=await post("enroll",nextCookie,{});
 assert.equal(enrolled.status,200,"Local TOTP enrollment");
 const {id,secret}=await enrolled.json();
 // RFC 6238, only for this freshly created disposable fixture.
 const bits=Array.from(secret,c=>"ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c).toString(2).padStart(5,"0")).join("");
 const seed=Buffer.from(bits.match(/.{8}/g).map(b=>parseInt(b,2)));
 function totp(material=seed){
  const counter=Buffer.alloc(8);counter.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));
  const mac=createHmac("sha1",material).update(counter).digest();
  return String((mac.readUInt32BE(mac[19]&15)&0x7fffffff)%1000000).padStart(6,"0");
 }
 const active=await post("activate",nextCookie,{id,confirm:true,mfaCode:totp()});
 assert.equal(active.status,200,"TOTP activation and AAL2");
 assert.equal((await post("devices",nextCookie,{})).status,401);
 const credentials={email:sample.email,password:replacement,captchaToken:"local-fixture-only"};
 assert.equal((await post("login","",credentials)).status,403);
 await new Promise(resolve=>setTimeout(resolve,31000-Date.now()%30000));
 const elevated=await post("login","",{...credentials,mfaCode:totp()});
 assert.equal(elevated.status,200,"TOTP sign-in");
 assert.equal((await elevated.json()).user.id,identity.id);
 const elevatedCookie=elevated.headers.get("set-cookie").split(";")[0];
 const unelevated=await request('/token?grant_type=password','POST',{email:sample.email,password:replacement});
 assert.equal(unelevated.status,200);
 const limited=await proxyHealth(unelevated.result.access_token);
 assert.equal(limited.status,403,'Proxy must honor current MFA enrollment');
 assert.deepEqual(await limited.json(),{error:'additional_verification_required'});
 assert.equal((await proxyHealth(await fixtureAccessToken(elevatedCookie))).status,200,'Real AAL2 session reaches proxy health');
 assert.ok((await directAuthFetch(new URL('/auth/v1/logout?scope=local',base),{
  method:'POST',headers:{apikey:key,authorization:'Bearer '+unelevated.result.access_token},redirect:'error',signal:AbortSignal.timeout(10000)})).ok);
 console.log('PASS proxy current MFA enrollment rejects AAL1 and accepts actual AAL2');
 // Full pair on a separate networkless PostgreSQL 17 instance. The local
 // provider is mapped to the same reserved HTTPS fixture as the Account Worker.
 {
  const {studioPair}=await import('./studio-account-pair.mjs');
  const {buildStandalonePlan}=await import('./studio-standalone-postgres-plan.mjs');
  const {createRequire}=await import('node:module');
  const {Pool}=createRequire(import.meta.url)('pg');
  const host=process.env.STUDIO_FIXTURE_SOCKET;
  assert.ok(host&&host.startsWith(process.env.RUNNER_TEMP+'/studio-fixture.')&&!host.includes('..'));
  const fixture={host,port:5432,database:'studio_fixture',max:2};
  const admin=new Pool({...fixture,user:'postgres'});
  const pool=new Pool({...fixture,user:'studio_repo_runtime_test'});
  const writer=new Pool({...fixture,user:'studio_identity_login_test'});
  const previous=env.ACCOUNT_TEST_CLIENTS;
  try{
   assert.ok((await admin.query("select inet_server_addr() is null and current_database()='studio_fixture' as ok")).rows[0].ok);
   await admin.query(buildStandalonePlan('studio_fixture'));
   await admin.query(await readFile(new URL('../studio/identity-enrollment.sql',import.meta.url),'utf8'));
   await admin.query('create role studio_repo_runtime_test login noinherit in role studio_repo_runtime; create role studio_identity_login_test login noinherit in role studio_identity_writer');
   await admin.query('insert into studio_identity_private.authority(issuer) values ($1)',[fixtureOrigin+'/auth/v1']);
   const second={email:'studio-'+randomUUID()+'@example.invalid',password:'Fixture-'+randomUUID()};
   assert.equal((await request('/signup','POST',second)).status,200);
   const confirm=await request('/verify','POST',{type:'signup',email:second.email,token:await readOtp(second.email,'VEYROST_FIXTURE_CONFIRMATION_CODE',actualFetch)});
   assert.equal(confirm.status,200);
   const secondId=confirm.result.user.id;
   const secondLogin=async extra=>post('login','',{...second,captchaToken:'local-fixture-only',...extra});
   const firstLogin=await secondLogin({});
   assert.equal(firstLogin.status,200);
   const handle=firstLogin.headers.get('set-cookie').split(';')[0];
   const factor=await post('enroll',handle,{});
   assert.equal(factor.status,200);
   const info=await factor.json();
   const binary=Array.from(info.secret,c=>'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5,'0')).join('');
   const secondSeed=Buffer.from(binary.match(/.{8}/g).map(b=>parseInt(b,2)));
   assert.equal((await post('activate',handle,{id:info.id,confirm:true,mfaCode:totp(secondSeed)})).status,200);
   await new Promise(resolve=>setTimeout(resolve,31000-Date.now()%30000));
   const login=await secondLogin({mfaCode:totp(secondSeed)});
   assert.equal(login.status,200);
   const cookies=new Map([[identity.id,elevatedCookie],[secondId,login.headers.get('set-cookie').split(';')[0]]]);
   const redirect='https://studio.veyrost.com/auth/callback';
   const registration=await actualFetch(new URL('/auth/v1/admin/oauth/clients',base),{
    method:'POST',redirect:'error',headers:adminHeaders,body:JSON.stringify({client_name:'Studio fixture',
     redirect_uris:[redirect],grant_types:['authorization_code'],client_type:'public',token_endpoint_auth_method:'none'})});
   assert.equal(registration.status,201);
   const clientId=(await registration.json()).client_id;
   env.ACCOUNT_TEST_CLIENTS=JSON.stringify([{id:clientId,redirect}]);
   const account=studioAccountBinding(env);
   const transport=(url,init)=>{
    assert.equal(new URL(url).origin,base.origin);
    return actualFetch(url,{...init,headers:{apikey:key}});
   };
   async function approve(url,subject){
    const auth=await transport(url,{redirect:'manual'});
    const authorizationId=new URL(auth.headers.get('location')).searchParams.get('authorization_id');
    const consent=await post('consent',cookies.get(subject),{authorizationId,subject,action:'approve'});
    assert.equal(consent.status,200,'Studio AAL2 approval');
    return (await consent.json()).url;
   }
   async function revoke(service,subject){
    env['PRODUCT_'+clientId.replaceAll('-','').toUpperCase()]={fetch:(url,init)=>service.fetch(new Request(url,init))};
    assert.equal((await post('revoke-grant',cookies.get(subject),{id:clientId,confirm:true})).status,200);
   }
   await studioPair({issuer:base.origin+'/auth/v1',clientId,account,transport,owners:[...cookies.keys()],approve,revoke,pool,writer,
    fixtureIssuer:fixtureOrigin+'/auth/v1'});
   assert.equal((await admin.query('select count(*)::int as n from studio_identity_private.subjects')).rows[0].n,2);
   if(process.env.STUDIO_AUTH_PAIR_FIXTURE||process.env.STUDIO_AUTH_PAIR_PORT){
    const {studioTeamAccountPair}=await import('./studio-team-account-pair.mjs');
    // Use a distinct client so consent and revocation from the snapshot/Git
    // fixture cannot be carried into the new HTTPS onboarding fixture.
    const teamRegistration=await actualFetch(new URL('/auth/v1/admin/oauth/clients',base),{
     method:'POST',redirect:'error',headers:adminHeaders,body:JSON.stringify({client_name:'Studio team fixture',
      redirect_uris:[redirect],grant_types:['authorization_code'],client_type:'public',token_endpoint_auth_method:'none'})});
    assert.equal(teamRegistration.status,201);
    const teamClient=(await teamRegistration.json()).client_id;
    env.ACCOUNT_TEST_CLIENTS=JSON.stringify([{id:teamClient,redirect}]);
    await studioTeamAccountPair({root:process.env.STUDIO_AUTH_PAIR_FIXTURE,port:process.env.STUDIO_AUTH_PAIR_PORT,
     issuer:base.origin+'/auth/v1',fixtureIssuer:fixtureOrigin+'/auth/v1',clientId:teamClient,account,transport,
     owners:[...cookies.keys()],approve,async revoke(service,subject){
      const binding='PRODUCT_'+teamClient.replaceAll('-','').toUpperCase();
      env[binding]={fetch:(url,init)=>service.fetch(new Request(url,init))};
      try{
       assert.equal((await post('revoke-grant',cookies.get(subject),{id:teamClient,confirm:true})).status,200);
       assert.equal((await post('devices',cookies.get(subject),{})).status,200,'Corporate Account remains available');
      }finally{delete env[binding];}
     }});
   }
  }finally{
   env.ACCOUNT_TEST_CLIENTS=previous;
   await Promise.all([admin.end(),pool.end(),writer.end()]);
  }
 }
 assert.equal((await post("remove",elevatedCookie,{id,confirm:true})).status,400,"Removing verified TOTP requires fresh proof");
 await new Promise(resolve=>setTimeout(resolve,31000-Date.now()%30000));
 {
  // The earlier reset and TOTP checks have crossed the real email resend
  // interval. Use a new code delivered to this disposable mail catcher.
  const emailProofStart=await post("recover","",{email:sample.email,captchaToken:"local-fixture-only"});
  assert.equal(emailProofStart.status,202);
  const otp=await readOtp(sample.email,"VEYROST_FIXTURE_RECOVERY_CODE",actualFetch);
  let provisionalSession=null,closed=false;
  const localRecoveryAuth=async(path,{method="GET",token,body}={})=>{
   assert.ok(["/verify","/user","/logout?scope=local"].includes(path));
   const headers={apikey:key,"content-type":"application/json"};if(token)headers.authorization="Bearer "+token;
   const response=await actualFetch(new URL("/auth/v1"+path,base),{method,headers,body:body===undefined?undefined:JSON.stringify(body),redirect:"error",signal:AbortSignal.timeout(8000)});
   if(path==="/verify"&&response.ok){
    const issued=await response.clone().json();
    provisionalSession=JSON.parse(Buffer.from(issued.access_token.split(".")[1],"base64url").toString()).session_id;
    assert.match(provisionalSession,/^[a-f0-9-]{36}$/);
   }
   return response;
  };
  const input={email:sample.email,otp,captchaToken:"local-fixture-only"};
  const proof=await consumeRecoveryProof(base.origin,input,localRecoveryAuth,async token=>{
   closed=(await localRecoveryAuth("/logout?scope=local",{method:"POST",token})).ok;return closed;
  });
  assert.ok(proof.authority,"Actual recovery email proof is accepted only for request intake");
  assert.equal(proof.authority.subject,identity.id);assert.equal(closed,true);
  assert.equal(fixtureQuery("SELECT count(*) FROM auth.sessions WHERE id='"+provisionalSession+"'::uuid;"),"0","Temporary provider session was actually removed before ledger");
  const db=new DatabaseSync(":memory:");db.exec("PRAGMA foreign_keys=ON");
  try{
   const storage={sql:{exec:(query,...args)=>db.prepare(query).all(...args)},transactionSync:fn=>{db.exec("BEGIN IMMEDIATE");try{const value=fn();db.exec("COMMIT");return value;}catch(error){db.exec("ROLLBACK");throw error;}}};
   const ledger=new AccountRecoveryLedger({storage,blockConcurrencyWhile:fn=>fn()});
   const recorded=await ledger.fetch(new Request("https://recovery.internal/dispatch",{method:"POST",body:JSON.stringify({authority:proof.authority,input:{operation:"create",confirmation:"REQUEST REVIEW",idempotencyKey:randomUUID()}})}));
   assert.equal(recorded.status,200);const receipt=await recorded.json();assert.equal(receipt.request.status,"pending_review");
   assert.equal(receipt.scope,"registered_email_request_only");assert.equal(receipt.execution,"private_review_required");assert.equal(recorded.headers.has("set-cookie"),false);
   assert.equal(db.prepare("SELECT count(*) n FROM recovery_events").get().n,1);
  }finally{db.close();}
  const replay=await consumeRecoveryProof(base.origin,input,localRecoveryAuth,async()=>{throw Error("No token can issue from consumed OTP");});
  assert.deepEqual(replay,{status:400,error:"invalid_code"});
  const stillMfa=await post("login","",credentials);
  assert.equal(stillMfa.status,403);assert.equal((await stillMfa.json()).error,"mfa_code_required");
  assert.equal(stillMfa.headers.has("set-cookie"),false);
  assert.equal(fixtureQuery("SELECT count(*) FROM auth.mfa_factors WHERE id='"+id+"'::uuid AND user_id='"+identity.id+"'::uuid AND status='verified';"),"1","Enrolled authenticator remains unchanged");
  console.log("PASS lost-factor intake: actual disposable email OTP, same verified identity, confirmed provisional-session removal, private SQLite pending request, OTP replay denial and unchanged mandatory TOTP");
 }
 assert.equal((await post("remove",elevatedCookie,{id,confirm:true,mfaCode:totp()})).status,200);
 assert.equal((await post("devices",elevatedCookie,{})).status,401);
 console.log("PASS local TOTP enrollment, activation, required second factor, elevated login and removal");
 {
  const initial=await post("login","",credentials);
  assert.equal(initial.status,200);
  const current=initial.headers.get("set-cookie").split(";")[0];
  const profile=await post("profile",current,{name:"Synthetic Member",role:"admin"});
  assert.equal(profile.status,200,"Profile update");
  assert.equal((await (await post("profile",current,{})).json()).name,"Synthetic Member");
  const exported=await post("export",current,{confirm:true});
  assert.equal(exported.status,200);
  assert.deepEqual(await exported.json(),{id:identity.id,email:identity.email,name:"Synthetic Member"});
  console.log("PASS isolated profile export with only three permitted fields");
  const change={password:"Changed-"+randomUUID(),captchaToken:"local-fixture-only",currentPassword:sample.password};
  assert.equal((await post("password",current,change)).status,403);
  change.currentPassword=credentials.password;
  const updated=await post("password",current,change);
  assert.equal(updated.status,200,"Reauthenticated password update");
  assert.equal((await updated.json()).passwordChanged,true);
  assert.equal((await post("devices",current,{})).status,401);
  assert.equal((await post("login","",credentials)).status,401);
  credentials.password=change.password;
  console.log("PASS isolated profile and password update, old password and cookie invalidated");
  const last=await post("login","",credentials);
  assert.equal(last.status,200);
  const stale=last.headers.get("set-cookie").split(";")[0];
  const readOld=sessionRequest("/api/session","GET",stale);
  assert.equal((await handleAccountSession(readOld,{...env,ACCOUNT_SERVER_PILOT:"false"})).status,404);
  assert.equal((await post("devices",stale,{})).status,200,"Candidate cookie live before switch");
  for(const prior of [fallback,legacy]){
  objects.clear();
  const restored={...env,ACCOUNT_SESSIONS:{idFromName:key=>key,get:key=>{
   if(!objects.has(key)){
    const map=new Map();
    const storage={get:k=>map.get(k),put:(k,v)=>map.set(k,v),deleteAll:()=>map.clear(),setAlarm:()=>{},transaction:fn=>fn(storage)};
    objects.set(key,new prior.AccountPilotSession({storage},restored));
   }
   return {fetch:(url,init)=>objects.get(key).fetch(new Request(url,init))};
  }}};
  // Exercise the pinned predecessor on its own origin, without a live redirect.
  const priorRequest=(path,method,cookie,body)=>sessionRequest(path,method,cookie,body,prior===legacy?"https://accounts.veyrost.com":accountOrigin);
  if(prior===legacy)assert.equal((await prior.handleAccountSession(readOld,restored)).status,404);
  assert.equal((await prior.handleAccountSession(priorRequest("/api/session","GET",stale),restored)).status,401);
  const previous=await prior.handleAccountSession(priorRequest("/api/session/login","POST","",credentials),restored);
  assert.equal(previous.status,200);
  assert.equal((await previous.json()).user.id,identity.id);
  const restoredCookie=previous.headers.get("set-cookie").split(";")[0];
  assert.equal((await prior.handleAccountSession(priorRequest("/api/session/logout","POST",restoredCookie,{}),restored)).status,200);
  if(prior===fallback)console.log("PASS same-host fallback preserves UUID and rejects stale session");
  }
  console.log("PASS rollback to previous Worker with fresh storage, stale cookie rejected, new password and same UUID");
 }
 console.log("PASS actual Worker recovery: isolated OTP, password replacement, old-password rejection, preserved identity and logout");
}finally{globalThis.fetch=actualFetch;}
