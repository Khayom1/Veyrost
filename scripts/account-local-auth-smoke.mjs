// Integration against the CLI's disposable Auth service, never a hosted project.
// This checks actual upstream settings and the unconfirmed-account boundary.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {randomUUID} from "node:crypto";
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

