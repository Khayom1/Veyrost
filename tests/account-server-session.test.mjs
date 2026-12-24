import test from "node:test";
import assert from "node:assert/strict";
import {boundedSession,handleAccountSession,AccountPilotSession,SESSION_COOKIE} from "../hosting/account-server-session.mjs";
const origin="https://account.veyrost.com";
function fixture(){
 const objects=new Map();const env={ACCOUNT_SERVER_PILOT:"true",ACCOUNT_TEST_AUTH_ORIGIN:"https://abcdefghijklmnopqrst.supabase.co",ACCOUNT_TEST_PUBLISHABLE_KEY:"sb_publishable_fixture",ACCOUNT_SESSIONS:{idFromName:n=>n,get:n=>{if(!objects.has(n)){const values=new Map();const storage={get:async k=>values.get(k),put:async(k,v)=>values.set(k,v),setAlarm:async()=>{},deleteAll:async()=>values.clear(),transaction:async fn=>fn(storage)};objects.set(n,new AccountPilotSession({storage},env));}return {fetch:(url,init)=>objects.get(n).fetch(new Request(url,init))};}}};
 return {env,objects};
}
function request(path,method="GET",cookie="",body,from=origin){return new Request(origin+path,{method,headers:{Origin:from,Cookie:cookie,"Content-Type":"application/json"},body:body===undefined?undefined:JSON.stringify(body)});}
const login={email:"a@example.invalid",password:"fixture-password",captchaToken:"fixture-captcha"};
test("server pilot fails closed on production and rejects cross-origin login",async()=>{const {env}=fixture();for(const e of [{...env,ACCOUNT_SERVER_PILOT:"false"},{...env,ACCOUNT_TEST_AUTH_ORIGIN:"https://ausqyjwouxfkbnzbyogf.supabase.co"}])assert.equal((await handleAccountSession(request("/api/session/login","POST","",login),e)).status,404);assert.equal((await handleAccountSession(request("/api/session/login","POST","",login,"https://studio.veyrost.com"),env)).status,403);assert.equal((await handleAccountSession(request("/api/session/login","POST","",{...login,captchaToken:""}),env)).status,400);});
test("server-only session never returns tokens and local logout removes access",async t=>{
 const {env}=fixture();let user={id:"test-id",email:"a@example.invalid",email_confirmed_at:"2026-12-12",factors:[]};let revoked=0;let unavailable=false;
 t.mock.method(globalThis,"fetch",async(url,init)=>{assert.ok(url.startsWith(env.ACCOUNT_TEST_AUTH_ORIGIN+"/auth/v1/"));if(url.includes("/token?")){const body=JSON.parse(init.body);assert.equal(body.gotrue_meta_security.captcha_token,"fixture-captcha");return Response.json({access_token:"private-access-fixture",refresh_token:"private-refresh-fixture",expires_in:3600});}assert.equal(init.headers.get("Authorization"),"Bearer private-access-fixture");if(url.endsWith("/user"))return Response.json(user);if(url.endsWith("/logout?scope=local")){revoked++;return new Response(null,{status:unavailable?503:204});}throw Error("unexpected call");});
 const result=await handleAccountSession(request("/api/session/login","POST","",login),env);
 assert.equal(result.status,200);const cookie=result.headers.get("set-cookie");assert.match(cookie,/^__Host-veyrost-account=[a-f0-9]{64}; Path=\/; Max-Age=600; Secure; HttpOnly; SameSite=Lax$/);assert.doesNotMatch(cookie,/Domain=/i);const handle=cookie.split(";")[0];const body=await result.text();assert.doesNotMatch(body,/private-access|private-refresh/);assert.match(body,/authenticated/);
 assert.equal((await handleAccountSession(request("/api/session","GET",handle),env)).status,200);
 assert.equal((await handleAccountSession(request("/api/session/login","POST",handle,login),env)).status,409);
 assert.equal((await handleAccountSession(request("/api/session","GET",handle+"; "+handle),env)).status,401);
 unavailable=true;assert.equal((await handleAccountSession(request("/api/session/logout","POST",handle),env)).status,503);assert.equal((await handleAccountSession(request("/api/session","GET",handle),env)).status,401);
 unavailable=false;const logout=await handleAccountSession(request("/api/session/logout","POST",handle),env);assert.equal(logout.status,200);assert.match(logout.headers.get("set-cookie"),/Max-Age=0/);assert.equal((await handleAccountSession(request("/api/session","GET",handle),env)).status,401);assert.equal(revoked,2);
 user={...user,factors:[{status:"verified"}]};const mfa=await handleAccountSession(request("/api/session/login","POST","",login),env);assert.equal(mfa.status,403);assert.equal(mfa.headers.has("set-cookie"),false);assert.equal(revoked,3);
});

test("self logout blocks access and refresh after a network failure and retains a scoped retry",async t=>{
 const {env}=fixture();env.ACCOUNT_TEST_REFRESH="true";
 const handle="e".repeat(64),cookie=SESSION_COOKIE+"="+handle,now=Date.now();
 const obj=env.ACCOUNT_SESSIONS.get(handle);
 await obj.fetch("https://internal/create",{method:"POST",body:JSON.stringify({
  createdAt:now,userId:"fixture-logout-owner",accessToken:"fixture-current-access",refreshToken:"fixture-current-refresh",
  expiresAt:now+30000,absoluteExpiresAt:now+3600000
 })});
 let unavailable=true,revoked=0,unexpected=0;
 t.mock.method(globalThis,"fetch",async(url,init)=>{
  if(url.endsWith("/logout?scope=local")){
   revoked++;assert.equal(init.headers.get("Authorization"),"Bearer fixture-current-access");
   if(unavailable)throw Error("fixture network unavailable");
   return new Response(null,{status:204});
  }
  unexpected++;throw Error("pending logout must not authorize or refresh");
 });
 const send=action=>handleAccountSession(request("/api/session/"+action,"POST",cookie,{}),env);
 const failed=await send("logout");
 assert.equal(failed.status,503);
 assert.equal(failed.headers.has("Set-Cookie"),false);
 assert.deepEqual(await failed.json(),{error:"unavailable"});
 const pending=await (await obj.fetch("https://internal/read")).json();
 assert.equal(pending.revocationPending,true);
 assert.equal("refreshToken" in pending,false);
 assert.equal((await handleAccountSession(request("/api/session","GET",cookie),env)).status,401);
 assert.equal((await send("refresh")).status,401);
 assert.equal((await send("devices")).status,401);
 assert.equal(unexpected,0);
 unavailable=false;
 const retried=await send("logout");
 assert.equal(retried.status,200);
 assert.match(retried.headers.get("Set-Cookie"),/Max-Age=0/);
 assert.equal(revoked,2);
 assert.equal((await obj.fetch("https://internal/read")).status,404);
});

