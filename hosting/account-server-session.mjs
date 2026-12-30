import {recoveryBody,consumeRecoveryProof,RECOVERY_REQUEST_SCOPE} from "./account-recovery-requests.mjs";
import {privacyInput,privacyAuthority} from "./account-privacy-requests.mjs";
// Isolated server-side sessions. Only the configured first-party Auth project issues identities.
export const SESSION_COOKIE="__Host-veyrost-account";
export const SESSION_TTL=600;
const ABSOLUTE_TTL=8*60*60;
const RENEW_WINDOW=90;
function canRenew(env,session){return env?.ACCOUNT_TEST_REFRESH==='true'&&typeof session?.refreshToken==='string'&&session.refreshToken.length>0&&Number.isFinite(session.absoluteExpiresAt)&&session.absoluteExpiresAt>session.expiresAt+RENEW_WINDOW*1000;}
const origin="https://account.veyrost.com";
const tokenPattern=/^[a-f0-9]{64}$/;
const projectPattern=/^https:\/\/[a-z0-9]{20}\.supabase\.co$/;
const forbiddenProduction="https://ausqyjwouxfkbnzbyogf.supabase.co";
function json(status,value){return Response.json(value,{status,headers:{"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","X-Robots-Tag":"noindex, nofollow","Referrer-Policy":"no-referrer","Content-Security-Policy":"default-src 'none'; frame-ancestors 'none'"}});}
function sessionCookie(value,age){return SESSION_COOKIE+"="+value+"; Path=/; Max-Age="+age+"; Secure; HttpOnly; SameSite=Lax";}
function clearCookie(response){response.headers.set("Set-Cookie",sessionCookie("",0));return response;}
function readCookie(request){const values=(request.headers.get("Cookie")||"").split(";").map(x=>x.trim()).filter(x=>x.startsWith(SESSION_COOKIE+"=")).map(x=>x.slice(SESSION_COOKIE.length+1));return values.length===1&&tokenPattern.test(values[0])?values[0]:null;}
function newHandle(){return Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,"0")).join("");}
async function boundedBytes(message,limit,signal,timeout=8000){
 const reader=message.body?.getReader();
 if(!reader)throw Error("missing body");
 let timer,interrupt,finished=false;
 const stopped=new Promise((_,reject)=>{
  interrupt=()=>reject(Error("body unavailable"));
  timer=setTimeout(interrupt,timeout);
  signal?.addEventListener("abort",interrupt,{once:true});
 });
 try{
  const chunks=[];let size=0;
  while(true){
   if(signal?.aborted)throw Error("cancelled");
   const {value,done}=await Promise.race([reader.read(),stopped]);
   if(done){finished=true;break;}
   size+=value.byteLength;
   if(size>limit)throw Error("body size");
   chunks.push(value);
  }
  const bytes=new Uint8Array(size);let offset=0;
  for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
  return bytes;
 }finally{
  clearTimeout(timer);signal?.removeEventListener("abort",interrupt);
  if(!finished)void reader.cancel().catch(()=>{});
  reader.releaseLock();
 }
}
async function bodyJson(request){
 if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get("Content-Type")||""))throw Error("content type");
 const length=request.headers.get("Content-Length");
 if(length!==null&&(!/^(0|[1-9]\d{0,3})$/.test(length)||Number(length)>8192))throw Error("body size");
 const bytes=await boundedBytes(request,8192,request.signal);
 if(length!==null&&Number(length)!==bytes.length)throw Error("length mismatch");
 return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));
}
export function isPilotConfigured(env){return env.ACCOUNT_SERVER_PILOT==="true"&&projectPattern.test(env.ACCOUNT_TEST_AUTH_ORIGIN||"")&&env.ACCOUNT_TEST_AUTH_ORIGIN!==forbiddenProduction&&typeof env.ACCOUNT_TEST_PUBLISHABLE_KEY==="string"&&env.ACCOUNT_TEST_PUBLISHABLE_KEY.startsWith("sb_publishable_")&&!!env.ACCOUNT_SESSIONS;}
// Workers supports manual redirect handling only. Do not resend a request
// or forward credentials to a redirect target on any runtime.
async function fixedFetch(url,options){
 let redirect="error";
 try{new Request(url,{redirect});}catch{redirect="manual";}
 const response=await fetch(url,{...options,redirect});
 if(response.status>=300&&response.status<400)throw Error("redirect rejected");
 if(!response.body||url.startsWith("https://api.pwnedpasswords.com/"))return response;
 // GoTrue enrollment embeds a QR SVG. Only the validated ID and secret leave this handler.
 const enrollment=options.method==="POST"&&new URL(url).pathname==="/auth/v1/factors";
 const bytes=await boundedBytes(response,enrollment?1048576:262144,options.signal);
 return new Response(bytes,{status:response.status,headers:{"Content-Type":"application/json"}});
}
async function authRequest(env,path,{method="GET",token,body}={}){
 const headers=new Headers({apikey:env.ACCOUNT_TEST_PUBLISHABLE_KEY,Accept:"application/json"});
 if(token)headers.set("Authorization","Bearer "+token);
 if(body!==undefined)headers.set("Content-Type","application/json");
 return fixedFetch(env.ACCOUNT_TEST_AUTH_ORIGIN+"/auth/v1"+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(8000)});
}
async function revoke(env,token){const r=await authRequest(env,"/logout?scope=local",{method:"POST",token});return r.ok||r.status===401||r.status===403;}
const emailOps=new Set(["/api/session/signup","/api/session/confirm","/api/session/recover","/api/session/reset"]);
function emailInput(input){return typeof input?.email==="string"&&input.email.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email)?input.email.toLowerCase():null;}
function captchaInput(input){return typeof input?.captchaToken==="string"&&input.captchaToken.length>0&&input.captchaToken.length<=4096;}
function safePassword(value){return !/[\u0000\uD800-\uDFFF]/u.test(value);}
function newPassword({password,email}){
 if(typeof password!=="string"||!safePassword(password)||Array.from(password).length<12||new TextEncoder().encode(password).length>72)return false;
 // Compare only. Never normalize or truncate the credential sent to Auth.
 const comparable=password.normalize("NFKC").trim().toLowerCase();
 if(!comparable||comparable===email.toLowerCase()||comparable===email.split("@")[0].toLowerCase())return false;
 return !/^(?:(.{1,4})\1{2,}|(?:password|qwerty|letmein|veyrost)[\d\W]*|123456789012(?:34567890)?)$/u.test(comparable);
}
// Supplemental, opt-in breach screening for new passwords only. The Auth API
// is still responsible for its own policy; this is not native leaked-password protection.
async function screenNewPassword(env,password){
 if(env.ACCOUNT_TEST_BREACH_SCREEN!=="true")return "clear";
 const controller=new AbortController();
 let timer;
 const lookup=async()=>{
  try{
   const digest=await crypto.subtle.digest("SHA-1",new TextEncoder().encode(password));
   const hash=Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,"0")).join("").toUpperCase();
   if(controller.signal.aborted)return "unavailable";
   const response=await fixedFetch("https://api.pwnedpasswords.com/range/"+hash.slice(0,5),{method:"GET",headers:{"Add-Padding":"true",Accept:"text/plain"},credentials:"omit",cache:"no-store",signal:controller.signal});
   if(response.status!==200||!/^text\/plain(?:\s*;|$)/i.test(response.headers.get("content-type")||"")||!response.body)return "unavailable";
   const reader=response.body.getReader();
   let size=0;const chunks=[];
   try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>512*1024){void reader.cancel().catch(()=>{});return "unavailable";}chunks.push(value);}}finally{reader.releaseLock();}
   const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
   const entries=new TextDecoder("utf-8",{fatal:true}).decode(bytes).replace(/\r?\n$/,"").split(/\r?\n/);
   const seen=new Set();let matched=false;
   for(const entry of entries){
    const match=/^([A-F0-9]{35}):(0|[1-9]\d{0,15})$/.exec(entry);
    if(!match||seen.has(match[1])||!Number.isSafeInteger(Number(match[2])))return "unavailable";
    seen.add(match[1]);if(match[1]===hash.slice(5)&&Number(match[2])>0)matched=true;
   }
   return matched?"compromised":"clear";
  }catch{return "unavailable";}
 };
 try{return await Promise.race([lookup(),new Promise(resolve=>{timer=setTimeout(()=>{controller.abort();resolve("unavailable");},3000);})]);}
 finally{clearTimeout(timer);controller.abort();}
}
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
  if(signup){const verdict=await screenNewPassword(env,input.password);if(verdict!=="clear")return json(verdict==="compromised"?400:503,{error:verdict==="compromised"?"password_policy":"unavailable"});}
  const payload=signup?{email,password:input.password,gotrue_meta_security:security}:{email,gotrue_meta_security:security};
  const r=await authRequest(env,(signup?"/signup":"/recover")+"?redirect_to="+encodeURIComponent(origin+"/account"),{method:"POST",body:payload});
  if(r.status===429)return json(429,{error:"rate_limited"});
  if(r.status>=500)return json(503,{error:"unavailable"});
  if(r.status===400){
   const failure=await r.json().catch(()=>null);
   if(failure?.error_code==="captcha_failed")return json(403,{error:"captcha"});
  }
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
 if(recovery){const verdict=await screenNewPassword(env,input.password);if(verdict!=="clear")return json(verdict==="compromised"?400:503,{error:verdict==="compromised"?"password_policy":"unavailable"});}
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
   const second=await verifyExistingTotp(env,token,user,input.mfaCode,input.factorId);
   if(second.error)return json(second.status,{error:second.error==="mfa_code_required"||second.error==="mfa_invalid"?"recovery_mfa_retry":second.error});
   token=second.issued.access_token;
   const confirmed=await authRequest(env,"/user",{token});
   if(!confirmed.ok)throw Error("MFA verification failed");
   user=await confirmed.json();
   if(!identity(user)||!validFactors(user)||!needsMfa(user)||user.id!==previousId||user.email.toLowerCase()!==email||!hasAal2(token,user))throw Error("MFA assurance not verified");
  }
  const updated=await authRequest(env,"/user",{method:"PUT",token,body:{password:input.password}});
  if(!updated.ok)return json(updated.status===429?429:updated.status>=500?503:400,{error:updated.status===429?"rate_limited":updated.status>=500?"unavailable":"password_policy"});
  // A successful password update is not undone if the global revocation request fails.
  let localClosed=false;
  try{await closeDevices(env,user.id);localClosed=true;}catch{}
  let sessionsRevoked=false;
  try{const out=await authRequest(env,"/logout?scope=global",{method:"POST",token});sessionsRevoked=out.ok&&localClosed;}catch{}
  return json(200,{passwordChanged:true,sessionsRevoked});
 }finally{try{await revoke(env,token);}catch{}}
}
function identity(user){if(!user||typeof user.id!=="string"||!user.id||!user.email_confirmed_at||!emailInput(user))return null;return {id:user.id,email:user.email};}
// Auth's first-party /user response omits an empty factors array (Go JSON omitempty).
// Only first-party Auth grants can create a session. Never accept scoped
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
async function verifyExistingTotp(env,token,user,code,factorId){
 const candidates=user.factors.filter(f=>f.status==="verified"&&f.factor_type==="totp"&&uuid.test(f.id));
 const factor=factorId?candidates.find(f=>f.id===factorId):candidates[0];
 if(!factor)return {error:"additional_verification_required",status:403};
 if(!code)return {error:"mfa_code_required",status:403,factors:candidates.map(f=>f.id)};
 return verifyTotp(env,token,factor,code);
}
async function verifyTotp(env,token,factor,code){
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
  if(path==="/privacy"&&request.method==="POST"){
   if(!this.env||!isPilotConfigured(this.env)||this.env.ACCOUNT_TEST_PRIVACY!=="true"||!this.env.ACCOUNT_PRIVACY)return json(404,{error:"not_found"});
   const session=await storage.get("session");
   if(!session||session.revocationPending||session.expiresAt<=Date.now())return json(401,{error:"reauthentication_required"});
   let input;try{input=await bodyJson(request);}catch{return json(400,{error:"invalid_request"});}
   if(!privacyInput(input))return json(400,{error:"invalid_request"});
   try{
    // Keep this live check and ledger operation in the same serialized session
    // queue as logout and refresh. The ledger never receives an Auth credential.
    const checked=await authRequest(this.env,"/user",{token:session.accessToken});
    if(!checked.ok)return json(checked.status===401||checked.status===403?401:503,{error:checked.status===401||checked.status===403?"reauthentication_required":"unavailable"});
    const user=await checked.json();
    if(!identity(user)||user.id!==session.userId||!validFactors(user)||((session.requireAal2||needsMfa(user))&&!hasAal2(session.accessToken,user)))return json(403,{error:"additional_verification_required"});
    const sensitive=input.operation!=="list";
    if(sensitive&&!recentLogin(session))return json(403,{error:"reauthentication_required"});
    const authority=privacyAuthority(session,user,this.env.ACCOUNT_TEST_AUTH_ORIGIN,sensitive);
    if(!authority)return json(403,{error:sensitive?"privacy_mfa_required":"additional_verification_required"});
    const ledger=this.env.ACCOUNT_PRIVACY.get(this.env.ACCOUNT_PRIVACY.idFromName("privacy:"+user.id));
    const controller=new AbortController();
    const remaining=Math.max(1,authority.validUntil-Date.now());let timer;
    const expired=new Promise(resolve=>{timer=setTimeout(()=>{controller.abort();resolve(json(503,{error:"unavailable"}));},remaining);});
    try{
     const work=(async()=>{
      const response=await ledger.fetch("https://privacy.internal/dispatch",{method:"POST",redirect:"manual",headers:{"Content-Type":"application/json"},body:JSON.stringify({input,authority}),signal:controller.signal});
      // A 5xx, rejected fetch or incomplete response does not establish that
      // the remote Durable Object stopped executing its authorized request.
      if(![200,400,403,404,409,429].includes(response.status)){void response.body?.cancel().catch(()=>{});throw Error("ambiguous ledger response");}
      const bytes=await boundedBytes(response,131072,controller.signal,remaining);
      const value=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));
      if(response.ok&&value?.subject!==user.id)throw Error("ledger owner mismatch");
      return json(response.status,value);
     })().catch(async()=>{
      controller.abort();
      return await expired;
     });
     // Keep logout behind the lease on EVERY ambiguous transport/read failure.
     // Abort is advisory: the ledger may still hash or finish its transaction.
     return await Promise.race([work,expired]);
    }finally{clearTimeout(timer);controller.abort();}
   }catch{return json(503,{error:"unavailable"});}
  }
  if(path==="/budget"&&request.method==="POST"){
   const {limit}=await request.json(),now=Date.now();
   const previous=await storage.get("session");
   const hits=(previous?.hits||[]).filter(at=>at>now-60000);
   if(hits.length>=limit)return json(429,{error:"rate_limited"});
   hits.push(now);
   await storage.put("session",{hits,expiresAt:now+60000});
   await storage.setAlarm(now+60000);
   return json(200,{});
  }
  if(path==="/take"&&request.method==="POST"){
   const data=await storage.get("session");
   const {state}=await request.json();
   if(!data||state!==data.state)return json(404,{});
   await storage.deleteAll();
   return data?.expiresAt>Date.now()?json(200,data):json(404,{});
  }
  if(path==="/bind-factor"&&request.method==="POST"){
   const session=await storage.get("session");
   if(!session||session.revocationPending||session.expiresAt<=Date.now())return json(401,{});
   const {id}=await request.json();
   if(!uuid.test(id))return json(400,{});
   await storage.put("session",{...session,pendingFactor:id});
   return json(200,{});
  }
  if(path==="/directory"&&request.method==="POST"){
   const {add,drop}=await request.json();
   return storage.transaction(async txn=>{
    const entries=(await txn.get("session"))?.entries??[];
    const live=entries.filter(e=>e.until>Date.now()&&e.handle!==drop);
    if(add){
     if(live.length>=20)return json(429,{});
     live.push(add);
    }
    const expiresAt=Math.max(Date.now()+1000,...live.map(e=>e.until));
    await txn.put("session",{entries:live,expiresAt});
    await txn.setAlarm(expiresAt);
    return json(200,live);
   });
  }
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
   if(previous.revocationPending)return json(401,{error:"reauthentication_required"});
   if(!canRenew(env,previous))return json(409,{error:"reauthentication_required"});
   let session=previous;
   try{
    // Serialize rotation and deduplicate early/concurrent renewal. Never return
    // upstream tokens to the browser. An ambiguous failure closes this pilot session.
    if(previous.expiresAt-Date.now()<=RENEW_WINDOW*1000){
     const upstream=await authRequest(env,"/token?grant_type=refresh_token",{method:"POST",body:{refresh_token:previous.refreshToken}});
     if(!upstream.ok)throw Error("renewal rejected");
     const issued=await upstream.json();
     if(issued.refresh_token===previous.refreshToken||typeof issued.access_token!=="string"||!issued.access_token||typeof issued.refresh_token!=="string"||!issued.refresh_token||!Number.isFinite(issued.expires_in))throw Error("invalid renewal");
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
  if((path==="/revoke-device"||path==="/block-device")&&request.method==="POST"){
   const {owner}=await request.json();
   const session=await storage.get("session");
   if(!session)return json(200,{ok:true});
   if(typeof owner!=="string"||session.userId!==owner)return json(403,{error:"owner_mismatch"});
   if(!this.env||!isPilotConfigured(this.env))return json(503,{error:"unavailable"});
   // Disable local access before attempting upstream logout. Keep only
   // the server-side evidence needed for retry, and never rotate this grant again.
   if(!session.revocationPending){
    const {refreshToken,...retained}=session;
    await storage.put("session",{...retained,revocationPending:true});
   }
   // Bulk logout prepares every selected object before any upstream request.
   // This shares the owner check and serialized refresh boundary above.
   if(path==="/block-device")return json(200,{ok:true});
   try{
    if(!await revoke(this.env,session.accessToken))return json(503,{error:"unavailable"});
   }catch{return json(503,{error:"unavailable"});}
   await storage.deleteAll();
   return json(200,{ok:true});
  }
  if(path==="/delete"&&request.method==="POST"){await storage.deleteAll();return json(200,{ok:true});}
  return json(404,{error:"not_found"});
 }
 alarm(){return this.serial(async()=>{const session=await this.ctx.storage.get('session');if(session&&session.expiresAt>Date.now()){await this.ctx.storage.setAlarm(session.expiresAt);return;}await this.ctx.storage.deleteAll();});}
}
async function load(env,handle,includePending=false){
 if(!handle)return null;
 const result=await getObject(env,handle).fetch("https://internal/read");
 if(result.status===404)return null;
 if(!result.ok)throw Error("storage unavailable");
 const session=await result.json();
 if(!session||typeof session.accessToken!=="string"||!Number.isFinite(session.expiresAt)||session.expiresAt<=Date.now()||(session.revocationPending&&!includePending))return null;
 return session;
}
async function remove(env,handle){if(handle){const result=await getObject(env,handle).fetch("https://internal/delete",{method:"POST"});if(!result.ok)throw Error("storage unavailable");}}
export async function handleAccountSession(request,env){
 const url=new URL(request.url);
 if(url.origin!==origin||!isPilotConfigured(env))return json(404,{error:"not_found"});
 const path=url.pathname;
 if(path.startsWith("/api/session/oauth/")){
  try{return await oauth(request,env,url);}catch{return json(503,{error:"unavailable"});}
 }
 const recoveryPath=path==="/api/session/recovery-request";
 const management=["privacy","export","profile","password","grants","revoke-grant","devices","disconnect","enroll","activate","remove","consent"].find(name=>path==="/api/session/"+name);
 if(!["/api/session/login","/api/session","/api/session/logout","/api/session/logout-others","/api/session/refresh"].includes(path)&&!management&&!emailOps.has(path)&&!recoveryPath)return json(404,{error:"not_found"});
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
  if(recoveryPath){
   if(env.ACCOUNT_TEST_RECOVERY_REQUESTS!=="true"||env.ACCOUNT_TEST_EMAIL_OPS!=="true"||!env.ACCOUNT_TEST_TURNSTILE_SECRET||!env.ACCOUNT_RECOVERY)return json(404,{error:"not_found"});
   if(await load(env,handle))return json(409,{error:"already_signed_in"});
   let input;try{input=recoveryBody(await bodyJson(request));}catch{}
   if(!input)return json(400,{error:"invalid_request"});
   // Auth's /verify endpoint is not its CAPTCHA middleware boundary. Verify
   // this action's single-use Turnstile token ourselves before consuming the OTP.
   const ip=request.headers.get("CF-Connecting-IP")||"";
   if(!/^[0-9a-f:.]{3,64}$/i.test(ip))return json(503,{error:"unavailable"});
   const captcha=await fixedFetch("https://challenges.cloudflare.com/turnstile/v0/siteverify",{method:"POST",body:new URLSearchParams({secret:env.ACCOUNT_TEST_TURNSTILE_SECRET,response:input.captchaToken,remoteip:ip}),signal:AbortSignal.timeout(5000)});
   if(!captcha.ok)return json(503,{error:"unavailable"});
   const verdict=await captcha.json();
   if(verdict.success!==true||verdict.hostname!=="account.veyrost.com")return json(403,{error:"captcha"});
   const proof=await consumeRecoveryProof(env.ACCOUNT_TEST_AUTH_ORIGIN,input,(path,options)=>authRequest(env,path,options),async token=>(await authRequest(env,"/logout?scope=local",{method:"POST",token})).ok);
   if(!proof.authority)return json(proof.status,{error:proof.error});
   // The provider's temporary recovery session has already been revoked. This
   // capability can only record/read/cancel request metadata, never recover MFA.
   return await dispatchRecovery(env,input.request,proof.authority);
  }
  if(emailOps.has(path)){
   if(await load(env,handle))return json(409,{error:"already_signed_in"});
   return await emailLifecycle(request,env,path);
  }
  if(path==="/api/session/login"){
   // Explicit logout first: don't silently replace or orphan an existing session.
   if(await load(env,handle))return json(409,{error:"already_signed_in"});
   let input;try{input=await bodyJson(request);}catch{return json(400,{error:"invalid_request"});}
   if(!input||typeof input.email!=="string"||typeof input.password!=="string"||typeof input.captchaToken!=="string"||input.email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email)||!safePassword(input.password)||input.password.length<1||new TextEncoder().encode(input.password).length>72||!input.captchaToken||input.captchaToken.length>4096||(input.mfaCode!==undefined&&input.mfaCode!==""&&(typeof input.mfaCode!=="string"||!/^[0-9]{6}$/.test(input.mfaCode))))return json(400,{error:"invalid_request"});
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
     const second=await verifyExistingTotp(env,token,user,input.mfaCode,input.factorId);
     if(second.error){await revoke(env,token);return json(second.status,{error:second.error,factors:second.factors});}
     issued=second.issued;token=issued.access_token;
     const confirmed=await authRequest(env,"/user",{token});
     if(!confirmed.ok)throw Error("MFA verification failed");
     user=await confirmed.json();
     if(!identity(user)||!validFactors(user)||!needsMfa(user)||user.id!==initialId||!hasAal2(token,user))throw Error("MFA assurance not verified");
    }
    return await establish(request,env,user,issued);
   }catch{try{await revoke(env,token);}catch{}return json(503,{error:"unavailable"});}
  }
  const session=await load(env,handle,path==="/api/session/logout");
  if(!session)return clearCookie(json(path==="/api/session/logout"?200:401,{authenticated:false}));
  if(path==="/api/session/logout"){
   // The session object disables local access before remote logout and
   // serializes revocation with refresh. A pending logout remains retryable.
   const revoked=await getObject(env,handle).fetch("https://internal/revoke-device",{method:"POST",body:JSON.stringify({owner:session.userId})});
   if(!revoked.ok)return json(503,{error:"unavailable"});
   await directory(env,session.userId,{drop:handle});return clearCookie(json(200,{authenticated:false}));
  }
  const verified=await authRequest(env,"/user",{token:session.accessToken});
  if(verified.status===401||verified.status===403){await remove(env,handle);await directory(env,session.userId,{drop:handle});return clearCookie(json(401,{authenticated:false}));}
  if(!verified.ok)return json(503,{error:"unavailable"});
  const user=await verified.json();
  if(!identity(user)||user.id!==session.userId||!validFactors(user)||((session.requireAal2||needsMfa(user))&&!hasAal2(session.accessToken,user))){await remove(env,handle);await directory(env,session.userId,{drop:handle});await revoke(env,session.accessToken);return clearCookie(json(403,{error:"additional_verification_required"}));}
  if(management){
   let input;try{input=await bodyJson(request);}catch{return json(400,{error:"invalid_request"});}
   if(!input||session.expiresAt<=Date.now())return json(400,{error:"invalid_request"});
   if(management==="privacy"){
    if(env.ACCOUNT_TEST_PRIVACY!=="true"||!env.ACCOUNT_PRIVACY)return json(404,{error:"not_found"});
    if(!privacyInput(input))return json(400,{error:"invalid_request"});
    return await getObject(env,handle).fetch("https://internal/privacy",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(input)});
   }
   return await manage(env,session,user,handle,management,input);
  }
  if(path==="/api/session/logout-others"){
   // Require an explicit user action. The upstream token fixes the account;
   // there is no client-supplied user ID, device ID or arbitrary logout scope.
   let input;try{input=await bodyJson(request);}catch{return json(400,{error:"invalid_request"});}
   if(input?.confirm!==true)return json(400,{error:"confirmation_required"});
   if(session.expiresAt<=Date.now())return clearCookie(json(401,{authenticated:false}));
   if(!recentLogin(session))return json(403,{error:"reauthentication_required"});
   const selected=await blockOtherDevices(env,user.id,handle);
   // A concurrent logout may have disabled this actor while targets drained
   // in-flight renewal. Never authorize from the earlier session snapshot.
   const current=await load(env,handle);
   if(!current||current.userId!==user.id)return clearCookie(json(401,{authenticated:false}));
   if(!recentLogin(current))return json(403,{error:"reauthentication_required"});
   const result=await authRequest(env,"/logout?scope=others",{method:"POST",token:current.accessToken});
   if(!result.ok)return json(result.status===429?429:503,{error:result.status===429?"rate_limited":"unavailable"});
   // Clean only prepared handles. A newly created session was not in this
   // revocation snapshot and must not silently lose its retry evidence.
   for(const {handle:key} of selected){await remove(env,key);await directory(env,user.id,{drop:key});}
   return json(200,{otherSessionsRevoked:true});
  }
  return json(200,{authenticated:true,user:identity(user),expiresIn:Math.max(0,Math.floor((session.expiresAt-Date.now())/1000)),...(canRenew(env,session)?{refreshable:true}:{})});
 }catch{return json(503,{error:"unavailable"});}
}

