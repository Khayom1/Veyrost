// Integration against the CLI's disposable Auth service, never a hosted project.
// This checks actual upstream settings and the unconfirmed-account boundary.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {randomUUID} from "node:crypto";
import {handleAccountSession,AccountPilotSession,SESSION_COOKIE} from "../hosting/account-server-session.mjs";
const config=JSON.parse(await readFile(process.argv[2],"utf8"));
const base=new URL(config.API_URL);
assert.ok(["127.0.0.1","localhost"].includes(base.hostname)&&base.protocol==="http:"&&base.port==="54321","Refusing non-local Auth service");
const key=config.PUBLISHABLE_KEY||config.ANON_KEY;
assert.equal(typeof key,"string");
assert.ok(key.length>0);
async function request(path,method="GET",data){
 const url=new URL("/auth/v1"+path,base);
 const response=await fetch(url,{method,headers:{apikey:key,"Content-Type":"application/json"},body:data===undefined?undefined:JSON.stringify(data),redirect:"error",signal:AbortSignal.timeout(10000)});
 let result;try{result=await response.json();}catch{result=null;}
 return {status:response.status,result};
}
const settings=await request("/settings");
assert.equal(settings.status,200,"local Auth settings");
assert.equal(settings.result.external.email,true,"local email provider is enabled");
assert.equal(settings.result.external.google??false,false);
assert.equal(settings.result.external.github??false,false);
const sample={email:"account-test-"+randomUUID()+"@example.invalid",password:"Fixture-"+randomUUID()};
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
const deadline=Date.now()+15000;
let confirmation;
while(Date.now()<deadline){
 const url=new URL("/view/latest.html",mail);
 url.searchParams.set("query","to:"+sample.email);
 const message=await fetch(url,{redirect:"error",signal:AbortSignal.timeout(5000)});
 if(message.ok){
  const html=await message.text();
  const links=[...html.matchAll(/href=["']([^"']+)["']/gi)];
  for(const [,href] of links){
   try{
    const candidate=new URL(href.replaceAll("&amp;","&"));
    if(candidate.origin===base.origin&&candidate.pathname==="/auth/v1/verify"&&["signup","email"].includes(candidate.searchParams.get("type"))){confirmation=candidate;break;}
   }catch{}
  }
  if(confirmation)break;
 }
 await new Promise(resolve=>setTimeout(resolve,400));
}
assert.ok(confirmation,"Synthetic signup confirmation mail arrived");
const confirmed=await fetch(confirmation,{redirect:"manual",signal:AbortSignal.timeout(10000)});
assert.ok(confirmed.status>=200&&confirmed.status<400,"Local confirmation accepted");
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
const accountOrigin="https://accounts.veyrost.com";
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
const sessionRequest=(path,method="GET",cookie="",body)=>new Request(accountOrigin+path,{method,headers:{Origin:accountOrigin,Cookie:cookie,"Content-Type":"application/json"},body:body===undefined?undefined:JSON.stringify(body)});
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
 const read=await handleAccountSession(sessionRequest("/api/session","GET",sessionCookie),env);
 assert.equal(read.status,200);
 assert.equal((await read.json()).user.id,identity.id);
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
 const deadline=Date.now()+20000;
 let code;
 while(Date.now()<deadline){
  const url=new URL("/view/latest.html",mail);
  url.searchParams.set("query","to:"+sample.email+" subject:Isolated recovery fixture");
  const message=await actualFetch(url,{redirect:"error",signal:AbortSignal.timeout(5000)});
  if(message.ok){
   const html=await message.text();
   code=html.match(/VEYROST_FIXTURE_RECOVERY_CODE:\s*([0-9]{8})(?![0-9])/)?.[1];
   if(code)break;
  }
  await new Promise(resolve=>setTimeout(resolve,400));
 }
 assert.ok(code,"Isolated recovery OTP arrived");
 const replacement="Fixture-"+randomUUID();
 const recovered=await handleAccountSession(sessionRequest("/api/session/reset","POST","",{email:sample.email,password:replacement,otp:code,captchaToken:"local-fixture-only"}),env);
 assert.equal(recovered.status,200,"Recovery through actual Worker and Auth succeeds");
 assert.equal((await recovered.json()).passwordChanged,true);
 assert.equal(recovered.headers.has("set-cookie"),false);
 const old=await handleAccountSession(sessionRequest("/api/session/login","POST","",{...sample,captchaToken:"local-fixture-only"}),env);
 assert.equal(old.status,401,"Old password is rejected");
 const next=await handleAccountSession(sessionRequest("/api/session/login","POST","",{email:sample.email,password:replacement,captchaToken:"local-fixture-only"}),env);
 assert.equal(next.status,200,"New password is accepted");
 assert.equal((await next.json()).user.id,identity.id,"Recovery preserves identity");
 const nextCookie=next.headers.get("set-cookie").split(";")[0];
 assert.equal((await handleAccountSession(sessionRequest("/api/session/logout","POST",nextCookie,{}),env)).status,200);
 console.log("PASS actual Worker recovery: isolated OTP, password replacement, old-password rejection, preserved identity and logout");
}finally{globalThis.fetch=actualFetch;}
