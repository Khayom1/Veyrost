// Isolated server-only password-session pilot. Supabase owns authentication.
// Isolated password login, TOTP, email lifecycle and opt-in bounded session renewal. No OAuth yet.
export const SESSION_COOKIE="__Host-veyrost-account";
export const SESSION_TTL=600;
const ABSOLUTE_TTL=8*60*60;
const RENEW_WINDOW=90;
function canRenew(env,session){return env?.ACCOUNT_TEST_REFRESH==='true'&&typeof session?.refreshToken==='string'&&session.refreshToken.length>0&&Number.isFinite(session.absoluteExpiresAt)&&session.absoluteExpiresAt>session.expiresAt+RENEW_WINDOW*1000;}
const origin="https://accounts.veyrost.com";
const tokenPattern=/^[a-f0-9]{64}$/;
const projectPattern=/^https:\/\/[a-z0-9]{20}\.supabase\.co$/;
const forbiddenProduction="https://ausqyjwouxfkbnzbyogf.supabase.co";
function json(status,value){return Response.json(value,{status,headers:{"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","X-Robots-Tag":"noindex, nofollow","Referrer-Policy":"no-referrer","Content-Security-Policy":"default-src 'none'; frame-ancestors 'none'"}});}
function sessionCookie(value,age){return SESSION_COOKIE+"="+value+"; Path=/; Max-Age="+age+"; Secure; HttpOnly; SameSite=Lax";}
function clearCookie(response){response.headers.set("Set-Cookie",sessionCookie("",0));return response;}
function readCookie(request){const values=(request.headers.get("Cookie")||"").split(";").map(x=>x.trim()).filter(x=>x.startsWith(SESSION_COOKIE+"=")).map(x=>x.slice(SESSION_COOKIE.length+1));return values.length===1&&tokenPattern.test(values[0])?values[0]:null;}
function newHandle(){return Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,"0")).join("");}
async function bodyJson(request){
 if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get("Content-Type")||""))throw Error("content type");
 const reader=request.body?.getReader();if(!reader)throw Error("body");
 const chunks=[];let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>8192){await reader.cancel();throw Error("body size");}chunks.push(value);}}finally{reader.releaseLock();}
 const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
 return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));
}
export function isPilotConfigured(env){return env.ACCOUNT_SERVER_PILOT==="true"&&projectPattern.test(env.ACCOUNT_TEST_AUTH_ORIGIN||"")&&env.ACCOUNT_TEST_AUTH_ORIGIN!==forbiddenProduction&&typeof env.ACCOUNT_TEST_PUBLISHABLE_KEY==="string"&&env.ACCOUNT_TEST_PUBLISHABLE_KEY.startsWith("sb_publishable_")&&!!env.ACCOUNT_SESSIONS;}
async function authRequest(env,path,{method="GET",token,body}={}){
 const headers=new Headers({apikey:env.ACCOUNT_TEST_PUBLISHABLE_KEY,Accept:"application/json"});
 if(token)headers.set("Authorization","Bearer "+token);
 if(body!==undefined)headers.set("Content-Type","application/json");
 return fetch(env.ACCOUNT_TEST_AUTH_ORIGIN+"/auth/v1"+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),redirect:"error",signal:AbortSignal.timeout(8000)});
}
async function revoke(env,token){const r=await authRequest(env,"/logout?scope=local",{method:"POST",token});return r.ok||r.status===401||r.status===403;}
const emailOps=new Set(["/api/session/signup","/api/session/confirm","/api/session/recover","/api/session/reset"]);
function emailInput(input){return typeof input?.email==="string"&&input.email.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email)?input.email.toLowerCase():null;}
function captchaInput(input){return typeof input?.captchaToken==="string"&&input.captchaToken.length>0&&input.captchaToken.length<=4096;}
function newPassword(input){return typeof input?.password==="string"&&input.password.length>=12&&new TextEncoder().encode(input.password).length<=72;}
function otpInput(input){return typeof input?.otp==="string"&&/^[0-9]{8}$/.test(input.otp);}
function optionalMfa(input){return input.mfaCode===undefined||input.mfaCode===""||(typeof input.mfaCode==="string"&&/^[0-9]{6}$/.test(input.mfaCode));}
async function emailLifecycle(request,env,path){
 if(env.ACCOUNT_TEST_EMAIL_OPS!=="true")return json(404,{error:"not_found"});
 let input;try{input=await bodyJson(request);}catch{return json(400,{error:"invalid_request"});}
 const email=emailInput(input);
 if(!email||!captchaInput(input))return json(400,{error:"invalid_request"});
 const security={captcha_token:input.captchaToken};
 if(path.endsWith("/signup")||path.endsWith("/recover")){
  const signup=path.endsWith("/signup");
  if(signup&&!newPassword(input))return json(400,{error:"password_policy"});
  const payload=signup?{email,password:input.password,gotrue_meta_security:security}:{email,gotrue_meta_security:security};
  const r=await authRequest(env,(signup?"/signup":"/recover")+"?redirect_to="+encodeURIComponent(origin+"/account"),{method:"POST",body:payload});
  if(r.status===429)return json(429,{error:"rate_limited"});
  if(r.status>=500)return json(503,{error:"unavailable"});
  if(r.ok&&signup){
   const result=await r.json();
   // Email confirmation must be enabled. Never grant a session on a signup response.
   if(result.access_token){await revoke(env,result.access_token);return json(503,{error:"unavailable"});}
  }
  // Do not disclose whether the email already exists or was eligible.
  return json(202,{accepted:true});
 }
 const recovery=path.endsWith("/reset");
 if(!otpInput(input)||!optionalMfa(input)||(recovery&&!newPassword(input)))return json(400,{error:"invalid_request"});
 const r=await authRequest(env,"/verify",{method:"POST",body:{email,token:input.otp,type:recovery?"recovery":"signup",gotrue_meta_security:security}});
 if(!r.ok)return json(r.status===429?429:r.status>=500?503:400,{error:r.status===429?"rate_limited":r.status>=500?"unavailable":"invalid_code"});
 let token=(await r.json()).access_token;
 if(typeof token!=="string"||!token)return json(503,{error:"unavailable"});
 try{
  const v=await authRequest(env,"/user",{token});
  if(!v.ok)throw Error("verification failed");
  let user=await v.json();
  if(!identity(user)||user.email.toLowerCase()!==email||!validFactors(user))throw Error("identity mismatch");
  if(!recovery){
   // Confirmation never logs in. The user must authenticate normally, including MFA.
   return json(200,{confirmed:true});
  }
  if(needsMfa(user)){
   const previousId=user.id;
   const second=await verifyExistingTotp(env,token,user,input.mfaCode);
   if(second.error)return json(second.status,{error:second.error==="mfa_code_required"||second.error==="mfa_invalid"?"recovery_mfa_retry":second.error});
   token=second.issued.access_token;
   const confirmed=await authRequest(env,"/user",{token});
   if(!confirmed.ok)throw Error("MFA verification failed");
   user=await confirmed.json();
   if(!identity(user)||!validFactors(user)||user.id!==previousId||user.email.toLowerCase()!==email||!hasAal2(token,user))throw Error("MFA assurance not verified");
  }
  const updated=await authRequest(env,"/user",{method:"PUT",token,body:{password:input.password}});
  if(!updated.ok)return json(updated.status===429?429:updated.status>=500?503:400,{error:updated.status===429?"rate_limited":updated.status>=500?"unavailable":"password_policy"});
  // A successful password update is not undone if the global revocation request fails.
  let sessionsRevoked=false;
  try{const out=await authRequest(env,"/logout?scope=global",{method:"POST",token});sessionsRevoked=out.ok;}catch{}
  return json(200,{passwordChanged:true,sessionsRevoked});
 }finally{try{await revoke(env,token);}catch{}}
}
function identity(user){if(!user||typeof user.id!=="string"||!user.id||!user.email_confirmed_at||typeof user.email!=="string")return null;return {id:user.id,email:user.email};}
// Auth's first-party /user response omits an empty factors array (Go JSON omitempty).
// The pilot only exchanges first-party password/OTP grants; never accept scoped
// third-party OAuth tokens as input to this session implementation.
function validFactors(user){return !!user&&(user.factors===undefined||(Array.isArray(user.factors)&&user.factors.every(f=>f&&typeof f==="object"&&["verified","unverified"].includes(f.status))));}
function needsMfa(user){return !validFactors(user)||(user.factors??[]).some(f=>f.status==="verified");}
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
// Only inspect claims after /user validates the same Auth-issued access token.
// This is not an independent JWT signature verifier.
function hasAal2(token,user){
 try{
  const pieces=token.split(".");if(pieces.length!==3)return false;
  const claims=JSON.parse(atob(pieces[1].replace(/-/g,"+").replace(/_/g,"/")));
  return claims.aal==="aal2"&&claims.sub===user.id&&Number.isFinite(claims.exp)&&claims.exp>Date.now()/1000;
 }catch{return false;}
}
async function verifyExistingTotp(env,token,user,code){
 const factor=user.factors.find(f=>f.status==="verified"&&f.factor_type==="totp"&&uuid.test(f.id));
 if(!factor)return {error:"additional_verification_required",status:403};
 if(!code)return {error:"mfa_code_required",status:403};
 const prefix="/factors/"+factor.id;
 const challenge=await authRequest(env,prefix+"/challenge",{method:"POST",token,body:{}});
 if(!challenge.ok)return {error:challenge.status===429?"rate_limited":"unavailable",status:challenge.status===429?429:503};
 const data=await challenge.json();
 if(!uuid.test(data.id||""))return {error:"unavailable",status:503};
 const verified=await authRequest(env,prefix+"/verify",{method:"POST",token,body:{challenge_id:data.id,code}});
 if(!verified.ok)return {error:verified.status===429?"rate_limited":verified.status>=500?"unavailable":"mfa_invalid",status:verified.status===429?429:verified.status>=500?503:403};
 const issued=await verified.json();
 if(typeof issued.access_token!=="string"||!issued.access_token||!Number.isFinite(issued.expires_in))return {error:"unavailable",status:503};
 return {issued};
}
function getObject(env,handle){return env.ACCOUNT_SESSIONS.get(env.ACCOUNT_SESSIONS.idFromName(handle));}
// Internal Durable Object interface: not mapped to a public URL. The outer Worker never
// returns its raw storage responses or accepts a caller-specified handle for creation.
export class AccountPilotSession{
 constructor(ctx,env){this.ctx=ctx;this.env=env;this.tail=Promise.resolve();}
 serial(action){const job=this.tail.then(action);this.tail=job.catch(()=>{});return job;}
 fetch(request){return this.serial(()=>this.dispatch(request));}
 async dispatch(request){
  const path=new URL(request.url).pathname,storage=this.ctx.storage;
  if(path==="/create"&&request.method==="POST"){
   const data=await request.json();
   return storage.transaction(async txn=>{
    if(await txn.get("session"))return json(409,{error:"collision"});
    await txn.put("session",data);await txn.setAlarm(data.expiresAt);return json(201,{ok:true});
   });
  }
  if(path==="/read"&&request.method==="GET"){
   const data=await storage.get("session");
   if(!data||data.expiresAt<=Date.now()){await storage.deleteAll();return json(404,{error:"expired"});}
   return json(200,data);
  }
  if(path==="/renew"&&request.method==="POST"){
   const env=this.env;
   if(!env||!isPilotConfigured(env)||env.ACCOUNT_TEST_REFRESH!=="true")return json(404,{error:"not_found"});
   const previous=await storage.get("session");
   if(!previous||previous.expiresAt<=Date.now()){await storage.deleteAll();return json(401,{error:"expired"});}
   if(!canRenew(env,previous))return json(409,{error:"reauthentication_required"});
   let session=previous;
   try{
    // Serialize rotation and deduplicate early/concurrent renewal. Never return
    // upstream tokens to the browser. An ambiguous failure closes this pilot session.
    if(previous.expiresAt-Date.now()<=RENEW_WINDOW*1000){
     const upstream=await authRequest(env,"/token?grant_type=refresh_token",{method:"POST",body:{refresh_token:previous.refreshToken}});
     if(!upstream.ok)throw Error("renewal rejected");
     const issued=await upstream.json();
     if(typeof issued.access_token!=="string"||!issued.access_token||typeof issued.refresh_token!=="string"||!issued.refresh_token||!Number.isFinite(issued.expires_in))throw Error("invalid renewal");
     const age=Math.min(SESSION_TTL,Math.floor(issued.expires_in)-10,Math.floor((previous.absoluteExpiresAt-Date.now())/1000));
     if(age<1)throw Error("expired");
     session={...previous,accessToken:issued.access_token,refreshToken:issued.refresh_token,expiresAt:Date.now()+age*1000};
    }
    const verified=await authRequest(env,"/user",{token:session.accessToken});
    if(!verified.ok)throw Error("identity verification failed");
    const user=await verified.json();
    if(!identity(user)||user.id!==previous.userId||!validFactors(user)||((previous.requireAal2||needsMfa(user))&&!hasAal2(session.accessToken,user)))throw Error("identity or assurance changed");
    if(session.expiresAt<=Date.now())throw Error("expired");
    if(session!==previous)await storage.transaction(async txn=>{await txn.put("session",session);await txn.setAlarm(session.expiresAt);});
    return json(200,{authenticated:true,user:identity(user),expiresIn:Math.max(0,Math.floor((session.expiresAt-Date.now())/1000)),refreshable:canRenew(env,session)});
   }catch{
    await storage.deleteAll();
    try{await revoke(env,session.accessToken);}catch{}
    return json(401,{error:"reauthentication_required"});
   }
  }
  if(path==="/delete"&&request.method==="POST"){await storage.deleteAll();return json(200,{ok:true});}
  return json(404,{error:"not_found"});
 }
 alarm(){return this.serial(async()=>{const session=await this.ctx.storage.get('session');if(session&&session.expiresAt>Date.now()){await this.ctx.storage.setAlarm(session.expiresAt);return;}await this.ctx.storage.deleteAll();});}
}
async function load(env,handle){
 if(!handle)return null;
 const result=await getObject(env,handle).fetch("https://internal/read");
 if(result.status===404)return null;
 if(!result.ok)throw Error("storage unavailable");
 const session=await result.json();
 if(!session||typeof session.accessToken!=="string"||!Number.isFinite(session.expiresAt)||session.expiresAt<=Date.now())return null;
 return session;
}
async function remove(env,handle){if(handle){const result=await getObject(env,handle).fetch("https://internal/delete",{method:"POST"});if(!result.ok)throw Error("storage unavailable");}}
export async function handleAccountSession(request,env){
 const url=new URL(request.url);
 if(url.origin!==origin||!isPilotConfigured(env))return json(404,{error:"not_found"});
 const path=url.pathname;
 if(!["/api/session/login","/api/session","/api/session/logout","/api/session/logout-others","/api/session/refresh"].includes(path)&&!emailOps.has(path))return json(404,{error:"not_found"});
 const expected=path==="/api/session"?"GET":"POST";
 if(request.method!==expected)return json(405,{error:"method_not_allowed"});
 if(expected==="POST"&&request.headers.get("Origin")!==origin)return json(403,{error:"origin_required"});
 if(url.search)return json(400,{error:"unexpected_query"});
 const handle=readCookie(request);
 try{
  if(path==="/api/session/refresh"){
   if(env.ACCOUNT_TEST_REFRESH!=="true")return json(404,{error:"not_found"});
   if(!handle)return clearCookie(json(401,{authenticated:false}));
   const renewal=await getObject(env,handle).fetch("https://internal/renew",{method:"POST"});
   if(renewal.status===401)return clearCookie(json(401,{authenticated:false,error:"reauthentication_required"}));
   if(renewal.status===409)return json(409,{error:"reauthentication_required"});
   if(!renewal.ok)return json(503,{error:"unavailable"});
   const data=await renewal.json();
   if(!Number.isFinite(data.expiresIn)||data.expiresIn<=0||data.expiresIn>SESSION_TTL||!data.authenticated)return clearCookie(json(401,{authenticated:false}));
   const response=json(200,{authenticated:true,user:{id:data.user.id,email:data.user.email},expiresIn:data.expiresIn,refreshable:data.refreshable===true});
   response.headers.set("Set-Cookie",sessionCookie(handle,data.expiresIn));return response;
  }
  if(emailOps.has(path)){
   if(await load(env,handle))return json(409,{error:"already_signed_in"});
   return await emailLifecycle(request,env,path);
  }
  if(path==="/api/session/login"){
   // Explicit logout first: don't silently replace or orphan an existing session.
   if(await load(env,handle))return json(409,{error:"already_signed_in"});
   let input;try{input=await bodyJson(request);}catch{return json(400,{error:"invalid_request"});}
   if(!input||typeof input.email!=="string"||typeof input.password!=="string"||typeof input.captchaToken!=="string"||input.email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email)||input.password.length<1||new TextEncoder().encode(input.password).length>72||!input.captchaToken||input.captchaToken.length>4096||(input.mfaCode!==undefined&&input.mfaCode!==""&&(typeof input.mfaCode!=="string"||!/^[0-9]{6}$/.test(input.mfaCode))))return json(400,{error:"invalid_request"});
   const r=await authRequest(env,"/token?grant_type=password",{method:"POST",body:{email:input.email.trim().toLowerCase(),password:input.password,gotrue_meta_security:{captcha_token:input.captchaToken}}});
   if(!r.ok)return json(r.status===429?429:r.status>=500?503:401,{error:r.status===429?"rate_limited":r.status>=500?"unavailable":"invalid_credentials"});
   let issued=await r.json();let token=issued.access_token;
   if(typeof token!=="string"||!token||!Number.isFinite(issued.expires_in)||issued.expires_in<1)return json(503,{error:"unavailable"});
   // Verify against Auth, never authorize based only on a client-supplied user object.
   try{
    const verified=await authRequest(env,"/user",{token});
    if(!verified.ok)throw Error("verification failed");
    let user=await verified.json();
    if(!identity(user)||!validFactors(user)){await revoke(env,token);return json(403,{error:"additional_verification_required"});}
    if(needsMfa(user)){
     const initialId=user.id;
     const second=await verifyExistingTotp(env,token,user,input.mfaCode);
     if(second.error){await revoke(env,token);return json(second.status,{error:second.error});}
     issued=second.issued;token=issued.access_token;
     const confirmed=await authRequest(env,"/user",{token});
     if(!confirmed.ok)throw Error("MFA verification failed");
     user=await confirmed.json();
     if(!identity(user)||!validFactors(user)||user.id!==initialId||!hasAal2(token,user))throw Error("MFA assurance not verified");
    }
    const age=Math.min(SESSION_TTL,Math.floor(issued.expires_in)-10);
    if(age<1)throw Error("expired");
    const next=newHandle();
    const now=Date.now();
    const session={accessToken:token,expiresAt:now+age*1000,userId:user.id,requireAal2:needsMfa(user)};
    if(env.ACCOUNT_TEST_REFRESH==="true"&&typeof issued.refresh_token==="string"&&issued.refresh_token){session.refreshToken=issued.refresh_token;session.absoluteExpiresAt=now+ABSOLUTE_TTL*1000;}
    const stored=await getObject(env,next).fetch("https://internal/create",{method:"POST",body:JSON.stringify(session)});
    if(stored.status!==201)throw Error("storage unavailable");
    const response=json(200,{authenticated:true,user:identity(user),expiresIn:age,...(canRenew(env,session)?{refreshable:true}:{})});
    response.headers.set("Set-Cookie",sessionCookie(next,age));return response;
   }catch{try{await revoke(env,token);}catch{}return json(503,{error:"unavailable"});}
  }
  const session=await load(env,handle);
  if(!session)return clearCookie(json(path==="/api/session/logout"?200:401,{authenticated:false}));
  if(path==="/api/session/logout"){
   if(!await revoke(env,session.accessToken))return json(503,{error:"unavailable"});
   await remove(env,handle);return clearCookie(json(200,{authenticated:false}));
  }
  const verified=await authRequest(env,"/user",{token:session.accessToken});
  if(verified.status===401||verified.status===403){await remove(env,handle);return clearCookie(json(401,{authenticated:false}));}
  if(!verified.ok)return json(503,{error:"unavailable"});
  const user=await verified.json();
  if(!identity(user)||!validFactors(user)||((session.requireAal2||needsMfa(user))&&!hasAal2(session.accessToken,user))){await revoke(env,session.accessToken);await remove(env,handle);return clearCookie(json(403,{error:"additional_verification_required"}));}
  if(path==="/api/session/logout-others"){
   // Require an explicit user action. The upstream token fixes the account;
   // there is no client-supplied user ID, device ID or arbitrary logout scope.
   let input;try{input=await bodyJson(request);}catch{return json(400,{error:"invalid_request"});}
   if(input?.confirm!==true)return json(400,{error:"confirmation_required"});
   if(session.expiresAt<=Date.now())return clearCookie(json(401,{authenticated:false}));
   const result=await authRequest(env,"/logout?scope=others",{method:"POST",token:session.accessToken});
   if(!result.ok)return json(result.status===429?429:503,{error:result.status===429?"rate_limited":"unavailable"});
   return json(200,{otherSessionsRevoked:true});
  }
  return json(200,{authenticated:true,user:identity(user),expiresIn:Math.max(0,Math.floor((session.expiresAt-Date.now())/1000)),...(canRenew(env,session)?{refreshable:true}:{})});
 }catch{return json(503,{error:"unavailable"});}
}