for(const order of ["refresh-first","logout-first"])test("self logout serializes with refresh: "+order,async t=>{
 const {env}=fixture();env.ACCOUNT_TEST_REFRESH="true";
 const handle="f".repeat(64),cookie=SESSION_COOKIE+"="+handle,now=Date.now();
 await env.ACCOUNT_SESSIONS.get(handle).fetch("https://internal/create",{method:"POST",body:JSON.stringify({
  createdAt:now,userId:"fixture-racing-owner",accessToken:"fixture-original-access",refreshToken:"fixture-original-refresh",
  expiresAt:now+30000,absoluteExpiresAt:now+3600000
 })});
 let started,resume;
 const entered=new Promise(resolve=>{started=resolve});
 const held=new Promise(resolve=>{resume=resolve});
 const revoked=[];let rotations=0;
 t.mock.method(globalThis,"fetch",async(url,init)=>{
  if(url.endsWith("/token?grant_type=refresh_token")){
   rotations++;
   if(order==="refresh-first"){started();await held;}
   return Response.json({access_token:"fixture-rotated-access",refresh_token:"fixture-rotated-refresh",expires_in:3600});
  }
  if(url.endsWith("/user"))return Response.json({id:"fixture-racing-owner",email:login.email,email_confirmed_at:"2026-12-12"});
  if(url.endsWith("/logout?scope=local")){
   revoked.push(init.headers.get("Authorization"));
   if(order==="logout-first"){started();await held;}
   return new Response(null,{status:503});
  }
  throw Error("unexpected fixture route");
 });
 const send=action=>handleAccountSession(request("/api/session/"+action,"POST",cookie,{}),env);
 const first=send(order==="refresh-first"?"refresh":"logout");
 await entered;
 const second=send(order==="refresh-first"?"logout":"refresh");
 resume();
 const result=await Promise.all([first,second]);
 assert.deepEqual(result.map(r=>r.status),order==="refresh-first"?[200,503]:[503,401]);
 assert.equal(rotations,order==="refresh-first"?1:0);
 assert.deepEqual(revoked,["Bearer "+(order==="refresh-first"?"fixture-rotated-access":"fixture-original-access")]);
 assert.equal((await handleAccountSession(request("/api/session","GET",cookie),env)).status,401);
 assert.equal((await send("refresh")).status,401);
 assert.equal(rotations,order==="refresh-first"?1:0);
});

test("existing TOTP factors require an Auth-issued and server-verified aal2 session",async t=>{
 const {env}=fixture(),factor="11111111-1111-1111-1111-111111111111",challenge="22222222-2222-2222-2222-222222222222";
 const user={id:"test-id",email:"a@example.invalid",email_confirmed_at:"2026-12-12",factors:[{id:factor,status:"verified",factor_type:"totp"}]};
 const jwt=aal=>"fixture."+Buffer.from(JSON.stringify({aal,sub:user.id,exp:Math.floor(Date.now()/1000)+3600})).toString("base64url")+".fixture";
 let calls=0,forceAal1=false,revoked=0;
 t.mock.method(globalThis,"fetch",async(url,init)=>{
  if(url.includes("/token?"))return Response.json({access_token:"first-factor-token",expires_in:3600});
  if(url.endsWith("/user"))return Response.json(user);
  if(url.endsWith("/logout?scope=local")){revoked++;return new Response(null,{status:204});}
  if(url.endsWith("/factors/"+factor+"/challenge")){calls++;return Response.json({id:challenge});}
  if(url.endsWith("/factors/"+factor+"/verify")){const data=JSON.parse(init.body);assert.equal(data.challenge_id,challenge);if(data.code!=="123456")return Response.json({},{status:422});return Response.json({access_token:jwt(forceAal1?"aal1":"aal2"),expires_in:3600});}
  throw Error("unexpected route");
 });
 const missing=await handleAccountSession(request("/api/session/login","POST","",login),env);
 assert.equal(missing.status,403);assert.equal((await missing.json()).error,"mfa_code_required");assert.equal(missing.headers.has("set-cookie"),false);assert.equal(calls,0);
 const bad=await handleAccountSession(request("/api/session/login","POST","",{...login,mfaCode:"000000"}),env);assert.equal(bad.status,403);assert.equal((await bad.json()).error,"mfa_invalid");assert.equal(bad.headers.has("set-cookie"),false);
 forceAal1=true;const lower=await handleAccountSession(request("/api/session/login","POST","",{...login,mfaCode:"123456"}),env);assert.equal(lower.status,503);assert.equal(lower.headers.has("set-cookie"),false);
 forceAal1=false;const success=await handleAccountSession(request("/api/session/login","POST","",{...login,mfaCode:"123456"}),env);assert.equal(success.status,200);const handle=success.headers.get("set-cookie").split(";")[0];assert.doesNotMatch(await success.text(),/fixture\./);assert.equal((await handleAccountSession(request("/api/session","GET",handle),env)).status,200);assert.equal(revoked,3);
});

test("email lifecycle is separately gated, neutral, and never issues an account cookie",async t=>{
 const {env}=fixture();const emailEnv={...env,ACCOUNT_TEST_EMAIL_OPS:"true"};let calls=[],duplicate=false,verifiedType=null,mfa=false;
 t.mock.method(globalThis,"fetch",async(url,init)=>{
  const u=new URL(url),data=init.body?JSON.parse(init.body):null;calls.push({path:u.pathname,method:init.method});
  if(["/auth/v1/signup","/auth/v1/recover"].includes(u.pathname)&&data.gotrue_meta_security.captcha_token==="invalid-fixture"){
   return Response.json({error_code:"captcha_failed",msg:"upstream diagnostic"},{status:400});
  }
  if(u.pathname==="/auth/v1/signup"){assert.equal(data.gotrue_meta_security.captcha_token,"fixture-captcha");assert.equal(u.searchParams.get("redirect_to"),origin+"/account");return Response.json(duplicate?{code:"user_already_exists"}:{id:"fixture"},{status:duplicate?422:200});}
  if(u.pathname==="/auth/v1/recover")return Response.json({});
  if(u.pathname==="/auth/v1/verify"){verifiedType=data.type;return data.token==="12345678"?Response.json({access_token:"fixture-private-otp"}):Response.json({},{status:400});}
  if(u.pathname==="/auth/v1/user"&&init.method==="PUT"){assert.equal(verifiedType,"recovery");assert.equal(data.password,login.password);return Response.json({id:"fixture"});}
  if(u.pathname==="/auth/v1/user")return Response.json({id:"fixture",email:login.email,email_confirmed_at:"2026-12-12",factors:mfa?[{id:"11111111-1111-1111-1111-111111111111",status:"verified",factor_type:"totp"}]:[]});
  if(u.pathname==="/auth/v1/logout")return new Response(null,{status:204});
  throw Error("unexpected route");
 });
 const send=(path,body=login,e=emailEnv)=>handleAccountSession(request("/api/session/"+path,"POST","",body),e);
 assert.equal((await send("signup",login,env)).status,404);assert.equal(calls.length,0);
 assert.equal((await send("signup",{...login,password:"short"})).status,400);assert.equal(calls.length,0);
 const first=await send("signup");duplicate=true;const second=await send("signup");assert.equal(first.status,202);assert.equal(second.status,202);assert.deepEqual(await first.json(),await second.json());assert.equal(first.headers.has("set-cookie"),false);
 assert.equal((await send("recover")).status,202);
 for(const path of ["signup","recover"]){
  const denied=await send(path,{...login,captchaToken:"invalid-fixture"});
  assert.equal(denied.status,403);
  assert.deepEqual(await denied.json(),{error:"captcha"});
  assert.equal(denied.headers.has("set-cookie"),false);
 }
 const bad=await send("confirm",{...login,otp:"00000000"});assert.equal(bad.status,400);
 const ok=await send("confirm",{...login,otp:"12345678"});assert.equal(ok.status,200);assert.deepEqual(await ok.json(),{confirmed:true});assert.equal(ok.headers.has("set-cookie"),false);assert.equal(verifiedType,"signup");
 mfa=true;const blocked=await send("reset",{...login,otp:"12345678"});assert.equal(blocked.status,403);assert.equal((await blocked.json()).error,"recovery_mfa_retry");assert.equal(calls.filter(x=>x.method==="PUT").length,0);
 mfa=false;const changed=await send("reset",{...login,otp:"12345678"});assert.equal(changed.status,200);assert.deepEqual(await changed.json(),{passwordChanged:true,sessionsRevoked:true});assert.equal(changed.headers.has("set-cookie"),false);assert.equal(calls.filter(x=>x.method==="PUT").length,1);
});