async function establish(request,env,user,issued){
    const token=issued.access_token;
    if(!token||typeof token!=="string"||!Number.isFinite(issued.expires_in))throw Error("invalid grant");
    const age=Math.min(SESSION_TTL,Math.floor(issued.expires_in)-10);
    if(age<1)throw Error("expired");
    const next=newHandle();
    const now=Date.now();
    const session={createdAt:now,accessToken:token,expiresAt:now+age*1000,userId:user.id,requireAal2:needsMfa(user)};
    if(env.ACCOUNT_TEST_REFRESH==="true"&&typeof issued.refresh_token==="string"&&issued.refresh_token){session.refreshToken=issued.refresh_token;session.absoluteExpiresAt=now+ABSOLUTE_TTL*1000;}
    const stored=await getObject(env,next).fetch("https://internal/create",{method:"POST",body:JSON.stringify(session)});
    if(stored.status!==201)throw Error("storage unavailable");
    try{
     const agent=request.headers.get("User-Agent")||"";
     const device=agent.match(/Android|iPhone|iPad|Windows|Macintosh|Linux/)?.[0]||"Browser";
     await directory(env,user.id,{add:{handle:next,id:crypto.randomUUID(),device,createdAt:now,until:session.absoluteExpiresAt||session.expiresAt}});
    }catch(error){await remove(env,next);throw error;}
    const response=json(200,{authenticated:true,user:identity(user),expiresIn:age,...(canRenew(env,session)?{refreshable:true}:{})});
    response.headers.set("Set-Cookie",sessionCookie(next,age));return response;
}
async function directory(env,id,change={}){
 const result=await getObject(env,"owner:"+id).fetch("https://internal/directory",{method:"POST",body:JSON.stringify(change)});
 if(!result.ok)throw Error("directory unavailable");
 return result.json();
}
async function closeDevices(env,userId,except,target){
 const entries=await directory(env,userId);
 const selected=entries.filter(e=>e.handle!==except&&(!target||target===e.id));
 if(target&&!selected.length)return false;
 for(const {handle} of selected){
  const session=await load(env,handle,true);
  if(session&&session.userId!==userId)throw Error("owner mismatch");
  if(target){
   const revoked=await getObject(env,handle).fetch("https://internal/revoke-device",{method:"POST",body:JSON.stringify({owner:userId})});
   if(!revoked.ok)throw Error("upstream revocation failed");
  }else await remove(env,handle);
  await directory(env,userId,{drop:handle});
 }
 return true;
}

