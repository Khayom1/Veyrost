// Shared atomic fixed-window admission, with a per-route global ceiling.
// Use a dedicated role and a server-secret nonextractable HMAC key. Identity
// MUST be supplied by the trusted ingress; never trust arbitrary IP headers.
// Fail closed on DB, identity or configuration failure. No production binding.
const buckets=Object.freeze({
 discovery:{per:60,global:600},authorize:{per:12,global:120},
 token:{per:20,global:200},owner:{per:30,global:300},
 mcp:{per:60,global:600},review:{per:30,global:300}
});
const mapping=Object.freeze({
 "/.well-known/oauth-authorization-server/mcp-oauth":"discovery",
 "/.well-known/oauth-protected-resource/mcp":"discovery",
 "/mcp-oauth/jwks":"discovery","/mcp-oauth/authorize":"authorize","/mcp-oauth/token":"token",
 "/api/mcp-oauth/inspect":"owner","/api/mcp-oauth/decide":"owner","/api/mcp-oauth/grants":"owner",
 "/mcp":"mcp","/api/mcp-review":"review","/api/mcp-review/decision":"review"
});
const enc=new TextEncoder();
const hex=a=>Array.from(new Uint8Array(a),x=>x.toString(16).padStart(2,"0")).join("");
export function createPostgresRateLimiter({pool,limiterLogin,hmacKey}={}){
 if(typeof pool?.connect!=="function"||typeof limiterLogin!=="string"||!/^studio_mcp_limiter_[a-z0-9_]{1,32}$/.test(limiterLogin)||hmacKey?.type!=="secret"||hmacKey.extractable!==false||hmacKey.algorithm?.name!=="HMAC"||hmacKey.algorithm.hash?.name!=="SHA-256"||hmacKey.algorithm.length<256||!hmacKey.usages.includes("sign"))throw Error("Rate limiter configuration required");
 async function consume({bucket:route,identity}={}){
  const bucket=Object.hasOwn(mapping,route)?mapping[route]:null;
  if(!bucket||typeof identity!=="string"||!identity||identity.length>200||/[\x00-\x1f\x7f]/.test(identity))return false;
  const hash=async input=>hex(await crypto.subtle.sign("HMAC",hmacKey,enc.encode(input)));
  const [globalHash,identityHash]=await Promise.all([hash("global:"+bucket),hash("identity:"+bucket+":"+identity)]);
  const c=await pool.connect();let began=false,broken=false;
  const q=(sql,args=[])=>c.query(sql,args);
  try{
   await q("begin");began=true;await q("set local role studio_mcp_limiter");
   await q("set local statement_timeout='3s'");await q("set local lock_timeout='1s'");await q("set local idle_in_transaction_session_timeout='10s'");
   const role=(await q("select current_user as role,session_user as login,r.rolsuper,r.rolbypassrls,r.rolcreaterole,r.rolcreatedb,r.rolreplication,r.rolinherit,pg_has_role(session_user,'studio_mcp_runtime','MEMBER') as runtime_member,pg_has_role(session_user,'studio_mcp_issuer','MEMBER') as issuer_member from pg_catalog.pg_roles r where r.rolname=session_user")).rows[0];
   if(!role||role.role!=="studio_mcp_limiter"||role.login!==limiterLogin||['rolsuper','rolbypassrls','rolcreaterole','rolcreatedb','rolreplication','rolinherit','runtime_member','issuer_member'].some(k=>role[k]!==false))throw Error("Unsafe limiter role");
   const rawWindow=(await q("select floor(extract(epoch from clock_timestamp())/60)::bigint as window")).rows[0]?.window;
   if(!(typeof rawWindow==='number'||typeof rawWindow==='string'&&/^(0|[1-9][0-9]*)$/.test(rawWindow)))throw Error("Invalid database clock");
   const window=Number(rawWindow);
   if(!Number.isSafeInteger(window)||window<0)throw Error("Invalid database clock");
   // Global row first, then identity. Capped increments avoid integer growth.
   const bump=async(h,limit)=>{
    const r=await q("insert into studio_mcp_private.request_counters(bucket,identity_hash,window_start,hits) values($1,$2,$3,1) on conflict(bucket,identity_hash,window_start) do update set hits=studio_mcp_private.request_counters.hits+1 where studio_mcp_private.request_counters.hits<$4 returning hits",[bucket,h,window,limit]);
    return r.rows.length===1;
   };
   const global=await bump(globalHash,buckets[bucket].global);
   const allowed=global&&await bump(identityHash,buckets[bucket].per);
   // Prune only in bounded batches. No need to retain user traffic history.
   await q("delete from studio_mcp_private.request_counters where (bucket,identity_hash,window_start) in (select bucket,identity_hash,window_start from studio_mcp_private.request_counters where window_start<$1 order by window_start limit 100)",[window-2]);
   await q("commit");began=false;return allowed;
  }catch(e){if(began){try{await q("rollback")}catch{broken=true}}throw e}
  finally{c.release(broken?new Error("Transaction reset failed"):undefined)}
 }
 return Object.freeze({consume});
}
// Bound only ingress and quota admission. Never race the dispatched business
// transaction against a timeout; an in-flight quota debit may still complete.
export function validateMcpAdmissionDeadline(ms){
 if(!Number.isInteger(ms)||ms<1||ms>10000)throw Error("Invalid admission deadline");
}
export async function admitMcpRequest(req,{rateLimit,requestIdentity,route,deadlineMs=10000}){
 validateMcpAdmissionDeadline(deadlineMs);
 const signal=req.signal,expires=performance.now()+deadlineMs;
 const status=()=>signal.aborted?400:performance.now()>=expires?503:0;
 let timer,onAbort,stopped=false;
 const discard=()=>{try{void req.body?.cancel().catch(()=>{})}catch{}};
 const finish=value=>{if(value!==200)discard();return value};
 try{
  if(status())return finish(status());
  const timeout=new Promise(resolve=>{timer=setTimeout(()=>resolve(503),deadlineMs)});
  const abort=new Promise(resolve=>{onAbort=()=>resolve(400);signal.addEventListener("abort",onAbort,{once:true});if(signal.aborted)onAbort()});
  const work=(async()=>{
   const identity=await requestIdentity(req);
   if(stopped||status())return status()||503;
   if(typeof identity!=="string"||!identity||identity.length>200||!identity.isWellFormed()||/[\x00-\x1f\x7f]/.test(identity))return 503;
   const allowed=await rateLimit.consume({bucket:route,identity});
   if(stopped||status())return status()||503;
   return allowed===true?200:429;
  })();
  const result=await Promise.race([work,timeout,abort]);
  return finish(status()||result);
 }catch{return finish(status()||503)}
 finally{stopped=true;clearTimeout(timer);if(onAbort)signal.removeEventListener("abort",onAbort)}
}
export function protectMcpHttp(handler,{rateLimit,requestIdentity,routes=["/mcp","/.well-known/oauth-protected-resource/mcp","/api/mcp-review","/api/mcp-review/decision"],admissionDeadlineMs=10000}={}){
 validateMcpAdmissionDeadline(admissionDeadlineMs);
 if(typeof handler!=="function"||typeof rateLimit?.consume!=="function"||typeof requestIdentity!=="function")throw Error("MCP limiter required");
 const validRoutes=new Set(["/mcp","/.well-known/oauth-protected-resource/mcp","/api/mcp-review","/api/mcp-review/decision"]);
 if(!Array.isArray(routes)||!routes.length||routes.some(r=>!validRoutes.has(r)))throw Error("MCP route scope required");
 const allowed=new Set(routes);
 return async req=>{
  const denied=(status,code)=>new Response(JSON.stringify({error:code}),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store","X-Content-Type-Options":"nosniff","X-Robots-Tag":"noindex, nofollow","Referrer-Policy":"no-referrer",...(status===429?{"Retry-After":"60"}:{})}});
  try{
   const u=new URL(req.url);
   if(u.origin!=="https://studio.veyrost.com"||!allowed.has(u.pathname))return denied(403,"ACCESS_DENIED");
   const admitted=await admitMcpRequest(req,{rateLimit,requestIdentity,route:u.pathname,deadlineMs:admissionDeadlineMs});
   if(admitted!==200)return denied(admitted,admitted===429?"RATE_LIMITED":admitted===400?"INVALID_ARGUMENTS":"SERVICE_UNAVAILABLE");
   if(req.signal.aborted)return denied(400,"INVALID_ARGUMENTS");
  }catch{return denied(503,"SERVICE_UNAVAILABLE")}
  return handler(req);
 };
}