test("expired pilot session is removed instead of returning identity",async t=>{
 const {env}=fixture(),handle="a".repeat(64);
 const obj=env.ACCOUNT_SESSIONS.get(env.ACCOUNT_SESSIONS.idFromName(handle));
 const stored=await obj.fetch("https://internal/create",{method:"POST",body:JSON.stringify({accessToken:"synthetic-fixture",expiresAt:Date.now()-1000})});
 assert.equal(stored.status,201);
 let upstream=0;t.mock.method(globalThis,"fetch",async()=>{upstream++;throw Error("expired session must not call Auth");});
 const result=await handleAccountSession(request("/api/session","GET",SESSION_COOKIE+"="+handle),env);
 assert.equal(result.status,401);assert.deepEqual(await result.json(),{authenticated:false});assert.match(result.headers.get("set-cookie"),/Max-Age=0/);assert.equal(upstream,0);
 assert.equal((await obj.fetch("https://internal/read")).status,404);
});

test("other-session sign-out is scoped to the verified current identity and requires confirmation",async t=>{
 const {env}=fixture(),handle="b".repeat(64);
 const obj=env.ACCOUNT_SESSIONS.get(env.ACCOUNT_SESSIONS.idFromName(handle));
 await obj.fetch("https://internal/create",{method:"POST",body:JSON.stringify({createdAt:Date.now(),userId:"fixture-owner",accessToken:"fixture-current-session",expiresAt:Date.now()+120000})});
 const user={id:"fixture-owner",email:"owner@example.invalid",email_confirmed_at:"2026-12-12",factors:[]};
 let count=0;
 t.mock.method(globalThis,"fetch",async(url,init)=>{
  assert.equal(init.headers.get("Authorization"),"Bearer fixture-current-session");
  const u=new URL(url);
  if(u.pathname==="/auth/v1/user")return Response.json(user);
  assert.equal(u.pathname,"/auth/v1/logout");assert.equal(u.searchParams.get("scope"),"others");assert.equal(init.method,"POST");count++;
  return new Response(null,{status:204});
 });
 const cookie=SESSION_COOKIE+"="+handle,path="/api/session/logout-others";
 assert.equal((await handleAccountSession(request(path,"POST","",{confirm:true}),env)).status,401);
 assert.equal((await handleAccountSession(request(path,"POST",cookie,{confirm:true},"https://studio.veyrost.com"),env)).status,403);
 assert.equal((await handleAccountSession(request(path,"POST",cookie,{confirm:false}),env)).status,400);assert.equal(count,0);
 const result=await handleAccountSession(request(path,"POST",cookie,{confirm:true}),env);
 assert.equal(result.status,200);assert.deepEqual(await result.json(),{otherSessionsRevoked:true});assert.equal(count,1);
 assert.equal(result.headers.has("Set-Cookie"),false);
 assert.equal((await handleAccountSession(request("/api/session","GET",cookie),env)).status,200);
});

async function otherSessionFixture(){
 const {env}=fixture();env.ACCOUNT_TEST_REFRESH="true";
 const now=Date.now(),handles=["1","2","3","4"].map(x=>x.repeat(64));
 for(const [i,handle] of handles.entries()){
  const owner=i===3?"unrelated-owner":"bulk-owner";
  await env.ACCOUNT_SESSIONS.get(handle).fetch("https://internal/create",{method:"POST",body:JSON.stringify({
   createdAt:now,userId:owner,accessToken:"access-"+i,refreshToken:"refresh-"+i,
   expiresAt:now+30000,absoluteExpiresAt:now+3600000
  })});
  await env.ACCOUNT_SESSIONS.get("owner:"+owner).fetch("https://internal/directory",{method:"POST",body:JSON.stringify({add:{
   handle,id:crypto.randomUUID(),device:"Fixture",createdAt:now,until:now+3600000
  }})});
 }
 const send=(i,action,body={confirm:true})=>handleAccountSession(request("/api/session/"+action,"POST",SESSION_COOKIE+"="+handles[i],body),env);
 const read=async i=>{const response=await env.ACCOUNT_SESSIONS.get(handles[i]).fetch("https://internal/read");return response.status===200?response.json():null;};
 const info=i=>handleAccountSession(request("/api/session","GET",SESSION_COOKIE+"="+handles[i]),env);
 const user=owner=>({id:owner,email:owner+"@example.invalid",email_confirmed_at:"2026-12-14",factors:[]});
 return {env,handles,send,read,info,user};
}

for(const failure of [503,429,"network"])test("other-session logout disables every selected device before upstream failure: "+failure,async t=>{
 const {send,read,info,user}=await otherSessionFixture();
 let unavailable=true,logouts=0,refreshes=0;
 t.mock.method(globalThis,"fetch",async(url,init)=>{
  if(url.endsWith("/user"))return Response.json(user(init.headers.get("Authorization")==="Bearer access-3"?"unrelated-owner":"bulk-owner"));
  if(url.includes("grant_type=refresh_token")){refreshes++;throw Error("blocked grant must not rotate");}
  assert.ok(url.endsWith("/logout?scope=others"));
  assert.equal(init.headers.get("Authorization"),"Bearer access-0");logouts++;
  for(const i of [1,2]){const pending=await read(i);assert.equal(pending.revocationPending,true);assert.equal("refreshToken" in pending,false);}
  for(const i of [0,3]){const active=await read(i);assert.equal(active.revocationPending,undefined);assert.equal(typeof active.refreshToken,"string");}
  if(unavailable&&failure==="network")throw Error("synthetic Auth outage");
  return new Response(null,{status:unavailable?failure:204});
 });
 const failed=await send(0,"logout-others");
 assert.equal(failed.status,failure===429?429:503);assert.equal(failed.headers.has("Set-Cookie"),false);
 for(const i of [1,2]){assert.equal((await info(i)).status,401);assert.equal((await send(i,"refresh")).status,401);}
 for(const i of [0,3])assert.equal((await info(i)).status,200);
 const {devices}=await (await send(0,"devices",{})).json();
 assert.equal(devices.filter(d=>d.revocationPending).length,2);
 unavailable=false;
 assert.deepEqual(await (await send(0,"logout-others")).json(),{otherSessionsRevoked:true});
 for(const i of [1,2])assert.equal(await read(i),null);
 for(const i of [0,3])assert.equal((await info(i)).status,200);
 assert.equal(logouts,2);assert.equal(refreshes,0);
});