async function blockOtherDevices(env,userId,except){
 const selected=(await directory(env,userId)).filter(entry=>entry.handle!==except);
 // The private directory holds at most twenty devices. Attempt every selected
 // object even if another is unavailable, then fail before remote revocation.
 const results=await Promise.allSettled(selected.map(async({handle})=>getObject(env,handle).fetch("https://internal/block-device",{
  method:"POST",body:JSON.stringify({owner:userId})
 })));
 if(results.some(result=>result.status!=="fulfilled"||!result.value.ok))throw Error("local revocation unavailable");
 return selected;
}

// Auth brokers the provider state. Bind our separate PKCE transaction to this browser.
const flowCookie="__Host-veyrost-flow";
function flowHandle(request){
 const matches=(request.headers.get("Cookie")||"").split(";").map(v=>v.trim()).filter(v=>v.startsWith(flowCookie+"="));
 const handle=matches[0]?.slice(flowCookie.length+1);
 return matches.length===1&&tokenPattern.test(handle)?handle:null;
}
async function saveFlow(env,response,data){
 const handle=newHandle();
 const stored=await getObject(env,"flow:"+handle).fetch("https://internal/create",{method:"POST",body:JSON.stringify({...data,expiresAt:Date.now()+300000})});
 if(stored.status!==201)throw Error("flow unavailable");
 response.headers.append("Set-Cookie",flowCookie+"="+handle+"; Path=/; Max-Age=300; Secure; HttpOnly; SameSite=Lax");
 return response;
}
async function oauth(request,env,url){
 if(env.ACCOUNT_TEST_OAUTH!=="true")return json(404,{error:"not_found"});
 const action=url.pathname.slice("/api/session/oauth/".length);
 const callback=action==="callback";
 if(!["start","callback","verify"].includes(action))return json(404,{error:"not_found"});
 if(request.method!==(callback?"GET":"POST"))return json(405,{error:"method_not_allowed"});
 if(!callback&&(request.headers.get("Origin")!==origin||url.search))return json(403,{error:"origin_required"});
 if(await load(env,readCookie(request)))return json(409,{error:"already_signed_in"});
 let input;
 if(!callback)try{input=await bodyJson(request);}catch{return json(400,{error:"invalid_request"});}
 const invalid=()=>json(400,{error:"invalid_request"});
 if(action==="start"){
  const provider=input?.provider;
  if(!["google","github"].includes(provider))return invalid();
  const verifier=newHandle(),state=newHandle();
  const authorizationId=env.ACCOUNT_TEST_SSO==="true"&&typeof input.authorizationId==="string"&&/^[a-zA-Z0-9_-]{32}$/.test(input.authorizationId)?input.authorizationId:null;
  const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(verifier));
  const challenge=btoa(String.fromCharCode(...new Uint8Array(digest))).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");
  const target=new URL("/auth/v1/authorize",env.ACCOUNT_TEST_AUTH_ORIGIN);
  target.search=new URLSearchParams({provider,scopes:provider==="github"?"user:email":"openid email profile",redirect_to:origin+"/api/session/oauth/callback?state="+state,code_challenge:challenge,code_challenge_method:"s256"});
  return saveFlow(env,json(200,{url:target.href}),{provider,verifier,state,authorizationId});
 }
 const handle=flowHandle(request);
 if(!handle)return invalid();
 const params=url.searchParams,code=params.get("code");
 if(callback&&(params.size!==2||!tokenPattern.test(params.get("state")||"")||!code||!/^[\w.-]{8,512}$/.test(code)))return invalid();
 if(!callback&&(typeof input?.mfaCode!=="string"||!/^\d{6}$/.test(input.mfaCode)))return invalid();
 const taken=await getObject(env,"flow:"+handle).fetch("https://internal/take",{method:"POST",body:JSON.stringify(callback?{state:params.get("state")}:{})});
 if(!taken.ok)return invalid();
 const flow=await taken.json();
 let issued=flow.pending;
 if(callback){
  if(!flow.verifier||flow.state!==params.get("state"))return invalid();
  const exchange=await authRequest(env,"/token?grant_type=pkce",{method:"POST",body:{auth_code:code,code_verifier:flow.verifier}});
  if(!exchange.ok)return invalid();
  issued=await exchange.json();
 }else if(!issued)return invalid();
 let token=issued.access_token;
 if(!token||typeof token!=="string")return invalid();
 let retained=false;
 try{
  const checked=await authRequest(env,"/user",{token});
  if(!checked.ok)return invalid();
  let user=await checked.json();
  if(!identity(user)||!validFactors(user)||!Array.isArray(user.identities)||!Array.isArray(user.app_metadata?.providers)||!user.app_metadata.providers.includes(flow.provider)||!user.identities.some(i=>i.provider===flow.provider&&i.user_id===user.id&&i.identity_data?.email_verified===true&&typeof i.identity_data.email==="string"&&i.identity_data.email.toLowerCase()===user.email.toLowerCase()))return invalid();
  const resume=flow.authorizationId?"authorization_id="+flow.authorizationId:"";
  if(callback&&needsMfa(user)){
   const response=await saveFlow(env,redirectAccount("?mfa=1"+(resume?"&"+resume:"")),{pending:{access_token:token},provider:flow.provider,userId:user.id});
   retained=true;
   return response;
  }
  if(!callback){
   if(flow.userId!==user.id||!needsMfa(user))return invalid();
   const result=await verifyExistingTotp(env,token,user,input.mfaCode,input.factorId);
   if(result.error)return json(result.status,{error:result.error});
   issued=result.issued;token=issued.access_token;
   const check=await authRequest(env,"/user",{token});
   if(!check.ok)return invalid();
   user=await check.json();
   if(!identity(user)||user.id!==flow.userId||!validFactors(user)||!needsMfa(user)||!hasAal2(token,user))return invalid();
  }
  const session=await establish(request,env,user,issued);
  retained=true;
  if(!callback)return session;
  const response=redirectAccount(resume?"?"+resume:"");
  response.headers.set("Set-Cookie",session.headers.get("Set-Cookie"));
  return response;
 }finally{if(!retained)await revoke(env,token);}
}
function redirectAccount(search){
 const response=json(303,{});
 response.headers.set("Location",origin+"/account"+search);
 return response;
}

