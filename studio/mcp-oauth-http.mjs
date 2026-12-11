// Candidate HTTP transport; no production route is installed by this module.
import {readBoundedUtf8Body} from "./cloud-repository-admission.mjs";
import {admitMcpRequest,validateMcpAdmissionDeadline} from "./mcp-rate-limit.mjs";
const ORIGIN="https://studio.veyrost.com";
const ISSUER=ORIGIN+"/mcp-oauth";
const headers={"Cache-Control":"no-store","Pragma":"no-cache","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer","X-Robots-Tag":"noindex, nofollow","Content-Security-Policy":"default-src 'none'; frame-ancestors 'none'; base-uri 'none'"};
const json=(status,data,extra={})=>new Response(JSON.stringify(data),{status,headers:{...headers,"Content-Type":"application/json; charset=utf-8",...extra}});
const fail=(status,error,extra={})=>json(status,{error},extra);
const routes=Object.freeze({authorize:"/mcp-oauth/authorize",token:"/mcp-oauth/token",jwks:"/mcp-oauth/jwks",metadata:"/.well-known/oauth-authorization-server/mcp-oauth",inspect:"/api/mcp-oauth/inspect",decide:"/api/mcp-oauth/decide",grants:"/api/mcp-oauth/grants"});
function formParams(params){
 const result=Object.create(null);
 for(const [key,value] of params){if(Object.hasOwn(result,key)||key.length>100||value.length>2048)throw Error("Invalid parameter");result[key]=value}
 if(Object.keys(result).length>16)throw Error("Too many parameters");
 return result;
}
async function boundedBody(req,deadlineMs){
 const encoding=req.headers.get("content-encoding");
 if(encoding!==null&&encoding.trim().toLowerCase()!=="identity")throw Error("Invalid encoding");
 const body=await readBoundedUtf8Body(req,{maxBytes:4096,deadlineMs});
 if(!body.ok||req.signal?.aborted)throw Error("Invalid body");
 return body.value;
}
function mime(req,type){return (req.headers.get("content-type")||"").split(";")[0].trim().toLowerCase()===type}
const resultStatus=Object.freeze({invalid_request:400,invalid_grant:400,access_denied:403,temporarily_unavailable:503});
const oauthError=error=>typeof error==="string"&&Object.hasOwn(resultStatus,error)?error:"temporarily_unavailable";
export function createOAuthHttp({enabled=false,core,rateLimit,requestIdentity,bodyDeadlineMs=10000,admissionDeadlineMs=10000}={}){
 if(enabled!==true)return async()=>fail(503,"temporarily_unavailable");
 validateMcpAdmissionDeadline(admissionDeadlineMs);
 if(!Number.isInteger(bodyDeadlineMs)||bodyDeadlineMs<1||bodyDeadlineMs>10000)throw Error("Invalid OAuth body deadline");
 if(!core||core.metadata()?.issuer!==ISSUER||!["metadata","jwks","begin","exchange","inspect","decide","ownerGrants"].every(k=>typeof core[k]==="function")||typeof rateLimit?.consume!=="function"||typeof requestIdentity!=="function")throw Error("OAuth HTTP configuration incomplete");
 return async req=>{
  const url=new URL(req.url),path=url.pathname;
  if(url.origin!==ORIGIN)return fail(403,"access_denied");
  if(!Object.values(routes).includes(path))return fail(404,"not_found");
  const isOwner=[routes.inspect,routes.decide,routes.grants].includes(path);
  if(isOwner&&(req.headers.get("origin")!==ORIGIN||req.headers.get("sec-fetch-site")==="cross-site"))return fail(403,"access_denied");
  if((path===routes.metadata||path===routes.jwks||path===routes.authorize)&&req.method!=="GET"||!(path===routes.metadata||path===routes.jwks||path===routes.authorize)&&req.method!=="POST")return fail(405,"invalid_request");
  // Mandatory trusted ingress identity and shared atomic limiter. No fallback
  // to user-supplied IP headers, process-local counters, or allow-on-error.
  try{
   const admitted=await admitMcpRequest(req,{rateLimit,requestIdentity,route:path,deadlineMs:admissionDeadlineMs});
   if(admitted!==200)return fail(admitted,admitted===400?"invalid_request":"temporarily_unavailable",admitted===429?{"Retry-After":"60"}:{});
   if(req.signal.aborted)return fail(400,"invalid_request");
  }catch{return fail(503,"temporarily_unavailable")}
  try{
   if(path===routes.metadata)return json(200,core.metadata());
   if(path===routes.jwks)return json(200,core.jwks());
   if(path===routes.authorize){
    if(url.search.length>4096)return fail(400,"invalid_request");
    const r=await core.begin(formParams(url.searchParams));
    if(!r.ok)return fail(resultStatus[oauthError(r.error)],oauthError(r.error));
    // The consent page must be installed and reviewed separately.
    return new Response(null,{status:303,headers:{...headers,Location:ORIGIN+"/mcp-consent#request="+encodeURIComponent(r.requestId)}});
   }
   if(path===routes.token){
    if(!mime(req,"application/x-www-form-urlencoded")||req.headers.has("authorization"))return fail(400,"invalid_request");
    const raw=await boundedBody(req,bodyDeadlineMs),r=await core.exchange(formParams(new URLSearchParams(raw)));
    if(!r.ok)return fail(resultStatus[oauthError(r.error)],oauthError(r.error));
    const {ok,...token}=r;return json(200,token);
   }
   if(!mime(req,"application/json"))return fail(415,"invalid_request");
   const auth=req.headers.get("authorization")||"";
   if(!/^Bearer [^\s]{1,4096}$/.test(auth))return fail(401,"access_denied");
   const args=JSON.parse(await boundedBody(req,bodyDeadlineMs));
   let r;
   if(path===routes.inspect){
    if(!args||typeof args!=="object"||Array.isArray(args)||Object.keys(args).length!==1||typeof args.requestId!=="string")return fail(400,"invalid_request");
    r=await core.inspect(auth.slice(7),args.requestId);
   }else if(path===routes.decide)r=await core.decide(auth.slice(7),args);
   else r=await core.ownerGrants(auth.slice(7),args);
   return r.ok?json(200,r):fail(resultStatus[oauthError(r.error)],oauthError(r.error));
  }catch{return fail(400,"invalid_request")}
 };
}
