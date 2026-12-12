import {readBoundedUtf8Body} from "./cloud-repository-admission.mjs";
import {createPinnedTokenVerifier} from "./mcp-token-verifier.mjs";
import {createGrantBroker} from "./mcp-grant-broker.mjs";
import {createReviewService} from "./mcp-review-service.mjs";
import {createStudioMcp} from "./mcp-connector.mjs";
import {protectMcpHttp} from "./mcp-rate-limit.mjs";

const ORIGIN="https://studio.veyrost.com";
const REVIEW="/api/mcp-review",DECIDE="/api/mcp-review/decision";
const json=(status,data)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff","X-Robots-Tag":"noindex, nofollow","Referrer-Policy":"no-referrer","Content-Security-Policy":"default-src 'none'; frame-ancestors 'none'; base-uri 'none'"}});
const codes={INVALID_ARGUMENTS:400,ACCESS_DENIED:403,PROPOSAL_UNAVAILABLE:404,PROJECT_UNAVAILABLE:404,PROPOSAL_EXPIRED:410,ALREADY_DECIDED:409,REVIEW_MISMATCH:409,REVISION_CONFLICT:409,SERVICE_UNAVAILABLE:503};
async function body(req,deadlineMs){
 const value=await readBoundedUtf8Body(req,{maxBytes:4096,deadlineMs});
 if(!value.ok||req.signal?.aborted)throw Error("Invalid body");
 return JSON.parse(value.value);
}
// Not wired into the production Worker. Owner review has an independent
// authenticated, same-origin transport; MCP grants cannot approve proposals.
export function createOwnerReviewHttp(service,{bodyDeadlineMs=10000}={}){
 if(!Number.isInteger(bodyDeadlineMs)||bodyDeadlineMs<1||bodyDeadlineMs>10000)throw Error("Invalid review body deadline");
 return async req=>{
  const u=new URL(req.url);
  if(u.origin!==ORIGIN||req.headers.get("origin")!==ORIGIN)return json(403,{ok:false,code:"ACCESS_DENIED"});
  if(u.pathname!==REVIEW&&u.pathname!==DECIDE)return json(404,{ok:false,code:"NOT_FOUND"});
  if(req.method!=="POST")return json(405,{ok:false,code:"METHOD_NOT_ALLOWED"});
  if(req.headers.get("sec-fetch-site")==="cross-site")return json(403,{ok:false,code:"ACCESS_DENIED"});
  if((req.headers.get("content-type")||"").split(";")[0].trim().toLowerCase()!=="application/json")return json(415,{ok:false,code:"INVALID_ARGUMENTS"});
  const encoding=req.headers.get("content-encoding");
  if(encoding!==null&&encoding.trim().toLowerCase()!=="identity"){try{void req.body?.cancel().catch(()=>{})}catch{}return json(415,{ok:false,code:"INVALID_ARGUMENTS"});}
  const auth=req.headers.get("authorization")||"";
  if(!/^Bearer [^\s]{1,4096}$/.test(auth))return json(401,{ok:false,code:"ACCESS_DENIED"});
  let args;try{args=await body(req,bodyDeadlineMs)}catch{return json(400,{ok:false,code:"INVALID_ARGUMENTS"})}
  try{const result=await (u.pathname===REVIEW?service.review(auth.slice(7),args):service.decide(auth.slice(7),args));return json(result.ok?200:codes[result.code]??400,result)}catch{return json(503,{ok:false,code:"SERVICE_UNAVAILABLE"})}
 };
}
// The caller must supply independently verified, production-grade persistence,
// owner-session verification, and issuer configuration. No fallback to memory,
// test keys, permissive tokens, or an unauthenticated project reader.
export async function createStudioMcpRuntime({enabled=false,allowProposals=false,issuer,clients,publicKeys,grantStore,reviewStore,verifyOwnerSession,allowedOrigins=[],clock=Date.now,rateLimit,requestIdentity}={}){
 const disabled=()=>json(503,{ok:false,code:"MCP_SETUP_PENDING"});
 if(enabled!==true)return Object.freeze({mcp:disabled,ownerReview:disabled});
 if(typeof rateLimit?.consume!=="function"||typeof requestIdentity!=="function")throw Error("Trusted shared MCP admission required");
 if(!grantStore||typeof grantStore.authorizationSnapshot!=="function"||typeof grantStore.readAuthorizedProject!=="function")throw Error("Grant store required");
 const verifyToken=await createPinnedTokenVerifier({issuer,clients,publicKeys,clock});
 let reviewService=null;
 if(allowProposals===true)reviewService=createReviewService({store:reviewStore,issuer,verifyOwnerSession,clock});
 const broker=createGrantBroker({issuer,verifyToken,store:grantStore,reviewService,clock});
 const mcp=createStudioMcp({enabled:true,issuer,broker,allowedOrigins,clock});
 return Object.freeze({
  mcp:protectMcpHttp(mcp,{rateLimit,requestIdentity,routes:["/mcp","/.well-known/oauth-protected-resource/mcp"]}),
  ownerReview:reviewService?protectMcpHttp(createOwnerReviewHttp(reviewService),{rateLimit,requestIdentity,routes:[REVIEW,DECIDE]}):disabled
 });
}
