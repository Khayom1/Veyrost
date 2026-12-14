import { readBoundedRequestBody } from "../_shared/request-body.ts";
import { createWindowLimiter, createConcurrencyLimiter } from "../_shared/rate-limit.ts";
import { allowedBrowserOrigin } from "../_shared/browser-origins.ts";
import { createDirectSessionVerifier } from "../_shared/direct-session.ts";
export type Env = { get(name: string): string | undefined };
type ProxyFetch = (url: string, init?: RequestInit) => Promise<Response>;
type HandlerOptions = { env: Env; fetchImpl?: ProxyFetch; authFetchImpl?: ProxyFetch; authTimeoutMs?: number; now?: () => number; maxRequestsPerMinute?: number; upstreamTimeoutMs?: number; maxResponseBytes?: number };
const SECURITY_HEADERS = {"cache-control":"no-store","x-content-type-options":"nosniff","content-security-policy":"default-src 'none'; sandbox; frame-ancestors 'none'","x-frame-options":"DENY","referrer-policy":"no-referrer"};
const JSON_HEADERS = { "content-type":"application/json; charset=utf-8", ...SECURITY_HEADERS };
function safeResponseType(value:string|null):string {
  const media=(value??"").split(";")[0].trim().toLowerCase();
  // Proxy data is never an executable document. Preserve supported data and streaming formats.
  if (media==="application/json" || media==="text/event-stream" || media==="text/plain" || media==="text/markdown" || /^application\/[a-z0-9!#$&^_.+-]+\+json$/.test(media)) return media+"; charset=utf-8";
  return "application/octet-stream";
}
const MAX_BODY_BYTES = 1_000_000;
const WINDOW_MS = 60_000;
const MAX_RESPONSE_BYTES=16*1024*1024;
function json(data: unknown, status: number, headers: HeadersInit = {}) {
  return new Response(JSON.stringify(data), {status,headers:{...JSON_HEADERS,...headers}});
}
function projectPublishableKey(env:Env):string {
  const direct=env.get("SUPABASE_PUBLISHABLE_KEY")||env.get("VEYROST_SUPABASE_PUBLISHABLE_KEY");
  if(direct)return direct;
  const raw=env.get("SUPABASE_PUBLISHABLE_KEYS");
  if(raw){try{const parsed=JSON.parse(raw);if(typeof parsed.default==="string")return parsed.default;}catch{}}
  return env.get("SUPABASE_ANON_KEY")||"sb_publishable_ALKlho-Snz1qsAADSyiB_Q_bTUQFGsL";
}
function decodeClaims(token:string):Record<string,unknown>|null {
  try {
    const part=token.split(".")[1]; if(!part)return null;
    const value=part.replace(/-/g,"+").replace(/_/g,"/");
    return JSON.parse(atob(value.padEnd(Math.ceil(value.length/4)*4,"=")));
  } catch { return null; }
}
function blockedHost(hostname:string):boolean {
  const host=hostname.toLowerCase().replace(/^\[|\]$/g,"");
  if(!host||host==="localhost"||host.endsWith(".localhost")||/\.(local|internal|lan|home)$/.test(host)||
     host==="metadata.google.internal"||host==="metadata"||host==="instance-data"||host.includes("%")||host.includes(":"))return true;
  const p=host.split(".");
  if(p.length===4&&p.every(v=>/^\d{1,3}$/.test(v)&&Number(v)<=255)){
    const [a,b]=p.map(Number);
    if(a===0||a===10||a===127||a>=224||(a===169&&b===254)||(a===172&&b>=16&&b<=31)||
       (a===192&&b===168)||(a===100&&b>=64&&b<=127)||(a===198&&(b===18||b===19)))return true;
  }
  return false;
}
function validHttps(value:string):URL|null {
  try { const u=new URL(value); return u.protocol==="https:"&&!u.port&&!u.username&&!u.password&&!blockedHost(u.hostname)?u:null; }
  catch { return null; }
}
function cors(allowedOrigin:string|null):Record<string,string> {
  return {...(allowedOrigin?{"access-control-allow-origin":allowedOrigin}:{}),"access-control-allow-headers":"authorization, apikey, content-type","access-control-allow-methods":"POST, OPTIONS","access-control-max-age":"600","vary":"Origin"};
}
function githubRoute(path:string,method:string):boolean {
  if(method!=="GET"||path.length>1800||path.includes("\\")||/%2e|%2f|%5c/i.test(path)||path.split("/").some(x=>x==="."||x===".."))return false;
  // A shared server credential must never expose private account data or mutations to every signed-in user.
  if(path==="/user"||path.startsWith("/user/"))return false;
  const m=path.match(/^\/repos\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+(?:\/(.*))?$/);
  if(!m)return false;
  const tail=m[1]||"";
  if(!tail)return true;
  if(/^(actions\/secrets|environments\/[^/]+\/secrets|hooks|keys|deploy-keys|codespaces|dependabot\/secrets)(\/|$)/i.test(tail))return false;
  return /^(contents|commits|issues)(\/|$)/.test(tail);
}
function allowedHeaders(value:unknown):Headers {
  const out=new Headers();
  if(value&&typeof value==="object"&&!Array.isArray(value)){
    const x=value as Record<string,unknown>;
    for(const k of ["accept","content-type","x-github-api-version"]){const v=x[k];if(typeof v==="string"&&v.length<300)out.set(k,v);}
  }
  return out;
}
export function createProxyHandler(options:HandlerOptions) {
  const fetchImpl=options.fetchImpl||fetch, now=options.now||Date.now;
  const upstreamTimeoutMs=Number.isSafeInteger(options.upstreamTimeoutMs)&&((options.upstreamTimeoutMs??0)>0)?options.upstreamTimeoutMs!:60_000;
  const maxResponseBytes=Number.isSafeInteger(options.maxResponseBytes)&&(options.maxResponseBytes??0)>0?Math.min(options.maxResponseBytes!,MAX_RESPONSE_BYTES):MAX_RESPONSE_BYTES;
  const limit=Number.isSafeInteger(options.maxRequestsPerMinute)&&((options.maxRequestsPerMinute??0)>0)?options.maxRequestsPerMinute!:90;
  const limiter=createWindowLimiter({windowMs:WINDOW_MS,maxEntries:10_000});
  const concurrent=createConcurrencyLimiter();
  const verifySession=createDirectSessionVerifier({origin:options.env.get("SUPABASE_URL"),key:projectPublishableKey(options.env),
    now,fetchImpl:options.authFetchImpl,timeoutMs:options.authTimeoutMs});
  return async(req:Request):Promise<Response>=>{
    const origin=req.headers.get("origin");
    const allowedOrigin=allowedBrowserOrigin(origin,options.env.get("VEYROST_ALLOWED_ORIGINS"));
    const ch=cors(allowedOrigin);
    if(origin!==null&&!allowedOrigin)return json({error:"origin_not_allowed"},403,ch);
    if(req.method==="OPTIONS")return new Response("ok",{status:200,headers:ch});
    if(req.method!=="POST")return json({error:"method_not_allowed"},405,ch);
    if(options.env.get("VEYROST_PROXY_DISABLED")==="true")return json({error:"proxy_unavailable"},503,ch);
    const auth=req.headers.get("authorization")||"",match=auth.match(/^Bearer\s+([A-Za-z0-9._~-]+)$/);
    if(!match||match[1].length>16384)return json({error:"authentication_required"},401,ch);
    // The Supabase gateway must enforce JWT signature validation (verify_jwt=true).
    const claims=decodeClaims(match[1]);
    if(!claims||Object.hasOwn(claims,"client_id")||claims.role!=="authenticated"||typeof claims.sub!=="string"||!claims.sub||
       claims.is_anonymous===true||typeof claims.exp!=="number"||!Number.isSafeInteger(claims.exp)||claims.exp<=now()/1000)return json({error:"authenticated_user_required"},401,ch);
    const expectedPublishableKey=projectPublishableKey(options.env);
    if(!expectedPublishableKey)return json({error:"supabase_publishable_key_unavailable"},503,ch);
    if(req.headers.get("apikey")!==expectedPublishableKey)return json({error:"invalid_publishable_key"},401,ch);
    const rate=limiter.consume(claims.sub,now(),limit);
    if(rate==="limited")return json({error:"rate_limit_exceeded"},429,{...ch,"retry-after":"60"});
    if(rate==="capacity")return json({error:"rate_limit_capacity_reached"},503,{...ch,"retry-after":"60"});
    const lease=concurrent.acquire(claims.sub);
    if(lease.decision!=="allowed"){
      try{void req.body?.cancel().catch(()=>{});}catch{/* best effort */}
      return json({error:lease.decision==="limited"?"concurrent_request_limit":"concurrent_capacity_reached"},lease.decision==="limited"?429:503,{...ch,"retry-after":"2"});
    }
    let streamOwnsLease=false;
    try{
    const requestBody=await readBoundedRequestBody(req,MAX_BODY_BYTES);
    if(!requestBody.ok)return json({error:requestBody.reason==="too_large"?"request_too_large":"invalid_body"},requestBody.reason==="too_large"?413:400,ch);
    let input:Record<string,unknown>;try{input=JSON.parse(requestBody.text);}catch{return json({error:"invalid_json"},400,ch);}
    if(!input||typeof input!=="object"||Array.isArray(input))return json({error:"invalid_payload"},400,ch);
    const session=await verifySession(match[1],claims,req.signal);
    if(session!=="allowed")return json({error:session==="denied"?"authenticated_user_required":session==="mfa_required"?"additional_verification_required":session==="limited"?"rate_limit_exceeded":"auth_upstream_unavailable"},
      session==="denied"?401:session==="mfa_required"?403:session==="limited"?429:503,session==="limited"?{...ch,"retry-after":"60"}:ch);
    if(input.action==="health")return json({ok:true,authenticated:true,configured:{deepseek:!!options.env.get("DEEPSEEK_API_KEY"),siliconflow:!!options.env.get("SILICONFLOW_API_KEY"),github:false,google:!!options.env.get("GOOGLE_API_KEY")&&!!options.env.get("GOOGLE_CX")},capabilities:{github:"public-read-only",githubPrivateRepositories:false,githubWrites:false}},200,ch);
    const target=typeof input.target==="string"?validHttps(input.target):null;
    if(!target)return json({error:"target_not_allowed"},400,ch);
    const method=typeof input.method==="string"?input.method.toUpperCase():"GET";
    if(!["GET","POST","PUT","DELETE"].includes(method))return json({error:"method_not_allowed"},405,ch);
    let headers:Headers;
    try{headers=allowedHeaders(input.headers);}catch{return json({error:"invalid_headers"},400,ch);}
    let body:string|undefined;
    if(method!=="GET"&&method!=="DELETE"&&typeof input.body==="string"){
      if(new TextEncoder().encode(input.body).byteLength>MAX_BODY_BYTES)return json({error:"upstream_body_too_large"},413,ch);
      body=input.body;
    }
    const host=target.hostname.toLowerCase();
    if(host==="api.deepseek.com"){
      if(target.pathname!=="/chat/completions"||method!=="POST")return json({error:"route_not_allowed"},403,ch);
      const key=options.env.get("DEEPSEEK_API_KEY");if(!key)return json({error:"provider_not_configured"},503,ch);
      headers.set("authorization","Bearer "+key);
    } else if(host==="api.siliconflow.com"){
      if(target.pathname!=="/v1/chat/completions"||method!=="POST")return json({error:"route_not_allowed"},403,ch);
      const key=options.env.get("SILICONFLOW_API_KEY");if(!key)return json({error:"provider_not_configured"},503,ch);
      headers.set("authorization","Bearer "+key);
    } else if(host==="api.github.com"){
      if(!githubRoute(target.pathname,method))return json({error:"github_user_oauth_required"},403,ch);
      // Public repository reads need no credential. Never forward a shared GitHub token.
      headers.delete("authorization");headers.set("accept","application/vnd.github+json");headers.set("x-github-api-version","2022-11-28");
    } else if(host==="www.googleapis.com"){
      if(target.pathname!=="/customsearch/v1"||method!=="GET")return json({error:"google_route_not_allowed"},403,ch);
      const key=options.env.get("GOOGLE_API_KEY"),cx=options.env.get("GOOGLE_CX");
      if(!key||!cx)return json({error:"google_not_configured"},503,ch);
      target.searchParams.delete("key");target.searchParams.set("key",key);target.searchParams.set("cx",cx);
    } else if(host==="s.jina.ai"){
      if(method!=="GET")return json({error:"jina_method_not_allowed"},403,ch);
    } else if(host==="r.jina.ai"){
      if(method!=="GET")return json({error:"jina_method_not_allowed"},403,ch);
      const nested=target.pathname.replace(/^\/+/,"");
      if(!nested.startsWith("https://")||!validHttps(nested))return json({error:"jina_target_not_allowed"},400,ch);
    } else return json({error:"upstream_host_not_allowed"},403,ch);
    const dispatchTime=now();
    const sessionRemaining=claims.exp*1000-dispatchTime;
    if(!Number.isFinite(dispatchTime)||!Number.isFinite(sessionRemaining)||sessionRemaining<=0)return json({error:"authenticated_user_required"},401,ch);
    const requestBudget=Math.min(upstreamTimeoutMs,sessionRemaining);
    const sessionExpiresAt=claims.exp*1000;
    const controller=new AbortController(),expires=performance.now()+requestBudget;
    const abort=()=>controller.abort();
    const expired=()=>{const observed=now();return controller.signal.aborted||performance.now()>=expires||!Number.isFinite(observed)||observed>=sessionExpiresAt;};
    const timer=setTimeout(abort,requestBudget);
    req.signal.addEventListener("abort",abort,{once:true});
    const cleanup=()=>{clearTimeout(timer);req.signal.removeEventListener("abort",abort);lease.release();};
    const discard=(body:ReadableStream<Uint8Array>|null)=>{try{void body?.cancel().catch(()=>{});}catch{/* best effort */}};
    try{
      if(req.signal.aborted){abort();cleanup();return json({error:"upstream_timeout"},504,ch);}
      let rejectOnAbort:()=>void=()=>{};
      const interrupted=new Promise<Response>((_,reject)=>{
        rejectOnAbort=()=>reject(Error("upstream_timeout"));
        controller.signal.addEventListener("abort",rejectOnAbort,{once:true});
      });
      const fetching=Promise.resolve().then(()=>{if(expired())throw Error("upstream_timeout");return fetchImpl(target.toString(),{method,headers,body,signal:controller.signal,redirect:"manual"});});
      void fetching.then(response=>{if(expired())discard(response.body);},()=>{});
      let upstream:Response;
      try{upstream=await Promise.race([fetching,interrupted]);}
      finally{controller.signal.removeEventListener("abort",rejectOnAbort);}
      if(expired()){discard(upstream.body);abort();cleanup();return json({error:"upstream_timeout"},504,ch);}
      if(!upstream.ok){
        discard(upstream.body);cleanup();
        if(upstream.status===429)return json({error:"upstream_rate_limited"},429,{...ch,"retry-after":"60"});
        const status=[400,403,404,422].includes(upstream.status)?upstream.status:502;
        return json({error:"upstream_request_failed"},status,ch);
      }
      const rh=new Headers({...ch,...SECURITY_HEADERS});
      const ct=safeResponseType(upstream.headers.get("content-type"));
      rh.set("content-type",ct);
      if(ct==="application/octet-stream")rh.set("content-disposition","attachment");
      if(!upstream.body){cleanup();return new Response(null,{status:upstream.status,headers:rh});}
      const reader=upstream.body.getReader();
      let stopped=false,received=0;
      let output:ReadableStreamDefaultController<Uint8Array>;
      const finish=(reason?:string,clientCancelled=false)=>{
        if(stopped)return;
        stopped=true;cleanup();controller.signal.removeEventListener("abort",onAbort);
        if(reason||clientCancelled){
          abort();
          try{void reader.cancel().catch(()=>{});}catch{/* best effort */}
        }
        try{reader.releaseLock();}catch{/* already released */}
        if(clientCancelled)return;
        if(reason)output.error(Error(reason));else output.close();
      };
      const onAbort=()=>finish("upstream_timeout");
      const streamedBody=new ReadableStream<Uint8Array>({
        start(streamController){output=streamController;controller.signal.addEventListener("abort",onAbort,{once:true});if(expired())onAbort();},
        async pull(streamController){
          if(stopped)return;
          if(expired()){onAbort();return;}
          try{
            const {done,value}=await reader.read();
            if(stopped)return;
            if(expired()){onAbort();return;}
            if(done){finish();return;}
            if(!(value instanceof Uint8Array)){finish("upstream_invalid_response");return;}
            received+=value.byteLength;
            if(received>maxResponseBytes){finish("upstream_response_too_large");return;}
            streamController.enqueue(value);
          }catch{if(!stopped)finish("upstream_unavailable");}
        },
        cancel(){finish(undefined,true);}
      });
      const result=new Response(streamedBody,{status:upstream.status,headers:rh});
      streamOwnsLease=true;
      return result;
    }catch{const timedOut=expired();cleanup();abort();return timedOut?json({error:"upstream_timeout"},504,ch):json({error:"upstream_unavailable"},502,ch);}
    }finally{if(!streamOwnsLease)lease.release();}
  };
}
