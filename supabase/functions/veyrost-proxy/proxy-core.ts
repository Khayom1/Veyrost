import { readBoundedRequestBody } from "../_shared/request-body.ts";
import { createWindowLimiter } from "../_shared/rate-limit.ts";
export type Env = { get(name: string): string | undefined };
type HandlerOptions = { env: Env; fetchImpl?: typeof fetch; now?: () => number; maxRequestsPerMinute?: number; upstreamTimeoutMs?: number };
const JSON_HEADERS = { "content-type":"application/json; charset=utf-8", "cache-control":"no-store" };
const MAX_BODY_BYTES = 1_000_000;
const WINDOW_MS = 60_000;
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
function originAllowed(origin:string|null,env:Env):string|null {
  if(!origin)return null;
  const configured=env.get("VEYROST_ALLOWED_ORIGINS");
  const raw=configured?.trim()?configured:"https://veyrost.com,https://veyrost.is-a.dev,https://khayom1.github.io";
  const list=raw.split(",").map(x=>x.trim()).filter(Boolean);
  return list.includes(origin)?origin:null;
}
function cors(origin:string|null,env:Env):Record<string,string> {
  return {"access-control-allow-origin":originAllowed(origin,env)||"null","access-control-allow-headers":"authorization, apikey, content-type","access-control-allow-methods":"POST, OPTIONS","access-control-max-age":"600","vary":"Origin"};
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
  const limit=Number.isSafeInteger(options.maxRequestsPerMinute)&&((options.maxRequestsPerMinute??0)>0)?options.maxRequestsPerMinute!:90;
  const limiter=createWindowLimiter({windowMs:WINDOW_MS,maxEntries:10_000});
  return async(req:Request):Promise<Response>=>{
    const origin=req.headers.get("origin"), ch=cors(origin,options.env);
    if(req.method==="OPTIONS"){if(origin&&originAllowed(origin,options.env)===null)return json({error:"origin_not_allowed"},403);return new Response("ok",{status:200,headers:ch});}
    if(origin&&originAllowed(origin,options.env)===null)return json({error:"origin_not_allowed"},403,ch);
    if(req.method!=="POST")return json({error:"method_not_allowed"},405,ch);
    const auth=req.headers.get("authorization")||"",match=auth.match(/^Bearer\s+([A-Za-z0-9._~-]+)$/);
    if(!match)return json({error:"authentication_required"},401,ch);
    // The Supabase gateway must enforce JWT signature validation (verify_jwt=true).
    const claims=decodeClaims(match[1]);
    if(!claims||claims.role!=="authenticated"||typeof claims.sub!=="string"||!claims.sub||
       (typeof claims.exp==="number"&&claims.exp*1000<=now()))return json({error:"authenticated_user_required"},401,ch);
    const expectedPublishableKey=projectPublishableKey(options.env);
    if(!expectedPublishableKey)return json({error:"supabase_publishable_key_unavailable"},503,ch);
    if(req.headers.get("apikey")!==expectedPublishableKey)return json({error:"invalid_publishable_key"},401,ch);
    const rate=limiter.consume(claims.sub,now(),limit);
    if(rate==="limited")return json({error:"rate_limit_exceeded"},429,{...ch,"retry-after":"60"});
    if(rate==="capacity")return json({error:"rate_limit_capacity_reached"},503,{...ch,"retry-after":"60"});
    const requestBody=await readBoundedRequestBody(req,MAX_BODY_BYTES);
    if(!requestBody.ok)return json({error:requestBody.reason==="too_large"?"request_too_large":"invalid_body"},requestBody.reason==="too_large"?413:400,ch);
    let input:Record<string,unknown>;try{input=JSON.parse(requestBody.text);}catch{return json({error:"invalid_json"},400,ch);}
    if(!input||typeof input!=="object"||Array.isArray(input))return json({error:"invalid_payload"},400,ch);
    if(input.action==="health")return json({ok:true,authenticated:true,configured:{deepseek:!!options.env.get("DEEPSEEK_API_KEY"),siliconflow:!!options.env.get("SILICONFLOW_API_KEY"),github:false,google:!!options.env.get("GOOGLE_API_KEY")&&!!options.env.get("GOOGLE_CX")},capabilities:{github:"public-read-only",githubPrivateRepositories:false,githubWrites:false}},200,ch);
    const target=typeof input.target==="string"?validHttps(input.target):null;
    if(!target)return json({error:"target_not_allowed"},400,ch);
    const method=typeof input.method==="string"?input.method.toUpperCase():"GET";
    if(!["GET","POST","PUT","DELETE"].includes(method))return json({error:"method_not_allowed"},405,ch);
    const headers=allowedHeaders(input.headers);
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
    const controller=new AbortController();
    let timer:ReturnType<typeof setTimeout>|undefined=setTimeout(()=>controller.abort(),upstreamTimeoutMs);
    const clearTimer=()=>{if(timer!==undefined){clearTimeout(timer);timer=undefined;}};
    try{
      const upstream=await fetchImpl(target.toString(),{method,headers,body,signal:controller.signal,redirect:"manual"});
      const rh=new Headers(ch);rh.set("cache-control","no-store");
      const ct=upstream.headers.get("content-type");if(ct)rh.set("content-type",ct);
      const retry=upstream.headers.get("retry-after");if(retry)rh.set("retry-after",retry);
      if(!upstream.body){clearTimer();return new Response(null,{status:upstream.status,headers:rh});}
      const reader=upstream.body.getReader();
      let cancelled=false;
      const releaseReader=()=>{try{reader.releaseLock();}catch{}};
      const streamedBody=new ReadableStream<Uint8Array>({
        async pull(streamController){
          if(cancelled)return;
          try{
            const {done,value}=await reader.read();
            if(cancelled)return;
            if(done){clearTimer();releaseReader();streamController.close();return;}
            streamController.enqueue(value);
          }catch(error){
            clearTimer();releaseReader();
            if(!cancelled)streamController.error(error);
          }
        },
        async cancel(reason){
          cancelled=true;clearTimer();controller.abort();
          try{await reader.cancel(reason);}finally{releaseReader();}
        }
      });
      return new Response(streamedBody,{status:upstream.status,headers:rh});
    }catch(error){clearTimer();return controller.signal.aborted?json({error:"upstream_timeout"},504,ch):json({error:"upstream_unavailable"},502,ch);}
  };
}
