import { readBoundedRequestBody } from "../_shared/request-body.ts";
import { createWindowLimiter } from "../_shared/rate-limit.ts";
import { allowedBrowserOrigin } from "../_shared/browser-origins.ts";
import { checkPwnedPassword } from "../_shared/pwned-passwords.ts";
type Env = { get(name:string):string|undefined };
type Options = { env:Env; fetchImpl?:typeof fetch; now?:()=>number };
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
export function createAuthHandler(options:Options){
  const fetchImpl=options.fetchImpl||fetch,now=options.now||Date.now;
  const limiter=createWindowLimiter({windowMs:60_000,maxEntries:10_000});
  return async(req:Request):Promise<Response>=>{
    const origin=req.headers.get("origin"),ch=cors(origin,options.env);
    if(origin!==null&&!ch["access-control-allow-origin"])return json({error:"origin_not_allowed"},403,ch);
    if(req.method==="OPTIONS")return new Response("ok",{status:200,headers:ch});
    if(req.method!=="POST")return json({error:"method_not_allowed"},405,ch);
    const forwarded=req.headers.get("x-forwarded-for")||"";
    const ip=(req.headers.get("cf-connecting-ip")||forwarded.split(",").pop()||"unknown").trim().slice(0,80)||"unknown";
    const rate=limiter.consume(ip,now(),8);
    if(rate==="limited")return json({error:"rate_limit_exceeded"},429,{...ch,"retry-after":"60"});
    if(rate==="capacity")return json({error:"rate_limit_capacity_reached"},503,{...ch,"retry-after":"60"});
    const requestBody=await readBoundedRequestBody(req,16_384);
    if(!requestBody.ok)return json({error:requestBody.reason==="too_large"?"request_too_large":"invalid_body"},requestBody.reason==="too_large"?413:400,ch);
    const raw=requestBody.text;
    let input:Record<string,unknown>;try{input=JSON.parse(raw);}catch{return json({error:"invalid_json"},400,ch);}
    const action=input?.action,email=typeof input?.email==="string"?input.email.trim():"",password=typeof input?.password==="string"?input.password:"";
    if(typeof action!=="string"||!["sign_up","sign_in","refresh","sign_out"].includes(action))return json({error:"unsupported_auth_action"},400,ch);
    if(!["refresh","sign_out"].includes(String(action))&&(email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)))return json({error:"invalid_email"},400,ch);
    if(!["refresh","sign_out"].includes(String(action))&&password.length<8)return json({error:"invalid_password"},400,ch);
    const base=(options.env.get("SUPABASE_URL")||"").replace(/\/+$/,""),key=publicKey(options.env);
    if(!base||!key)return json({error:"auth_service_not_configured"},503,ch);
    if(req.headers.get("apikey")!==key)return json({error:"invalid_publishable_key"},401,ch);
    let endpoint="",body:Record<string,unknown>={};
    if(action==="sign_up"){
      const verdict=await checkPwnedPassword(password,{fetchImpl});
      if(verdict==="compromised")return json({error:"password_compromised"},400,ch);
      if(verdict!=="clear")return json({error:"password_check_unavailable"},503,ch);
      endpoint="/auth/v1/signup";body={email,password};
    }
    if(action==="sign_in"){endpoint="/auth/v1/token?grant_type=password";body={email,password};}
    if(action==="refresh"){const refresh=typeof input.refresh_token==="string"?input.refresh_token:"";if(!refresh)return json({error:"refresh_token_required"},400,ch);endpoint="/auth/v1/token?grant_type=refresh_token";body={refresh_token:refresh};}
    if(action==="sign_out"){
      const scope=input.scope===undefined?"global":input.scope;
      if(scope!=="global"&&scope!=="local")return json({error:"invalid_sign_out_scope"},400,ch);
      const access=typeof input.access_token==="string"?input.access_token:"";
      if(!access)return json({error:"access_token_required"},400,ch);
      if(access){
        try{
          const upstream=await fetchImpl(base+"/auth/v1/logout"+(scope==="local"?"?scope=local":""),{method:"POST",headers:{"apikey":key,"authorization":"Bearer "+access},signal:AbortSignal.timeout(15_000),redirect:"manual"});
          if(!upstream.ok&&![401,403,404].includes(upstream.status))return json({error:"auth_sign_out_failed"},502,ch);
        }catch{return json({error:"auth_upstream_unavailable"},502,ch);}
      }
      return json({ok:true},200,ch);
    }
    try{
      const upstream=await fetchImpl(base+endpoint,{method:"POST",headers:{"apikey":key,"content-type":"application/json"},body:JSON.stringify(body),signal:AbortSignal.timeout(20_000),redirect:"manual"});
      let data:Record<string,unknown>={};
      if(upstream.ok){try{const value=await upstream.json();if(!value||typeof value!=="object"||Array.isArray(value))return json({error:"auth_upstream_invalid_response"},502,ch);data=value;}catch{return json({error:"auth_upstream_invalid_response"},502,ch);}}
      else{try{void upstream.body?.cancel().catch(()=>{});}catch{/* best effort */}}
      if(!upstream.ok){
        // Do not relay provider-controlled text or unexpected status codes.
        const status=upstream.status;
        if(status===429)return json({error:"rate_limit_exceeded"},429,{...ch,"retry-after":"60"});
        if(status===400||status===401||status===403||status===422)return json({error:"authentication_failed"},status,ch);
        return json({error:"auth_upstream_unavailable"},502,ch);
      }
      const accessToken = typeof data.access_token === "string" && data.access_token ? data.access_token : "";
      const refreshToken = typeof data.refresh_token === "string" && data.refresh_token ? data.refresh_token : "";
      if ((action !== "sign_up" || accessToken) && (!accessToken || !refreshToken)) {
        return json({error:"auth_session_missing"},502,ch);
      }
      const rawUser = data.user && typeof data.user === "object" ? data.user as Record<string,unknown> : {};
      const safeUser = {
        id: typeof rawUser.id === "string" ? rawUser.id : null,
        email: typeof rawUser.email === "string" ? rawUser.email : null,
        role: typeof rawUser.role === "string" ? rawUser.role : null,
        created_at: typeof rawUser.created_at === "string" ? rawUser.created_at : null,
        email_confirmed_at: typeof rawUser.email_confirmed_at === "string" ? rawUser.email_confirmed_at : null
      };
      return json({ok:true,access_token:accessToken||null,refresh_token:accessToken?(refreshToken||null):null,expires_in:typeof data.expires_in==="number"?data.expires_in:null,token_type:typeof data.token_type==="string"?data.token_type:null,user:rawUser.id?safeUser:null,needs_email_confirmation:action==="sign_up"&&!accessToken,publishable_key:key},200,ch);
    }catch{return json({error:"auth_upstream_unavailable"},502,ch);}
  };
}