for(const order of ["refresh-first","logout-first"])test("other-session logout serializes all targets with refresh: "+order,async t=>{
 const {send,read,info,user}=await otherSessionFixture();
 let entered,release;
 const started=new Promise(resolve=>{entered=resolve}),held=new Promise(resolve=>{release=resolve});
 let rotations=0,logouts=0;
 t.mock.method(globalThis,"fetch",async(url,init)=>{
  if(url.endsWith("/user"))return Response.json(user("bulk-owner"));
  if(url.includes("grant_type=refresh_token")){
   rotations++;assert.equal(JSON.parse(init.body).refresh_token,"refresh-1");
   if(order==="refresh-first"){entered();await held;}
   return Response.json({access_token:"rotated-target",refresh_token:"rotated-refresh",expires_in:600});
  }
  assert.ok(url.endsWith("/logout?scope=others"));logouts++;
  for(const i of [1,2])assert.equal((await read(i)).revocationPending,true);
  if(order==="logout-first"){entered();await held;}
  return new Response(null,{status:503});
 });
 const first=send(order==="refresh-first"?1:0,order==="refresh-first"?"refresh":"logout-others");
 await started;
 const second=send(order==="refresh-first"?0:1,order==="refresh-first"?"logout-others":"refresh");
 release();
 assert.deepEqual((await Promise.all([first,second])).map(r=>r.status),order==="refresh-first"?[200,503]:[503,401]);
 assert.equal(rotations,order==="refresh-first"?1:0);assert.equal(logouts,1);
 assert.equal((await read(1)).accessToken,order==="refresh-first"?"rotated-target":"access-1");
 for(const i of [1,2]){assert.equal((await info(i)).status,401);assert.equal((await send(i,"refresh")).status,401);}
 assert.equal((await info(0)).status,200);
});

test("other-session logout refuses a foreign directory entry without altering that owner's session",async t=>{
 const {env,handles,send,read,user}=await otherSessionFixture();
 await env.ACCOUNT_SESSIONS.get("owner:bulk-owner").fetch("https://internal/directory",{method:"POST",body:JSON.stringify({add:{
  handle:handles[3],id:crypto.randomUUID(),device:"Invalid fixture entry",createdAt:Date.now(),until:Date.now()+3600000
 }})});
 let logouts=0;
 t.mock.method(globalThis,"fetch",async url=>{if(url.endsWith("/user"))return Response.json(user("bulk-owner"));logouts++;throw Error("mismatched owner must block upstream logout");});
 assert.equal((await send(0,"logout-others")).status,503);
 assert.equal(logouts,0);
 for(const i of [1,2])assert.equal((await read(i)).revocationPending,true);
 assert.equal((await read(3)).revocationPending,undefined);assert.equal((await read(3)).refreshToken,"refresh-3");
});

test("other-session logout attempts every target when one private store fails",async t=>{
 const {env,handles,send,read,user}=await otherSessionFixture();
 const get=env.ACCOUNT_SESSIONS.get;
 env.ACCOUNT_SESSIONS.get=name=>{
  const object=get(name);
  return {fetch:(url,init)=>{if(name===handles[1]&&url==="https://internal/block-device")throw Error("fixture storage failure");return object.fetch(url,init);}};
 };
 let logouts=0;
 t.mock.method(globalThis,"fetch",async url=>{if(url.endsWith("/user"))return Response.json(user("bulk-owner"));logouts++;throw Error("partial storage failure must not claim upstream logout");});
 assert.equal((await send(0,"logout-others")).status,503);assert.equal(logouts,0);
 assert.equal((await read(2)).revocationPending,true);assert.equal("refreshToken" in await read(2),false);
 for(const i of [0,1,3])assert.equal((await read(i)).revocationPending,undefined);
});

test("other-session logout cleans only the prepared snapshot after upstream success",async t=>{
 const {env,handles,send,read,user}=await otherSessionFixture();
 const added="5".repeat(64),now=Date.now();
 t.mock.method(globalThis,"fetch",async url=>{
  if(url.endsWith("/user"))return Response.json(user("bulk-owner"));
  assert.ok(url.endsWith("/logout?scope=others"));
  await env.ACCOUNT_SESSIONS.get(added).fetch("https://internal/create",{method:"POST",body:JSON.stringify({createdAt:now,userId:"bulk-owner",accessToken:"new-session",expiresAt:now+120000})});
  await env.ACCOUNT_SESSIONS.get("owner:bulk-owner").fetch("https://internal/directory",{method:"POST",body:JSON.stringify({add:{handle:added,id:crypto.randomUUID(),device:"New fixture",createdAt:now,until:now+120000}})});
  return new Response(null,{status:204});
 });
 assert.equal((await send(0,"logout-others")).status,200);
 for(const i of [1,2])assert.equal(await read(i),null);
 assert.equal((await env.ACCOUNT_SESSIONS.get(added).fetch("https://internal/read")).status,200);
 const entries=await (await env.ACCOUNT_SESSIONS.get("owner:bulk-owner").fetch("https://internal/directory",{method:"POST",body:"{}"})).json();
 assert.deepEqual(entries.map(entry=>entry.handle).sort(),[handles[0],added].sort());
});

test("concurrent other-session logout cannot reauthorize a pending actor or deadlock",{timeout:5000},async t=>{
 const {send,read,user}=await otherSessionFixture();
 let profiles=0,ready,logouts=0;
 const barrier=new Promise(resolve=>{ready=resolve});
 t.mock.method(globalThis,"fetch",async url=>{
  if(url.endsWith("/user")){if(++profiles===2)ready();await barrier;return Response.json(user("bulk-owner"));}
  logouts++;throw Error("pending actor must not authorize remote logout");
 });
 const result=await Promise.all([send(0,"logout-others"),send(1,"logout-others")]);
 assert.deepEqual(result.map(response=>response.status),[401,401]);assert.equal(logouts,0);
 for(const i of [0,1,2]){assert.equal((await read(i)).revocationPending,true);assert.equal((await send(i,"refresh")).status,401);}
 assert.equal((await read(3)).revocationPending,undefined);
});

test("other-session logout uses the current actor token after concurrent renewal",async t=>{
 const {env,handles,send,user}=await otherSessionFixture();
 const get=env.ACCOUNT_SESSIONS.get;
 let entered,release;
 const started=new Promise(resolve=>{entered=resolve}),held=new Promise(resolve=>{release=resolve});
 env.ACCOUNT_SESSIONS.get=name=>{
  const object=get(name);
  return {fetch:async(url,init)=>{if(name===handles[1]&&url==="https://internal/block-device"){entered();await held;}return object.fetch(url,init);}};
 };
 const revoked=[];
 t.mock.method(globalThis,"fetch",async(url,init)=>{
  if(url.endsWith("/user"))return Response.json(user("bulk-owner"));
  if(url.includes("grant_type=refresh_token"))return Response.json({access_token:"new-actor-token",refresh_token:"new-actor-refresh",expires_in:600});
  assert.ok(url.endsWith("/logout?scope=others"));revoked.push(init.headers.get("Authorization"));return new Response(null,{status:204});
 });
 const logout=send(0,"logout-others");await started;
 assert.equal((await send(0,"refresh")).status,200);release();
 assert.equal((await logout).status,200);assert.deepEqual(revoked,["Bearer new-actor-token"]);
});

