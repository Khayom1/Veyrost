import { readBoundedRequestBody } from "../_shared/request-body.ts";
import { screenNewPassword } from "../_shared/breached-password.ts";
import { createWindowLimiter, createConcurrencyLimiter } from "../_shared/rate-limit.ts";
import { allowedBrowserOrigin } from "../_shared/browser-origins.ts";
type Env = { get(name:string):string|undefined };
type AuthFetch = (url: string, init?: RequestInit) => Promise<Response>;
type Options = { env:Env; fetchImpl?: AuthFetch; breachFetchImpl?:typeof fetch; now?:()=>number; upstreamTimeoutMs?:number };
function json(data:unknown,status:number,headers:HeadersInit={}){return new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff",...headers}});}
function publicKey(env:Env):string{
  const direct=env.get("SUPABASE_PUBLISHABLE_KEY")||env.get("VEYROST_SUPABASE_PUBLISHABLE_KEY");if(direct)return direct;
  const raw=env.get("SUPABASE_PUBLISHABLE_KEYS");if(raw){try{const x=JSON.parse(raw);if(typeof x.default==="string")return x.default;}catch{}}
  return env.get("SUPABASE_ANON_KEY")||"sb_publishable_ALKlho-Snz1qsAADSyiB_Q_bTUQFGsL";
}
function cors(origin:string|null,env:Env):Record<string,string>{
  const allowed=allowedBrowserOrigin(origin,env.get("VEYROST_ALLOWED_ORIGINS"));
  return {...(allowed?{"access-control-allow-origin":allowed}:{}),"access-control-allow-headers":"apikey, content-type","access-control-allow-methods":"POST, OPTIONS","access-control-max-age":"600","vary":"Origin"};
}
const MAX_AUTH_RESPONSE_BYTES=256*1024;
function discardResponse(response:Response){
  try{void response.body?.cancel().catch(()=>{});}catch{/* best effort */}
}
async function withAuthUpstream<T>(
  fetchImpl:AuthFetch,url:string,init:RequestInit,signal:AbortSignal,timeoutMs:number,
  consume:(response:Response,signal:AbortSignal,remaining:()=>number)=>Promise<T>,
):Promise<T>{
  const controller=new AbortController(),expires=performance.now()+timeoutMs;
  const remaining=()=>Math.max(0,Math.floor(expires-performance.now()));
  const abort=()=>controller.abort();
  const timer=setTimeout(abort,timeoutMs);
  signal.addEventListener("abort",abort,{once:true});
  let rejectOnAbort:()=>void=()=>{};
  try{
    if(signal.aborted)throw Error("request_cancelled");
    const interrupted=new Promise<never>((_,reject)=>{
      rejectOnAbort=()=>reject(Error("auth_upstream_timeout"));
      controller.signal.addEventListener("abort",rejectOnAbort,{once:true});
    });
    const work=(async()=>{
      const response=await fetchImpl(url,{...init,signal:controller.signal,redirect:"manual"});
      if(controller.signal.aborted||remaining()<1){discardResponse(response);throw Error("auth_upstream_timeout");}
      const value=await consume(response,controller.signal,remaining);
      if(controller.signal.aborted||remaining()<1)throw Error("auth_upstream_timeout");
      return value;
    })();
    return await Promise.race([work,interrupted]);
  }finally{
    clearTimeout(timer);signal.removeEventListener("abort",abort);
    controller.signal.removeEventListener("abort",rejectOnAbort);
    abort();
  }
}
export function createAuthHandler(options:Options){
  const fetchImpl=options.fetchImpl||fetch,now=options.now||Date.now;
  const upstreamTimeoutMs=Number.isSafeInteger(options.upstreamTimeoutMs)&&(options.upstreamTimeoutMs??0)>0?Math.min(options.upstreamTimeoutMs!,20_000):20_000;
  const limiter=createWindowLimiter({windowMs:60_000,maxEntries:10_000});
  const concurrent=createConcurrencyLimiter();
  // Separate per-account bucket across ingress IPs within this isolate. Random keyed digest
  // avoids retaining plaintext email or a stable cross-isolate identifier in quota state.
  const accountLimiter=createWindowLimiter({windowMs:60_000,maxEntries:10_000});
  const accountKey=crypto.subtle.importKey("raw",crypto.getRandomValues(new Uint8Array(32)),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  return async(req:Request):Promise<Response>=>{
    const origin=req.headers.get("origin"),ch=cors(origin,options.env);
    if(origin!==null&&!ch["access-control-allow-origin"])return json({error:"origin_not_allowed"},403,ch);
    if(req.method==="OPTIONS")return new Response("ok",{status:200,headers:ch});
    if(req.method!=="POST")return json({error:"method_not_allowed"},405,ch);
    const base=(options.env.get("SUPABASE_URL")||"").replace(/\/+$/,""),key=publicKey(options.env);
    if(!base||!key||req.headers.get("apikey")!==key){
      try{void req.body?.cancel().catch(()=>{});}catch{/* best effort */}
      return !base||!key?json({error:"auth_service_not_configured"},503,ch):json({error:"invalid_publishable_key"},401,ch);
    }
    const forwarded=req.headers.get("x-forwarded-for")||"";
    const ip=(req.headers.get("cf-connecting-ip")||forwarded.split(",").pop()||"unknown").trim().slice(0,80)||"unknown";
    const rate=limiter.consume(ip,now(),8);
    if(rate==="limited")return json({error:"rate_limit_exceeded"},429,{...ch,"retry-after":"60"});
    if(rate==="capacity")return json({error:"rate_limit_capacity_reached"},503,{...ch,"retry-after":"60"});
    const lease=concurrent.acquire(ip);
    if(lease.decision!=="allowed"){
      try{void req.body?.cancel().catch(()=>{});}catch{/* best effort */}
      return json({error:lease.decision==="limited"?"concurrent_request_limit":"concurrent_capacity_reached"},lease.decision==="limited"?429:503,{...ch,"retry-after":"2"});
    }
    try{
    const requestBody=await readBoundedRequestBody(req,16_384);
    if(!requestBody.ok)return json({error:requestBody.reason==="too_large"?"request_too_large":"invalid_body"},requestBody.reason==="too_large"?413:400,ch);
    const raw=requestBody.text;
    let input:Record<string,unknown>;try{input=JSON.parse(raw);}catch{return json({error:"invalid_json"},400,ch);}
    const action=input?.action,email=typeof input?.email==="string"?input.email.trim():"",password=typeof input?.password==="string"?input.password:"";
    if(typeof action!=="string"||!["sign_up","sign_in","refresh","sign_out"].includes(action))return json({error:"unsupported_auth_action"},400,ch);
    if(!["refresh","sign_out"].includes(String(action))&&(email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)))return json({error:"invalid_email"},400,ch);
    if(!["refresh","sign_out"].includes(String(action))&&password.length<8)return json({error:"invalid_password"},400,ch);
    let endpoint="",body:Record<string,unknown>={};
    if(action==="sign_up"||action==="sign_in"){
      if(/[\u0000\uD800-\uDFFF]/u.test(password)||new TextEncoder().encode(password).length>72)return json({error:"invalid_password"},400,ch);
      const comparable=password.normalize("NFKC").trim().toLowerCase();
      if(action==="sign_up"&&(Array.from(password).length<12||!comparable||comparable===email.toLowerCase()||
        comparable===email.split("@")[0].toLowerCase()||/^(?:(.{1,4})\1{2,}|(?:password|qwerty|letmein|veyrost)[\d\W]*|123456789012(?:34567890)?)$/u.test(comparable)))return json({error:"invalid_password"},400,ch);
      const captcha=input.captchaToken;
      if(typeof captcha!=="string"||!captcha.trim()||captcha.length>4096)return json({error:"captcha_required"},400,ch);
      try{
        const digest=await crypto.subtle.sign("HMAC",await accountKey,new TextEncoder().encode(action+"\u0000"+email.toLowerCase()));
        const identity=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");
        if(req.signal.aborted)return json({error:"invalid_body"},400,ch);
        const accountRate=accountLimiter.consume(identity,now(),action==="sign_up"?3:8);
        if(accountRate!=="allowed")return json({error:accountRate==="limited"?"rate_limit_exceeded":"rate_limit_capacity_reached"},accountRate==="limited"?429:503,{...ch,"retry-after":"60"});
      }catch{return json({error:"rate_limit_capacity_reached"},503,{...ch,"retry-after":"60"});}
      // Supplementary screening is not enforcement at the hosted Auth API.
      if(action==="sign_up"&&options.env.get("VEYROST_BREACH_SCREEN")==="true"){
        const verdict=await screenNewPassword(password,options.breachFetchImpl||fetch,req.signal);
        if(verdict!=="clear")return json({error:verdict==="compromised"?"invalid_password":"password_screen_unavailable"},verdict==="compromised"?400:503,ch);
      }
      endpoint=action==="sign_up"?"/auth/v1/signup":"/auth/v1/token?grant_type=password";
      body={email,password,gotrue_meta_security:{captcha_token:captcha}};
    }
    if(action==="refresh"){const refresh=typeof input.refresh_token==="string"?input.refresh_token:"";if(!refresh)return json({error:"refresh_token_required"},400,ch);endpoint="/auth/v1/token?grant_type=refresh_token";body={refresh_token:refresh};}
    if(action==="sign_out"){
      const scope=input.scope===undefined?"global":input.scope;
      if(scope!=="global"&&scope!=="local")return json({error:"invalid_sign_out_scope"},400,ch);
      const access=typeof input.access_token==="string"?input.access_token:"";
      if(!access)return json({error:"access_token_required"},400,ch);
      if(access){
        try{
          const status=await withAuthUpstream(fetchImpl,base+"/auth/v1/logout"+(scope==="local"?"?scope=local":""),{method:"POST",headers:{"apikey":key,"authorization":"Bearer "+access}},req.signal,Math.min(upstreamTimeoutMs,15_000),async response=>{discardResponse(response);return response.status;});
          // An invalid or expired access token does not prove that server-side
          // refresh sessions (particularly other devices) have been revoked.
          if(status===429)return json({error:"rate_limit_exceeded"},429,{...ch,"retry-after":"60"});
          if(status<200||status>=300)return json({error:"auth_sign_out_failed"},502,ch);
        }catch{return json({error:"auth_upstream_unavailable"},502,ch);}
      }
      return json({ok:true},200,ch);
    }
    try{
      const result=await withAuthUpstream(fetchImpl,base+endpoint,{method:"POST",headers:{"apikey":key,"content-type":"application/json"},body:JSON.stringify(body)},req.signal,upstreamTimeoutMs,async(response,signal,remaining)=>{
        if(!response.ok){discardResponse(response);return {status:response.status,data:null};}
        // Fetch decodes compressed responses; measure decoded bytes, not wire Content-Length.
        const bodyResult=await readBoundedRequestBody({body:response.body,headers:new Headers(),signal},MAX_AUTH_RESPONSE_BYTES,Math.min(10_000,remaining()));
        if(!bodyResult.ok)return {status:response.status,data:null};
        try{
          const value=JSON.parse(bodyResult.text);
          return {status:response.status,data:value&&typeof value==="object"&&!Array.isArray(value)?value as Record<string,unknown>:null};
        }catch{return {status:response.status,data:null};}
      });
      if(result.status<200||result.status>=300){
        // Do not relay provider-controlled text or unexpected status codes.
        const status=result.status;
        if(status===429)return json({error:"rate_limit_exceeded"},429,{...ch,"retry-after":"60"});
        if(status===400||status===401||status===403||status===422)return json({error:"authentication_failed"},status,ch);
        return json({error:"auth_upstream_unavailable"},502,ch);
      }
      const data=result.data;
      if(!data)return json({error:"auth_upstream_invalid_response"},502,ch);
      // A partial or malformed provider session must not be presented as success.
      const validToken = (value:unknown):value is string => typeof value === "string" && /^[^\s\x00-\x1f\x7f]+$/.test(value);
      const absentToken = (value:unknown) => value === undefined || value === null || value === "";
      const accessToken = validToken(data.access_token) ? data.access_token : "";
      const refreshToken = validToken(data.refresh_token) ? data.refresh_token : "";
      if ((!accessToken && !absentToken(data.access_token)) ||
          (!refreshToken && !absentToken(data.refresh_token)) ||
          Boolean(accessToken) !== Boolean(refreshToken) ||
          (action !== "sign_up" && !accessToken)) {
        return json({error:"auth_session_missing"},502,ch);
      }
      // GoTrue signup may return an unwrapped user when email confirmation is required.
      const rawUser = data.user && typeof data.user === "object" && !Array.isArray(data.user)
        ? data.user as Record<string,unknown>
        : action === "sign_up" && !accessToken && data.user === undefined ? data : {};
      if (action === "sign_up" && !accessToken &&
          (typeof rawUser.id !== "string" || !rawUser.id.trim() || rawUser.id !== rawUser.id.trim())) {
        return json({error:"auth_upstream_invalid_response"},502,ch);
      }
      const safeUser = {
        id: typeof rawUser.id === "string" ? rawUser.id : null,
        email: typeof rawUser.email === "string" ? rawUser.email : null,
        role: typeof rawUser.role === "string" ? rawUser.role : null,
        created_at: typeof rawUser.created_at === "string" ? rawUser.created_at : null,
        email_confirmed_at: typeof rawUser.email_confirmed_at === "string" ? rawUser.email_confirmed_at : null
      };
      return json({ok:true,access_token:accessToken||null,refresh_token:accessToken?(refreshToken||null):null,expires_in:typeof data.expires_in==="number"?data.expires_in:null,token_type:typeof data.token_type==="string"?data.token_type:null,user:rawUser.id?safeUser:null,needs_email_confirmation:action==="sign_up"&&!accessToken,publishable_key:key},200,ch);
    }catch{return json({error:"auth_upstream_unavailable"},502,ch);}
    }finally{ lease.release();}
  };
}
