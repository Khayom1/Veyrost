import {MCP_RESOURCE,validGrant} from "./mcp-connector.mjs";

// Candidate authorization boundary. The verifier MUST validate the signature,
// trusted issuer, intended audience and registered client. The store MUST check
// live authorization state inside its database transaction, with no user input
// selecting a different tenant or bypassing the normal project isolation.
const READ="studio:project:read",PROPOSE="studio:project:propose";
const uuid=s=>typeof s==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(s);
const id=s=>typeof s==="string"&&/^[A-Za-z0-9_.:-]{1,200}$/.test(s);
const scopes=s=>Array.isArray(s)&&s.length>0&&s.length<=2&&new Set(s).size===s.length&&s.every(x=>x===READ||x===PROPOSE);
const sameScopes=(a,b)=>scopes(a)&&scopes(b)&&a.length===b.length&&a.every(s=>b.includes(s));
const current=(exp,now)=>Number.isSafeInteger(exp)&&exp>now;
function checkedClaims(c,issuer,now){
 if(!c||c.iss!==issuer||c.aud!==MCP_RESOURCE||!uuid(c.sub)||!uuid(c.session_id)||!uuid(c.studio_grant_id)||!id(c.client_id)||!id(c.jti)||c.aal!=="aal2"||c.is_anonymous!==false)return null;
 const n=Math.floor(now/1000);
 if(!Number.isSafeInteger(c.iat)||c.iat>n||c.iat<n-900||!Number.isSafeInteger(c.exp)||c.exp<=n||c.exp>c.iat+900||(c.nbf!==undefined&&(!Number.isSafeInteger(c.nbf)||c.nbf>n)))return null;
 const requested=typeof c.scope==="string"?c.scope.split(" "):null;
 if(!scopes(requested))return null;
 return {ownerId:c.sub,sessionId:c.session_id,grantId:c.studio_grant_id,clientId:c.client_id,tokenId:c.jti,scopes:requested,expiresAt:c.exp*1000};
}
function checkedAuthorization(snapshot,identity,now){
 const {consent:c,session:s,project:p}=snapshot||{};
 if(!c||!s||!p||c.grantId!==identity.grantId||c.ownerId!==identity.ownerId||c.sessionId!==identity.sessionId||c.clientId!==identity.clientId||!uuid(c.projectId)||c.revoked!==false||!current(c.expiresAt,now)||!scopes(c.scopes)||!identity.scopes.every(x=>c.scopes.includes(x)))return null;
 if(s.sessionId!==identity.sessionId||s.ownerId!==identity.ownerId||s.aal!=="aal2"||s.anonymous!==false||s.revoked!==false||!current(s.expiresAt,now))return null;
 if(p.projectId!==c.projectId||p.ownerId!==identity.ownerId||p.deleted!==false||snapshot.tokenRevoked!==false)return null;
 return {projectId:c.projectId,expiresAt:Math.min(identity.expiresAt,c.expiresAt,s.expiresAt)};
}
export function createGrantBroker({issuer,verifyToken,store,reviewService,clock=Date.now}={}){
 if(typeof issuer!=="string"||!/^https:\/\/[A-Za-z0-9.-]+(?::\d+)?(?:\/[^?#]*)?$/.test(issuer)||typeof verifyToken!=="function"||typeof store?.authorizationSnapshot!=="function"||typeof store?.readAuthorizedProject!=="function")throw Error("MCP authorization broker unavailable");
 // Only verified objects minted by this broker can reach its project reader.
 // This is an in-process binding, NOT a replacement for database authorization.
 const handles=new WeakMap();
 async function verifyAccessToken(token,{resource}={}){
  if(resource!==MCP_RESOURCE||typeof token!=="string"||!token||token.length>4096||/\s/.test(token))return null;
  try{
   const now=clock(),claims=await verifyToken(token,{issuer,audience:MCP_RESOURCE});
   const identity=checkedClaims(claims,issuer,now);
   if(!identity)return null;
   const snapshot=await store.authorizationSnapshot({...identity,scopes:[...identity.scopes],now});
   const live=checkedAuthorization(snapshot,identity,clock());
   if(!live)return null;
   const grant=Object.freeze({issuer,audience:MCP_RESOURCE,ownerId:identity.ownerId,projectId:live.projectId,aal:"aal2",anonymous:false,revoked:false,expiresAt:live.expiresAt,scopes:Object.freeze([...identity.scopes])});
   if(!validGrant(grant,clock(),issuer))return null;
   handles.set(grant,Object.freeze({...identity,scopes:Object.freeze([...identity.scopes]),projectId:live.projectId}));
   return grant;
  }catch{return null}
 }
 async function readProject({ownerId,projectId,grant}={}){
  const identity=grant&&handles.get(grant),now=clock();
  if(!identity||ownerId!==identity.ownerId||projectId!==identity.projectId||!validGrant(grant,now,issuer)||!sameScopes(grant.scopes,identity.scopes))return null;
  try{
   // This operation must return authorization and project data from ONE
   // consistent transaction; revoked grants must never retrieve project data.
   const result=await store.readAuthorizedProject({...identity,scopes:[...identity.scopes],now});
   const live=checkedAuthorization(result?.authorization,identity,clock());
   if(!live||live.projectId!==projectId||live.expiresAt<=clock())return null;
   const project=result?.project;
   if(!project||project.ownerId!==ownerId||project.projectId!==projectId)return null;
   return project;
  }catch{return null}
 }
 function proposalIdentity(grant){
  const identity=grant&&handles.get(grant);
  return identity&&validGrant(grant,clock(),issuer)&&sameScopes(grant.scopes,identity.scopes)&&identity.scopes.includes(PROPOSE)?{...identity,scopes:[...identity.scopes]}:null;
 }
 const operations={verifyAccessToken,readProject};
 if(typeof reviewService?.submit==="function"&&typeof reviewService?.status==="function"){
  operations.submitProposal=async({grant,args}={})=>{const identity=proposalIdentity(grant);if(!identity)return {ok:false,code:"ACCESS_DENIED"};return reviewService.submit({identity,grant,args})};
  operations.proposalStatus=async({grant,proposalId}={})=>{const identity=proposalIdentity(grant);if(!identity)return {ok:false,code:"ACCESS_DENIED"};return reviewService.status({identity,proposalId})};
 }
 return Object.freeze(operations);
}