test("bounded server renewal serializes rotation, keeps tokens private and closes on rejection",async t=>{
 const {env}=fixture();env.ACCOUNT_TEST_REFRESH="true";
 const handle="c".repeat(64),cookie=SESSION_COOKIE+"="+handle;
 const obj=env.ACCOUNT_SESSIONS.get(env.ACCOUNT_SESSIONS.idFromName(handle));
 const now=Date.now();
 await obj.fetch("https://internal/create",{method:"POST",body:JSON.stringify({accessToken:"fixture-access-before",refreshToken:"fixture-renew-before",userId:"fixture-owner",requireAal2:false,expiresAt:now+30000,absoluteExpiresAt:now+3600000})});
 let rotations=0,rejected=false;
 const user={id:"fixture-owner",email:"owner@example.invalid",email_confirmed_at:"2026-12-12",factors:[]};
 t.mock.method(globalThis,"fetch",async(url,init)=>{
  const u=new URL(url);
  if(u.pathname==="/auth/v1/token"){
   assert.equal(u.searchParams.get("grant_type"),"refresh_token");
   assert.equal(JSON.parse(init.body).refresh_token,"fixture-renew-before");
   rotations++;return Response.json({access_token:"fixture-access-after",refresh_token:"fixture-renew-after",expires_in:3600});
  }
  if(u.pathname==="/auth/v1/user")return rejected?Response.json({},{status:401}):Response.json(user);
  if(u.pathname==="/auth/v1/logout")return new Response(null,{status:204});
  throw Error("unexpected synthetic request");
 });
 const refresh=()=>handleAccountSession(request("/api/session/refresh","POST",cookie,{}),env);
 const both=await Promise.all([refresh(),refresh()]);
 assert.equal(rotations,1);
 for(const response of both){assert.equal(response.status,200);const data=await response.json();assert.equal(data.user.id,user.id);assert.equal(data.refreshable,true);assert.doesNotMatch(JSON.stringify(data),/fixture-access|fixture-renew/);assert.match(response.headers.get("set-cookie"),/HttpOnly/);}
 rejected=true;const invalid=await refresh();assert.equal(invalid.status,401);assert.match(invalid.headers.get("set-cookie"),/Max-Age=0/);assert.equal((await refresh()).status,401);
});

test("native Auth omits empty factors but invalid factor responses fail closed",async t=>{
 const {env}=fixture();
 const basic={id:"fixture-native",email:login.email,email_confirmed_at:"2026-12-12"};
 let user=basic;
 t.mock.method(globalThis,"fetch",async(url,init)=>{
  const u=new URL(url);
  if(u.pathname==="/auth/v1/token")return Response.json({access_token:"fixture-native-access",expires_in:3600});
  if(u.pathname==="/auth/v1/user")return Response.json(user);
  if(u.pathname==="/auth/v1/logout")return new Response(null,{status:204});
  throw Error("unexpected upstream");
 });
 const sign=()=>handleAccountSession(request("/api/session/login","POST","",login),env);
 const accepted=await sign();assert.equal(accepted.status,200);
 const cookie=accepted.headers.get("set-cookie").split(";")[0];
 assert.equal((await handleAccountSession(request("/api/session","GET",cookie),env)).status,200);
 for(const factors of [null,{},[null],[{status:"unknown"}],[{status:"verified"}]]){
  user={...basic,factors};const denied=await sign();assert.equal(denied.status,403);assert.equal(denied.headers.has("set-cookie"),false);
 }
});

const cookieOf=r=>r.headers.get("set-cookie").split(";")[0];
for(const provider of ["google","github"])test(provider+" browser-bound S256, stable subject and single-use callback",async t=>{
 const {env}=fixture();env.ACCOUNT_TEST_OAUTH="true";
 const send=(path,method,cookie,body)=>handleAccountSession(request("/api/session/oauth/"+path,method,cookie,body),env);
 const user={id:"existing",email:login.email,email_confirmed_at:"today",app_metadata:{provider:"email",providers:["email",provider]},identities:[{provider,user_id:"existing",identity_data:{email:login.email,email_verified:true}}]};
 const start=await send("start","POST","",{provider});
 const cookie=cookieOf(start),url=new URL((await start.json()).url);
 assert.equal(url.origin,env.ACCOUNT_TEST_AUTH_ORIGIN);
 assert.equal(url.searchParams.get("provider"),provider);
 assert.equal(url.searchParams.get("code_challenge_method"),"s256");
 const callback=new URL(url.searchParams.get("redirect_to"));
 assert.equal(callback.origin,origin);
 const path="callback"+callback.search+"&code=local-test-code";
 let exchanged=0;
 t.mock.method(globalThis,"fetch",async(endpoint,init)=>{
  if(endpoint.endsWith("/user"))return Response.json(user);
  assert.ok(endpoint.endsWith("/token?grant_type=pkce"));
  const body=JSON.parse(init.body);
  assert.equal(body.auth_code,"local-test-code");
  const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(body.code_verifier));
  assert.equal(Buffer.from(hash).toString("base64url"),url.searchParams.get("code_challenge"));
  exchanged++;
  return Response.json({access_token:"fixture-secret",expires_in:600});
 });
 assert.equal((await send(path,"GET","")).status,400);
 assert.equal((await send(path+"&code=duplicate","GET",cookie)).status,400);
 const other=cookieOf(await send("start","POST","",{provider}));
 assert.equal((await send(path,"GET",other)).status,400);
 assert.equal((await send(path.replace(/state=[a-f0-9]+/,"state="+"0".repeat(64)),"GET",cookie)).status,400);
 const results=await Promise.all([send(path,"GET",cookie),send(path,"GET",cookie)]);
 assert.deepEqual(results.map(r=>r.status).sort(),[303,400]);assert.equal(exchanged,1);
 const success=results.find(r=>r.status===303);
 assert.equal(success.headers.get("location"),origin+"/account");
 const session=await handleAccountSession(request("/api/session","GET",cookieOf(success)),env);
 assert.equal((await session.json()).user.id,user.id);
 env.ACCOUNT_SERVER_PILOT="false";
 assert.equal((await handleAccountSession(request("/api/session","GET",cookieOf(success)),env)).status,404);
});
test("device identifiers are scoped per subject and revocable before expiry",async t=>{
 const {env}=fixture();
 const send=(action,cookie,body={})=>handleAccountSession(request("/api/session/"+action,"POST",cookie,body),env);
 t.mock.method(globalThis,"fetch",async(url,init)=>{
  if(url.includes("/token?"))return Response.json({access_token:JSON.parse(init.body).email,expires_in:600});
  if(url.endsWith("/user"))return Response.json({id:init.headers.get("Authorization"),email:login.email,email_confirmed_at:"today"});
  return new Response(null,{status:204});
 });
 const a=cookieOf(await send("login","",login)),b=cookieOf(await send("login","",login));
 const other=cookieOf(await send("login","",{...login,email:"other@example.invalid"}));
 const {devices}=await (await send("devices",a)).json();
 assert.equal(devices.length,2);assert.ok(!JSON.stringify(devices).includes(b.split("=")[1]));
 const input={id:devices.find(d=>!d.current).id,confirm:true};
 assert.equal((await send("disconnect",other,input)).status,400);
 assert.equal((await send("disconnect",a,input)).status,200);
 assert.equal((await send("devices",b)).status,401);
 assert.equal((await send("devices",a)).status,200);
});
test("new password validation precedes Auth including reset",async t=>{
 const {env}=fixture();env.ACCOUNT_TEST_EMAIL_OPS="true";
 const fetch=t.mock.method(globalThis,"fetch",()=>{throw Error()});
 for(const password of ["short","Password123!","a".repeat(12),login.email," ".repeat(12),"🔐".repeat(11),"я".repeat(37),"a".repeat(12)+"\0","a".repeat(12)+"\ud800"]){
  for(const op of ["signup","reset"])assert.equal((await handleAccountSession(request("/api/session/"+op,"POST","",{...login,otp:"12345678",password}),env)).status,400);
 }
 assert.equal(fetch.mock.callCount(),0);
});