function recentLogin(session){
 const elapsed=Date.now()-session.createdAt;
 return Number.isFinite(session.createdAt)&&elapsed>=0&&elapsed<=300000;
}
async function manage(env,session,user,handle,action,input){
 const token=session.accessToken;
 const invalid=()=>json(400,{error:"invalid_request"});
 const factors=(user.factors||[]).filter(f=>f.factor_type==="totp"&&uuid.test(f.id));
 if(action==="profile"&&input.name===undefined){
  const name=user.user_metadata?.full_name;
  return json(200,{name:typeof name==="string"?name.slice(0,120):"",email:user.email});
 }
 if(action==="devices"){
  const devices=[];
  for(const {handle:key,id,device,createdAt} of await directory(env,user.id)){
   const other=await load(env,key,true);
   if(other?.userId===user.id)devices.push({id,device,createdAt,current:key===handle,...(other.revocationPending?{revocationPending:true}:{})});
  }
  return json(200,{devices,factors:factors.map(({id,status})=>({id,status}))});
 }
 // Rotation does not count as a new login for sensitive actions.
 if(!recentLogin(session))return json(403,{error:"reauthentication_required"});
 if(action==="export"){
  if(input.confirm!==true||Object.keys(input).length!==1)return invalid();
  const name=user.user_metadata?.full_name;
  return json(200,{id:user.id,email:user.email,name:typeof name==="string"?name.slice(0,120):""});
 }
 if(action==="profile"){
  const name=typeof input.name==="string"?input.name.trim().normalize("NFC"):"";
  if(name.length<2||name.length>120||/[\p{Cc}\p{Cf}]/u.test(name))return invalid();
  // Never accept permissions, email, IDs or arbitrary user metadata here.
  const changed=await authRequest(env,"/user",{method:"PUT",token,body:{data:{full_name:name}}});
  if(!changed.ok)return invalid();
  const result=await changed.json();
  if(result.id!==user.id||result.user_metadata?.full_name!==name)throw Error("profile not verified");
  return json(200,{name,email:user.email});
 }
 if(action==="password")return changePassword(env,user,input);
 if(action==="grants"||action==="revoke-grant"){
  const clients=registeredClients(env);
  if(!clients.size)return json(404,{error:"not_found"});
  if(action==="revoke-grant"){
   const client=input.id;
   if(input.confirm!==true||!clients.has(client))return invalid();
   // Acknowledge invalidation in the selected product before reporting success.
   const service=env["PRODUCT_"+client.replaceAll("-","").toUpperCase()];
   if(!service)return json(503,{error:"unavailable"});
   const ack=await service.fetch("https://internal/revoke",{method:"POST",redirect:"manual",
    signal:AbortSignal.timeout(3000),headers:{"Content-Type":"application/json"},
    body:JSON.stringify({clientId:client,subject:user.id})});
   if(ack.status!==204)return json(503,{error:"unavailable"});
   const removed=await authRequest(env,"/user/oauth/grants?client_id="+client,{method:"DELETE",token});
   if(!removed.ok)throw Error("grant revocation failed");
   return json(200,{revoked:true});
  }
  const response=await authRequest(env,"/user/oauth/grants",{token});
  if(!response.ok)throw Error("grants unavailable");
  const grants=await response.json();
  if(!Array.isArray(grants))throw Error("invalid grants");
  return json(200,{grants:grants.filter(g=>clients.has(g.client?.id)).map(g=>({
   id:g.client.id,product:clients.get(g.client.id).host,scopes:g.scopes
  }))});
 }
 if(action==="disconnect"){
  if(typeof input.id!=="string"||!uuid.test(input.id)||input.confirm!==true)return invalid();
  return await closeDevices(env,user.id,handle,input.id)?json(200,{disconnected:true}):invalid();
 }
 if(action==="consent")return consent(env,user,token,input,handle);
 if(env.ACCOUNT_TEST_MFA!=="true")return json(404,{error:"not_found"});
 if(action==="enroll"){
  const response=await authRequest(env,"/factors",{method:"POST",token,body:{factor_type:"totp",issuer:"VEYROST Account",friendly_name:"Authenticator "+crypto.randomUUID().slice(0,8)}});
  if(!response.ok)return json(response.status===429?429:400,{error:response.status===429?"rate_limited":"invalid_request"});
  const factor=await response.json();
  if(!uuid.test(factor.id)||!(/^[A-Z2-7]{16,128}$/.test(factor.totp?.secret||"")))throw Error("invalid enrollment");
  const bound=await getObject(env,handle).fetch("https://internal/bind-factor",{method:"POST",body:JSON.stringify({id:factor.id})});
  if(!bound.ok)throw Error("session expired");
  return json(200,{id:factor.id,secret:factor.totp.secret});
 }
 const factor=factors.find(f=>f.id===input.id);
 if(!factor||input.confirm!==true)return invalid();
 if(action==="activate"){
  if(session.pendingFactor!==factor.id||factor.status!=="unverified"||!optionalMfa(input)||!input.mfaCode)return invalid();
  const result=await verifyTotp(env,token,factor,input.mfaCode);
  if(result.error)return json(result.status,{error:result.error});
  const elevated=result.issued.access_token;
  const check=await authRequest(env,"/user",{token:elevated});
  if(!check.ok)throw Error("verification failed");
  const updated=await check.json();
  if(!identity(updated)||updated.id!==user.id||!validFactors(updated)||!hasAal2(elevated,updated)||!updated.factors?.some(f=>f.id===factor.id&&f.status==="verified"))throw Error("factor verification failed");
  await closeDevices(env,user.id);
  await revoke(env,elevated);
 }else{
  let removalToken=token;
  if(factor.status==="verified"){
   if(!hasAal2(token,user)||!optionalMfa(input)||!input.mfaCode)return invalid();
   const proof=await verifyExistingTotp(env,token,user,input.mfaCode,input.proofFactorId||factor.id);
   if(proof.error)return json(proof.status,{error:proof.error});
   removalToken=proof.issued.access_token;
   const check=await authRequest(env,"/user",{token:removalToken});
   if(!check.ok)throw Error("verification failed");
   const current=await check.json();
   if(!identity(current)||current.id!==user.id||!validFactors(current)||!hasAal2(removalToken,current)||!current.factors?.some(f=>f.id===factor.id&&f.status==="verified"))return invalid();
  }
  const result=await authRequest(env,"/factors/"+factor.id,{method:"DELETE",token:removalToken});
  if(!result.ok)return invalid();
  await closeDevices(env,user.id);
  await revoke(env,removalToken);
 }
 return clearCookie(json(200,{signedOut:true}));
}

