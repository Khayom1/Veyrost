// Isolated server-only password-session pilot. Supabase owns authentication.
// Supports password login with existing TOTP factors; no enrollment, OAuth, signup or refresh yet.
export const SESSION_COOKIE="__Host-veyrost-account";
export const SESSION_TTL=600;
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
function identity(user){if(!user||typeof user.id!=="string"||!user.id||!user.email_confirmed_at||typeof user.email!=="string")return null;return {id:user.id,email:user.email};}
function needsMfa(user){return !Array.isArray(user?.factors)||user.factors.some(f=>f.status==="verified");}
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
 constructor(ctx){this.ctx=ctx;}
 async fetch(request){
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
  if(path==="/delete"&&request.method==="POST"){await storage.deleteAll();return json(200,{ok:true});}
  return json(404,{error:"not_found"});
 }
 async alarm(){await this.ctx.storage.deleteAll();}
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
 if(!["/api/session/login","/api/session","/api/session/logout"].includes(path))return json(404,{error:"not_found"});
 const expected=path==="/api/session"?"GET":"POST";
 if(request.method!==expected)return json(405,{error:"method_not_allowed"});
 if(expected==="POST"&&request.headers.get("Origin")!==origin)return json(403,{error:"origin_required"});
 if(url.search)return json(400,{error:"unexpected_query"});
 const handle=readCookie(request);
 try{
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
    if(!identity(user)||!Array.isArray(user.factors)){await revoke(env,token);return json(403,{error:"additional_verification_required"});}
    if(needsMfa(user)){
     const initialId=user.id;
     const second=await verifyExistingTotp(env,token,user,input.mfaCode);
     if(second.error){await revoke(env,token);return json(second.status,{error:second.error});}
     issued=second.issued;token=issued.access_token;
     const confirmed=await authRequest(env,"/user",{token});
     if(!confirmed.ok)throw Error("MFA verification failed");
     user=await confirmed.json();
     if(!identity(user)||user.id!==initialId||!hasAal2(token,user))throw Error("MFA assurance not verified");
    }
    const age=Math.min(SESSION_TTL,Math.floor(issued.expires_in)-10);
    if(age<1)throw Error("expired");
    const next=newHandle();
    const stored=await getObject(env,next).fetch("https://internal/create",{method:"POST",body:JSON.stringify({accessToken:token,expiresAt:Date.now()+age*1000})});
    if(stored.status!==201)throw Error("storage unavailable");
    const response=json(200,{authenticated:true,user:identity(user),expiresIn:age});
    response.headers.set("Set-Cookie",sessionCookie(next,age));return response;
   }catch{try{await revoke(env,token);}catch{}return json(503,{error:"unavailable"});}
  }
  const session=await load(env,handle);
  if(!session)return clearCookie(json(path==="/api/session"?401:200,{authenticated:false}));
  if(path==="/api/session/logout"){
   if(!await revoke(env,session.accessToken))return json(503,{error:"unavailable"});
   await remove(env,handle);return clearCookie(json(200,{authenticated:false}));
  }
  const verified=await authRequest(env,"/user",{token:session.accessToken});
  if(verified.status===401||verified.status===403){await remove(env,handle);return clearCookie(json(401,{authenticated:false}));}
  if(!verified.ok)return json(503,{error:"unavailable"});
  const user=await verified.json();
  if(!identity(user)||!Array.isArray(user.factors)||(needsMfa(user)&&!hasAal2(session.accessToken,user))){await revoke(env,session.accessToken);await remove(env,handle);return clearCookie(json(403,{error:"additional_verification_required"}));}
  return json(200,{authenticated:true,user:identity(user),expiresIn:Math.max(0,Math.floor((session.expiresAt-Date.now())/1000))});
 }catch{return json(503,{error:"unavailable"});}
}