test("OIDC requires a registered client, verified subject, limited scopes and exact return URL",async t=>{
 const {env}=fixture();
 const client=crypto.randomUUID(),authorizationId="a".repeat(32),redirect="https://client.example.invalid/cb";
 const user={id:"owner",email:login.email,email_confirmed_at:"today"};
 const details={client:{id:client},authorization_id:authorizationId,user,redirect_uri:redirect,scope:"openid email"};
 let location=redirect+"?code=example&state=fixture";
 t.mock.method(globalThis,"fetch",async url=>{
  if(url.includes("/token?"))return Response.json({access_token:"private",expires_in:600});
  if(url.endsWith("/user"))return Response.json(user);
  if(url.endsWith("/consent"))return Response.json({redirect_url:location});
  return Response.json(details);
 });
 const cookie=cookieOf(await handleAccountSession(request("/api/session/login","POST","",login),env));
 const decide=(subject=user.id)=>handleAccountSession(request("/api/session/consent","POST",cookie,{authorizationId,action:"approve",subject}),env);
 assert.equal((await decide()).status,404);
 Object.assign(env,{ACCOUNT_TEST_SSO:"true",ACCOUNT_TEST_CLIENT_ID:client,ACCOUNT_TEST_CLIENT_CALLBACK:redirect});
 assert.equal((await decide()).status,403);
 details.scope="openid";
 assert.equal((await decide()).status,200);
 env.ACCOUNT_TEST_CLIENT_EMAIL="true";
 for(const excess of ["openid profile","openid email email","openid offline_access","email","openid repo"]){
  details.scope=excess;
  assert.equal((await decide()).status,403);
 }
 details.scope="openid email";
 assert.equal((await decide("other")).status,403);
 assert.equal((await decide()).status,200);
 for(const [key,bad] of Object.entries({scope:"openid phone",client:{id:crypto.randomUUID()},redirect_uri:redirect+"/more",user:{id:"other"}})){
  const original=details[key];details[key]=bad;
  assert.equal((await decide()).status,403);details[key]=original;
 }
 for(location of ["https://wrong.example.invalid/cb?code=example&state=a",redirect+"?code=a",redirect+"?code=a&code=b&state=c",redirect+"?code=a&state=b#token"])assert.equal((await decide()).status,403);
});
test("Studio consent inspection reports MFA readiness without granting consent or extending it",async t=>{
 const {env,objects}=fixture(), authorizationId="u".repeat(32), client=crypto.randomUUID();
 const redirect="https://studio.veyrost.com/auth/callback", subject=crypto.randomUUID(), sessionId=crypto.randomUUID();
 const user={id:subject,email:login.email,email_confirmed_at:"today",factors:[]};
 const details={client:{id:client},authorization_id:authorizationId,user,redirect_uri:redirect,scope:"openid"};
 Object.assign(env,{ACCOUNT_TEST_MFA:"true",ACCOUNT_TEST_SSO:"true",ACCOUNT_TEST_CLIENT_ID:client,ACCOUNT_TEST_CLIENT_CALLBACK:redirect});
 let approvals=0;
 t.mock.method(globalThis,"fetch",async url=>{
  if(url.endsWith("/user"))return Response.json(user);
  if(url.endsWith("/oauth/authorizations/"+authorizationId))return Response.json(details);
  if(url.endsWith("/oauth/authorizations/"+authorizationId+"/consent")){
   approvals++;return Response.json({redirect_url:redirect+"?code=isolated-test-code&state=bound-state"});
  }
  throw Error("unexpected consent upstream");
 });
 const cookie=async (aal,age=0)=>{
  const handle=Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("hex"),now=Date.now();
  const claims={aal,sub:subject,session_id:sessionId,exp:Math.floor(now/1000)+600,
   amr:age!==null?[{method:"totp",timestamp:Math.floor(now/1000)-age}]:[]};
  const result=await env.ACCOUNT_SESSIONS.get(handle).fetch("https://internal/create",{method:"POST",
   body:JSON.stringify({createdAt:now,userId:subject,accessToken:"e30."+Buffer.from(JSON.stringify(claims)).toString("base64url")+".fixture",expiresAt:now+300000,absoluteExpiresAt:now+300000})});
  assert.equal(result.status,201);
  return SESSION_COOKIE+"="+handle;
 };
 const send=(action,handle)=>handleAccountSession(request("/api/session/consent","POST",handle,{authorizationId,action,subject}),env);
 const a1=await cookie("aal1",null);
 assert.deepEqual(await (await send("inspect",a1)).json(),{client,redirect,scopes:["openid"],studioMfa:"enroll"});
 assert.equal((await send("approve",a1)).status,403);
 env.ACCOUNT_TEST_MFA="false";
 assert.equal((await (await send("inspect",a1)).json()).studioMfa,"unavailable");
 env.ACCOUNT_TEST_MFA="true";
 user.factors=[{id:crypto.randomUUID(),factor_type:"totp",status:"verified"}];
 const stale=await cookie("aal2",301);
 assert.equal((await (await send("inspect",stale)).json()).studioMfa,"reauthenticate");
 assert.equal((await send("approve",stale)).status,403);
 const fresh=await cookie("aal2",1);
 const shown=await send("inspect",fresh);
 assert.equal(shown.status,200);
 assert.equal(shown.headers.has("set-cookie"),false);
 assert.deepEqual(await shown.json(),{client,redirect,scopes:["openid"],studioMfa:"ready"});
 assert.equal(approvals,0);
 assert.ok(![...objects.keys()].some(key=>key.startsWith("studio:")),"Inspection does not issue a Studio approval");
 const wrongSubject=await handleAccountSession(request("/api/session/consent","POST",fresh,{authorizationId,action:"approve",subject:crypto.randomUUID()}),env);
 assert.equal(wrongSubject.status,403);assert.equal(approvals,0);
 const accepted=await send("approve",fresh);assert.equal(accepted.status,200);assert.equal(approvals,1);
 assert.match((await accepted.json()).url,/^https:\/\/studio\.veyrost\.com\/auth\/callback\?code=/);
 assert.equal([...objects.keys()].filter(key=>key.startsWith("studio:")).length,1);
 // Inspection for a different registered product is byte-for-byte the older contract.
 env.ACCOUNT_TEST_CLIENT_CALLBACK=details.redirect_uri="https://client.example.invalid/cb";
 assert.deepEqual(await (await send("inspect",fresh)).json(),{client,redirect:details.redirect_uri,scopes:["openid"]});
});
test("OAuth with a verified factor never issues a session before successful MFA",async t=>{
 const {env}=fixture();env.ACCOUNT_TEST_OAUTH="true";
 const user={id:"existing",email:login.email,email_confirmed_at:"today",app_metadata:{providers:["google"]},identities:[{provider:"google",user_id:"existing",identity_data:{email:login.email,email_verified:true}}],factors:[{id:crypto.randomUUID(),status:"verified",factor_type:"totp"}]};
 const send=(route,method,cookie,body)=>handleAccountSession(request("/api/session/oauth/"+route,method,cookie,body),env);
 t.mock.method(globalThis,"fetch",async url=>{
  if(url.includes("/token?"))return Response.json({access_token:"private",expires_in:600});
  if(url.endsWith("/user"))return Response.json(user);
  if(url.endsWith("/challenge"))return Response.json({id:crypto.randomUUID()});
  if(url.endsWith("/verify"))return Response.json({},{status:422});
  return new Response(null,{status:204});
 });
 const start=await send("start","POST","",{provider:"google"});
 const target=new URL((await start.json()).url);
 const callback=new URL(target.searchParams.get("redirect_to"));
 const pending=await send("callback"+callback.search+"&code=test-code","GET",cookieOf(start));
 assert.equal(pending.status,303);
 assert.equal(pending.headers.get("location"),origin+"/account?mfa=1");
 assert.match(cookieOf(pending),/^__Host-veyrost-flow=/);
 const verify=()=>send("verify","POST",cookieOf(pending),{mfaCode:"000000"});
 const denied=await verify();
 assert.equal(denied.status,403);assert.ok(!denied.headers.has("set-cookie"));
 assert.equal((await verify()).status,400);
});
test("only the enrolling session can activate its pending authenticator",async t=>{
 const {env}=fixture();env.ACCOUNT_TEST_MFA="true";
 const id=crypto.randomUUID(),user={id:"owner",email:login.email,email_confirmed_at:"today",factors:[]};
 const send=(action,cookie,body)=>handleAccountSession(request("/api/session/"+action,"POST",cookie,body),env);
 let challenges=0;
 t.mock.method(globalThis,"fetch",async url=>{
  if(url.includes("/token?"))return Response.json({access_token:"fixture",expires_in:600});
  if(url.endsWith("/user"))return Response.json(user);
  if(url.endsWith("/factors")){
   user.factors.push({id,status:"unverified",factor_type:"totp"});
   return Response.json({id,totp:{secret:"A".repeat(32),qr_code:"x".repeat(300000)}});
  }
  if(url.endsWith("/challenge"))challenges++;
  return Response.json({},{status:400});
 });
 const a=cookieOf(await send("login","",login)),b=cookieOf(await send("login","",login));
 assert.equal((await send("enroll",a,{})).status,200);
 assert.equal((await send("activate",b,{id,mfaCode:"123456",confirm:true})).status,400);
 assert.equal(challenges,0);
});
test("disconnect cannot report complete revocation when Auth is unavailable",async t=>{
 const {env}=fixture();
 const send=(action,cookie,body={})=>handleAccountSession(request("/api/session/"+action,"POST",cookie,body),env);
 t.mock.method(globalThis,"fetch",async url=>{
  if(url.includes("/token?"))return Response.json({access_token:"fixture",expires_in:600});
  if(url.endsWith("/user"))return Response.json({id:"owner",email:login.email,email_confirmed_at:"today"});
  return new Response(null,{status:503});
 });
 const a=cookieOf(await send("login","",login)),b=cookieOf(await send("login","",login));
 const {devices}=await (await send("devices",a)).json();
 const id=devices.find(d=>!d.current).id;
 assert.equal((await send("disconnect",a,{id,confirm:true})).status,503);
 assert.equal((await send("devices",b)).status,401);
});