// Supabase OAuth Server owns code issuance, PKCE, OIDC signing, discovery and JWKS.
// A deployment may supply a single registration or an explicit server-only list.
// Ambiguous registrations disable consent instead of falling back to broader scopes.
function registeredClients(env){
 const clients=new Map(),hosts=new Set();
 if(env.ACCOUNT_TEST_SSO!=="true")return clients;
 try{
  const entries=env.ACCOUNT_TEST_CLIENTS===undefined?
   [{id:env.ACCOUNT_TEST_CLIENT_ID,redirect:env.ACCOUNT_TEST_CLIENT_CALLBACK,email:env.ACCOUNT_TEST_CLIENT_EMAIL==="true"}]:
   JSON.parse(env.ACCOUNT_TEST_CLIENTS);
  if(!Array.isArray(entries)||entries.length>32)return clients;
  for(const {id,redirect,email=false} of entries){
   const url=new URL(redirect);
   if(typeof id!=="string"||!uuid.test(id)||clients.has(id)||hosts.has(url.host)||typeof email!=="boolean"||
     !/^https:\/\/[a-z0-9.-]+\/[A-Za-z0-9/_-]+$/.test(redirect)||url.href!==redirect)return new Map();
   hosts.add(url.host);clients.set(id,{host:url.host,redirect,email});
  }
 }catch{return new Map();}
 return clients;
}
// Private service binding only. The Account cookie and Auth credentials never
// cross this boundary. An approval is bound to one code, subject and client.
const studioCallback="https://studio.veyrost.com/auth/callback";
const codeKey=async code=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(code))),n=>n.toString(16).padStart(2,"0")).join("");
function studioAssurance(token,user){
 if(!hasAal2(token,user)||!validFactors(user)||user.is_anonymous===true||user.deleted_at||
    !user.factors?.some(f=>f.status==="verified"&&f.factor_type==="totp"))return null;
 const claims=JSON.parse(atob(token.split(".")[1].replace(/-/g,"+").replace(/_/g,"/")));
 if(Object.hasOwn(claims,"client_id")||!uuid.test(claims.session_id)||!Array.isArray(claims.amr))return null;
 const at=Math.max(...claims.amr.filter(a=>a.method==="totp"&&Number.isSafeInteger(a.timestamp)).map(a=>a.timestamp*1000));
 return at<=Date.now()&&at>Date.now()-300000?at:null;
}
export function studioAccountBinding(env){
 return {async fetch(request){
  const deny=()=>json(403,{error:"access_denied"});
  try{
   if(request.url!=="https://internal/studio/verify"||request.method!=="POST"||!isPilotConfigured(env))return deny();
   const {proof,clientId,subject}=await bodyJson(request);
   const client=registeredClients(env).get(clientId);
   if(!tokenPattern.test(proof)||!uuid.test(subject)||client?.redirect!==studioCallback||client.email)return deny();
   const response=await getObject(env,"studio:"+proof).fetch("https://internal/read");
   if(!response.ok)return deny();
   const approval=await response.json();
   if(approval.subject!==subject||approval.clientId!==clientId||!tokenPattern.test(approval.handle))return deny();
   const session=await load(env,approval.handle);
   if(!session||session.userId!==subject)return deny();
   const token=session.accessToken;
   const [profile,grants]=await Promise.all([authRequest(env,"/user",{token}),authRequest(env,"/user/oauth/grants",{token})]);
   if(!profile.ok||!grants.ok)return deny();
   const user=await profile.json();
   if(!identity(user)||user.id!==subject||studioAssurance(token,user)!==approval.mfaAt)return deny();
   const matches=(await grants.json()).filter(g=>g.client?.id===clientId);
   if(matches.length!==1||matches[0].scopes?.length!==1||matches[0].scopes[0]!=="openid")return deny();
   const current=await load(env,approval.handle);
   if(current?.accessToken!==token||approval.expiresAt<=Date.now())return deny();
   return json(200,{subject,clientId,mfaAt:approval.mfaAt,expiresAt:Math.min(current.expiresAt,approval.expiresAt)});
  }catch{return deny();}
 }};
}

