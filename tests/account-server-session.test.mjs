import test from "node:test";
import assert from "node:assert/strict";
import {handleAccountSession,AccountPilotSession,SESSION_COOKIE} from "../hosting/account-server-session.mjs";
const origin="https://accounts.veyrost.com";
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
 unavailable=true;assert.equal((await handleAccountSession(request("/api/session/logout","POST",handle),env)).status,503);assert.equal((await handleAccountSession(request("/api/session","GET",handle),env)).status,200);
 unavailable=false;const logout=await handleAccountSession(request("/api/session/logout","POST",handle),env);assert.equal(logout.status,200);assert.match(logout.headers.get("set-cookie"),/Max-Age=0/);assert.equal((await handleAccountSession(request("/api/session","GET",handle),env)).status,401);assert.equal(revoked,2);
 user={...user,factors:[{status:"verified"}]};const mfa=await handleAccountSession(request("/api/session/login","POST","",login),env);assert.equal(mfa.status,403);assert.equal(mfa.headers.has("set-cookie"),false);assert.equal(revoked,3);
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
 await obj.fetch("https://internal/create",{method:"POST",body:JSON.stringify({accessToken:"fixture-current-session",expiresAt:Date.now()+120000})});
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