test("OAuth refuses a linked identity without a matching verified address",async t=>{
 const {env}=fixture();env.ACCOUNT_TEST_OAUTH="true";
 const send=(route,method,cookie,body)=>handleAccountSession(request("/api/session/oauth/"+route,method,cookie,body),env);
 const linked={provider:"github",user_id:"owner"};
 const user={id:"owner",email:login.email,email_confirmed_at:"today",app_metadata:{providers:["github"]},identities:[linked]};
 let revoked=0;
 t.mock.method(globalThis,"fetch",async url=>{
  if(url.includes("/token?"))return Response.json({access_token:"private",expires_in:600});
  if(url.endsWith("/user"))return Response.json(user);
  if(url.endsWith("/logout?scope=local"))revoked++;
  return new Response(null,{status:204});
 });
 for(linked.identity_data of [{email:login.email,email_verified:false},{email:"other@example.invalid",email_verified:true},{}]){
  const start=await send("start","POST","",{provider:"github"});
  const target=new URL((await start.json()).url);
  const callback=new URL(target.searchParams.get("redirect_to"));
  const result=await send("callback"+callback.search+"&code=test-code","GET",cookieOf(start));
  assert.equal(result.status,400);
  assert.equal(result.headers.has("set-cookie"),false);
 }
 assert.equal(revoked,3);
});

test("rotating or presenting an old session cannot authorize sensitive changes",async t=>{
 const {env}=fixture(),handle="d".repeat(64),cookie=SESSION_COOKIE+"="+handle;
 const user={id:"owner",email:login.email,email_confirmed_at:"today"};
 const obj=env.ACCOUNT_SESSIONS.get(handle);
 await obj.fetch("https://internal/create",{method:"POST",body:JSON.stringify({userId:user.id,accessToken:"fixture",createdAt:Date.now()-301000,expiresAt:Date.now()+590000})});
 t.mock.method(globalThis,"fetch",async url=>{
  assert.ok(url.endsWith("/user"));
  return Response.json(user);
 });
 for(const action of ["disconnect","logout-others","enroll","activate","remove","consent","export"]){
  const response=await handleAccountSession(request("/api/session/"+action,"POST",cookie,{confirm:true}),env);
  assert.equal(response.status,403);
  assert.equal((await response.json()).error,"reauthentication_required");
 }
});