async function consent(env,user,token,input,handle){
 const clients=registeredClients(env);
 if(!clients.size)return json(404,{error:"not_found"});
 const denied=()=>json(403,{error:"invalid_request"});
 if(typeof input.authorizationId!=="string"||!/^[a-zA-Z0-9_-]{32}$/.test(input.authorizationId)||!["inspect","approve","deny"].includes(input.action))return denied();
 const path="/oauth/authorizations/"+input.authorizationId;
 const r=await authRequest(env,path,{token});
 if(!r.ok)return denied();
 const details=await r.json();
 const client=details.client?.id,registration=clients.get(client);
 if(!registration)return denied();
 const {redirect,email}=registration;
 if(details.authorization_id!==input.authorizationId||details.client?.id!==client||details.user?.id!==user.id||details.redirect_uri!==redirect||typeof details.scope!=="string")return denied();
 const scopes=details.scope.split(" ");
 const permitted=email?["openid","email"]:["openid"];
 if(!scopes.includes("openid")||new Set(scopes).size!==scopes.length||!scopes.every(s=>permitted.includes(s)))return denied();
 if(input.action==="inspect"){
  const result={client,redirect,scopes};
  if(redirect===studioCallback){
   if(email)return denied();
   // Only the signed-in subject of this exact registered Studio approval can
   // see this guidance. Inspection never grants consent or extends the flow.
   result.studioMfa=studioAssurance(token,user)?"ready":env.ACCOUNT_TEST_MFA!=="true"?"unavailable":
    user.factors?.some(f=>f.status==="verified"&&f.factor_type==="totp")?"reauthenticate":"enroll";
  }
  return json(200,result);
 }
 if(input.subject!==user.id)return denied();
 const studio=redirect===studioCallback&&input.action==="approve";
 const mfaAt=studio?studioAssurance(token,user):null;
 if(studio&&(email||!mfaAt||!tokenPattern.test(handle)))return denied();
 const result=await authRequest(env,path+"/consent",{token,method:"POST",body:{action:input.action}});
 if(!result.ok)return denied();
 const location=new URL((await result.json()).redirect_url);
 if(location.origin+location.pathname!==redirect||location.username||location.password||location.hash)return denied();
 const params=location.searchParams;
 if(params.has("iss")&&params.get("iss")!==env.ACCOUNT_TEST_AUTH_ORIGIN+"/auth/v1")return denied();
 if(!params.get("state")||!params.get(input.action==="approve"?"code":"error")||params.has(input.action==="approve"?"error":"code"))return denied();
 for(const key of params.keys())if(!["code","state","error","error_description","error_uri","iss"].includes(key)||params.getAll(key).length!==1)return denied();
 if(studio){
  const proof=await codeKey(params.get("code"));
  const receipt=await getObject(env,"studio:"+proof).fetch("https://internal/create",{method:"POST",
   body:JSON.stringify({handle,clientId:client,subject:user.id,mfaAt,expiresAt:mfaAt+300000})});
  if(receipt.status!==201)return denied();
 }
 return json(200,{url:location.href});
}

// The edge provides CF-Connecting-IP. Do not use proxy chains from a caller.
// Only rotating, one-minute counters live in the isolated Durable Object namespace.
export async function boundedSession(request,env){
 const path=new URL(request.url).pathname;
 if(request.method!=="POST"&&!path.endsWith("/oauth/callback"))return handleAccountSession(request,env);
 const ip=request.headers.get("CF-Connecting-IP");
 if(!ip||!/^[a-f0-9:.]{2,45}$/i.test(ip))return json(503,{error:"unavailable"});
 const sensitive=/\/(login|signup|recover|recovery-request|confirm|reset|password|activate|enroll|remove|privacy|oauth\/(?:verify|start|callback))$/.test(path);
 try{
  const key=new TextEncoder().encode((path==="/api/session/privacy"?"privacy":path==="/api/session/recovery-request"?"recovery-request":sensitive?"auth":"manage")+":"+ip.toLowerCase());
  const digest=await crypto.subtle.digest("SHA-256",key);
  const name="budget:"+btoa(String.fromCharCode(...new Uint8Array(digest)));
  const result=await getObject(env,name).fetch("https://internal/budget",{method:"POST",body:JSON.stringify({limit:sensitive?12:60})});
  if(result.status===429){
   const denied=json(429,{error:"rate_limited"});
   denied.headers.set("Retry-After","60");
   return denied;
  }
  if(!result.ok)throw Error("budget unavailable");
  if(path==="/api/session/oauth/start"){
   if(request.headers.get("Origin")!==origin)return json(403,{error:"origin_required"});
   if(!env.ACCOUNT_TEST_TURNSTILE_SECRET||env.ACCOUNT_TEST_OAUTH!=="true")return json(404,{error:"not_found"});
   let input;
   try{input=await bodyJson(request.clone());}catch{return json(400,{error:"invalid_request"});}
   if(!captchaInput(input))return json(400,{error:"captcha"});
   const check=await fixedFetch("https://challenges.cloudflare.com/turnstile/v0/siteverify",{
    method:"POST",body:new URLSearchParams({secret:env.ACCOUNT_TEST_TURNSTILE_SECRET,response:input.captchaToken,remoteip:ip}),
    signal:AbortSignal.timeout(5000)});
   if(!check.ok)throw Error("verification unavailable");
   const verdict=await check.json();
   if(verdict.success!==true||verdict.hostname!==new URL(origin).hostname)return json(403,{error:"captcha"});
  }
  if(/\/(signup|reset|password)$/.test(path)&&env.ACCOUNT_TEST_BREACH_SCREEN!=="true")return json(503,{error:"unavailable"});
  return await handleAccountSession(request,env);
 }catch{return json(503,{error:"unavailable"});}
}