test("device revocation retains retry state on upstream failure and serializes with session rotation",async t=>{
 const {env}=fixture();env.ACCOUNT_TEST_REFRESH="true";
 let issued=0,fail=true;const revoked=[];
 const user={id:"fixture-retry-owner",email:login.email,email_confirmed_at:"today",factors:[]};
 t.mock.method(globalThis,"fetch",async(url,init)=>{
  const u=new URL(url);
  if(u.pathname==="/auth/v1/token"){
   if(u.searchParams.get("grant_type")==="refresh_token")return Response.json({access_token:"rotated-device-token",refresh_token:"rotated-refresh-fixture",expires_in:3600});
   issued++;return Response.json({access_token:"initial-token-"+issued,refresh_token:"initial-refresh-"+issued,expires_in:issued===2?40:3600});
  }
  if(u.pathname==="/auth/v1/user")return Response.json(user);
  if(u.pathname==="/auth/v1/logout"){
   revoked.push(init.headers.get("Authorization"));
   return new Response(null,{status:fail?503:204});
  }
  throw Error("unexpected fixture route");
 });
 const send=(action,cookie,body={})=>handleAccountSession(request("/api/session/"+action,"POST",cookie,body),env);
 const a=cookieOf(await send("login","",login)),b=cookieOf(await send("login","",login));
 const {devices}=await (await send("devices",a)).json();
 const target=devices.find(d=>!d.current);
 const input={id:target.id,confirm:true};
 assert.equal((await send("refresh",b)).status,200);
 assert.equal((await send("disconnect",a,input)).status,503);
 assert.equal((await send("devices",a)).status,200);
 const pending=(await (await send("devices",a)).json()).devices.find(d=>d.id===target.id);
 assert.equal(pending.revocationPending,true);
 assert.equal((await send("devices",b)).status,401);
 assert.equal((await send("refresh",b)).status,401);
 fail=false;
 assert.equal((await send("disconnect",a,input)).status,200);
 assert.deepEqual(revoked,["Bearer rotated-device-token","Bearer rotated-device-token"]);
 assert.equal((await send("devices",b)).status,401);
 assert.equal((await send("refresh",b)).status,401);
 assert.equal((await (await send("devices",a)).json()).devices.length,1);
});

test("opt-in breach screening sends only a padded digest prefix and fails closed before Auth",async t=>{
 const {env}=fixture();env.ACCOUNT_TEST_EMAIL_OPS="true";env.ACCOUNT_TEST_BREACH_SCREEN="true";
 const password="Synthetic-fixture-only-49!";
 const bytes=await crypto.subtle.digest("SHA-1",new TextEncoder().encode(password));
 const hash=Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,"0")).join("").toUpperCase();
 let count=5,malformed=false,authCalls=0;
 t.mock.method(globalThis,"fetch",async(url,init)=>{
  if(url.startsWith("https://api.pwnedpasswords.com/")){
   assert.equal(url,"https://api.pwnedpasswords.com/range/"+hash.slice(0,5));
   assert.equal(init.headers["Add-Padding"],"true");
   assert.equal(init.body,undefined);assert.equal(init.credentials,"omit");assert.equal(init.redirect,"error");
   assert.equal(Object.keys(init.headers).length,2);
   return new Response(malformed?"invalid fixture":hash.slice(5)+":"+count+"\r\n",{headers:{"Content-Type":"text/plain"}});
  }
  authCalls++;return Response.json({id:"synthetic-account"});
 });
 const send=(action)=>handleAccountSession(request("/api/session/"+action,"POST","",{...login,password,otp:"12345678"}),env);
 for(const action of ["signup","reset"]){assert.equal((await send(action)).status,400);}
 assert.equal(authCalls,0);
 malformed=true;assert.equal((await send("signup")).status,503);assert.equal(authCalls,0);
 malformed=false;count=0;assert.equal((await send("signup")).status,202);assert.equal(authCalls,1);
});
test("edge login budget is serialized and cannot be reset by a caller's forwarded chain",async t=>{
 const {env}=fixture();
 let calls=0;
 t.mock.method(globalThis,"fetch",async()=>{calls++;return Response.json({},{status:400});});
 const attempt=i=>{
  const req=request("/api/session/login","POST","",login);
  req.headers.set("CF-Connecting-IP","192.0.2.10");
  req.headers.set("X-Forwarded-For","192.0.2."+i);
  return boundedSession(req,env);
 };
 const results=await Promise.all(Array.from({length:14},(_,i)=>attempt(i)));
 assert.equal(calls,12);
 assert.equal(results.filter(r=>r.status===429&&r.headers.get("retry-after")==="60").length,2);
});
test("edge requires an isolated Turnstile verdict before provider authorization",async t=>{
 const {env}=fixture();
 Object.assign(env,{ACCOUNT_TEST_TURNSTILE_SECRET:"test-only",ACCOUNT_TEST_OAUTH:"true"});
 const send=async()=>{
  const req=request("/api/session/oauth/start","POST","",{provider:"google",captchaToken:"test"});
  req.headers.set("CF-Connecting-IP","192.0.2.11");
  return boundedSession(req,env);
 };
 let verdict={success:true,hostname:"other.invalid"};
 t.mock.method(globalThis,"fetch",async url=>{
  assert.equal(url,"https://challenges.cloudflare.com/turnstile/v0/siteverify");
  return Response.json(verdict);
 });
 assert.equal((await send()).status,403);
 verdict={success:false,hostname:new URL(origin).hostname};
 assert.equal((await send()).status,403);
 verdict.success=true;
 assert.equal((await send()).status,200);
});
test("edge password writes fail closed if breach screening is off",async()=>{
 const {env}=fixture();
 for(const op of ["signup","reset","password"]){
  const req=request("/api/session/"+op,"POST","",login);
  req.headers.set("CF-Connecting-IP","192.0.2.12");
  assert.equal((await boundedSession(req,env)).status,503);
 }
});

test("export returns only the current verified profile after confirmation",async t=>{
 const {env}=fixture(),handle="e".repeat(64),cookie=SESSION_COOKIE+"="+handle;
 const user={id:"owner",email:login.email,email_confirmed_at:"today",user_metadata:{full_name:"Sample",private_field:"omit"},app_metadata:{role:"omit"}};
 await env.ACCOUNT_SESSIONS.get(handle).fetch("https://internal/create",{method:"POST",body:JSON.stringify({userId:user.id,accessToken:"fixture",createdAt:Date.now(),expiresAt:Date.now()+590000})});
 t.mock.method(globalThis,"fetch",async url=>{assert.ok(url.endsWith("/user"));return Response.json(user);});
 const send=(input,from=origin)=>handleAccountSession(request("/api/session/export","POST",cookie,input,from),env);
 assert.equal((await send({confirm:true},"https://other.invalid")).status,403);
 assert.equal((await send({})).status,400);
 assert.equal((await send({confirm:true,id:"other"})).status,400);
 const response=await send({confirm:true});
 assert.equal(response.status,200);
 assert.equal(response.headers.get("cache-control"),"private, no-store");
 assert.deepEqual(await response.json(),{id:user.id,email:user.email,name:"Sample"});
});

test("Worker bounds cancelled and malformed bodies before Auth and caps issuer responses",async t=>{
 const {env}=fixture();
 let calls=0;
 t.mock.method(globalThis,"fetch",async()=>{calls++;return new Response("x".repeat(262145));});
 for(const length of ["4","08","9000"]){
  const req=request("/api/session/login","POST","",login);
  req.headers.set("content-length",length);
  assert.equal((await handleAccountSession(req,env)).status,400);
 }
 const controller=new AbortController();
 const pending=handleAccountSession(new Request(origin+"/api/session/login",{
  method:"POST",headers:{Origin:origin,"Content-Type":"application/json"},duplex:"half",signal:controller.signal,
  body:new ReadableStream({cancel:()=>new Promise(()=>{})})
 }),env);
 controller.abort();
 assert.equal((await pending).status,400);
 assert.equal(calls,0);
 assert.equal((await handleAccountSession(request("/api/session/login","POST","",login),env)).status,503);
 assert.equal(calls,1);
});