async function changePassword(env,user,input){
 if(env.ACCOUNT_TEST_EMAIL_OPS!=="true")return json(404,{error:"not_found"});
 const current=input.currentPassword;
 if(!captchaInput(input)||!optionalMfa(input)||typeof current!=="string"||!current||!safePassword(current)||new TextEncoder().encode(current).length>72)return json(400,{error:"invalid_request"});
 if(current===input.password||!newPassword({email:user.email,password:input.password}))return json(400,{error:"password_policy"});
 const signed=await authRequest(env,"/token?grant_type=password",{method:"POST",body:{email:user.email,password:current,gotrue_meta_security:{captcha_token:input.captchaToken}}});
 if(!signed.ok)return json(signed.status===429?429:403,{error:signed.status===429?"rate_limited":"invalid_credentials"});
 let token=(await signed.json()).access_token;
 if(!token||typeof token!=="string")throw Error("grant unavailable");
 try{
  const check=await authRequest(env,"/user",{token});
  if(!check.ok)throw Error("verification failed");
  const fresh=await check.json();
  if(!identity(fresh)||fresh.id!==user.id||fresh.email!==user.email||!validFactors(fresh)||needsMfa(fresh)!==needsMfa(user))throw Error("identity changed");
  if(needsMfa(fresh)){
   const proof=await verifyExistingTotp(env,token,fresh,input.mfaCode,input.factorId);
   if(proof.error)return json(proof.status,{error:proof.error});
   token=proof.issued.access_token;
   const verified=await authRequest(env,"/user",{token});
   if(!verified.ok)throw Error("invalid assurance");
   const elevated=await verified.json();
   if(!identity(elevated)||elevated.id!==user.id||!validFactors(elevated)||!needsMfa(elevated)||!hasAal2(token,elevated))throw Error("invalid assurance");
  }
  const verdict=await screenNewPassword(env,input.password);
  if(verdict!=="clear")return json(verdict==="compromised"?400:503,{error:verdict==="compromised"?"password_policy":"unavailable"});
  const update=await authRequest(env,"/user",{method:"PUT",token,body:{password:input.password}});
  if(!update.ok)return json(update.status>=500?503:400,{error:update.status>=500?"unavailable":"password_policy"});
  let local=false,global=false;
  try{await closeDevices(env,user.id);local=true;}catch{}
  try{global=(await authRequest(env,"/logout?scope=global",{method:"POST",token})).ok;}catch{}
  return clearCookie(json(200,{signedOut:true,passwordChanged:true,sessionsRevoked:local&&global}));
 }finally{try{await revoke(env,token);}catch{}}
}

async function dispatchRecovery(env,input,authority){
 const remaining=Math.max(1,authority.validUntil-Date.now()),controller=new AbortController();
 let timer;const deadline=new Promise(resolve=>{timer=setTimeout(()=>{controller.abort();resolve(json(503,{error:"unavailable"}));},remaining);});
 try{
  const work=(async()=>{
   const ledger=env.ACCOUNT_RECOVERY.get(env.ACCOUNT_RECOVERY.idFromName("recovery:"+authority.subject));
   const response=await ledger.fetch("https://recovery.internal/dispatch",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({input,authority}),signal:controller.signal});
   const bytes=await boundedBytes(response,4096,controller.signal,remaining);
   const result=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));
   if(response.status!==200){
    const errors=["invalid_request","recovery_proof_required","access_denied","recovery_pending","recovery_capacity","rate_limited","not_found","invalid_revision","unavailable"];
    if(![400,403,404,409,429,503].includes(response.status)||!result||Object.keys(result).length!==1||!errors.includes(result.error))throw Error("invalid ledger error");
    return json(response.status,{error:result.error});
   }
   if(!result||typeof result!=="object"||result.subject!==authority.subject||result.scope!==RECOVERY_REQUEST_SCOPE||result.execution!=="private_review_required"||
      Object.keys(result).some(k=>!["subject","scope","execution","request","created","cancelled"].includes(k)))throw Error("invalid ledger response");
   const row=result.request;
   if(row!==null&&(!row||typeof row!=="object"||Object.keys(row).sort().join(",")!=="createdAt,id,revision,status,updatedAt"||typeof row.id!=="string"||!uuid.test(row.id)||!["pending_review","cancelled"].includes(row.status)||
      row.revision!==(row.status==="pending_review"?1:2)||!Number.isSafeInteger(row.createdAt)||!Number.isSafeInteger(row.updatedAt)||row.createdAt<1||row.updatedAt<row.createdAt||row.updatedAt>Date.now()))throw Error("invalid request projection");
   if(row===null&&input.operation!=="status")throw Error("missing request");
   if(Object.hasOwn(result,"created")&&typeof result.created!=="boolean"||Object.hasOwn(result,"cancelled")&&result.cancelled!==true)throw Error("invalid lifecycle");
   const {subject,...publicResult}=result;
   return json(200,publicResult);
  })();
  return await Promise.race([work,deadline]);
 }catch{return json(503,{error:"unavailable"});}finally{clearTimeout(timer);}
}
