import {MCP_RESOURCE} from "./mcp-connector.mjs";

// Isolated authorization-code candidate. Never route this to production
// before its persistent store, consent UI, client registration and security
// review are complete. No dynamic registration, refresh tokens or wildcard
// redirects. The owner identity comes ONLY from a verified Studio session.
const uuid=s=>typeof s==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(s);
const opaque=s=>typeof s==="string"&&/^[A-Za-z0-9_.:-]{1,200}$/.test(s);
const b64=a=>btoa(String.fromCharCode(...new Uint8Array(a))).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");
const enc=new TextEncoder();
const random=()=>b64(crypto.getRandomValues(new Uint8Array(32)));
const sha=async s=>b64(await crypto.subtle.digest("SHA-256",enc.encode(s)));
const verifierOk=s=>typeof s==="string"&&/^[A-Za-z0-9._~-]{43,128}$/.test(s);
const challengeOk=s=>typeof s==="string"&&/^[A-Za-z0-9_-]{43}$/.test(s);
const same=(a,b)=>{if(typeof a!=="string"||typeof b!=="string"||a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0};
const scopes=s=>typeof s==="string"&&s.length<=64?s.split(" "):null;
const scopeOk=s=>Array.isArray(s)&&s.length>=1&&s.length<=2&&new Set(s).size===s.length&&s.every(x=>["studio:project:read","studio:project:propose"].includes(x));
const fresh=(r,now)=>!!r&&uuid(r.ownerId)&&uuid(r.sessionId)&&r.aal==="aal2"&&r.anonymous===false&&r.revoked===false&&Number.isSafeInteger(r.authenticatedAt)&&r.authenticatedAt<=now&&r.authenticatedAt>=now-300000&&Number.isSafeInteger(r.expiresAt)&&r.expiresAt>now;
const fail=error=>({ok:false,error});
function https(s){
 try{const u=new URL(s);return u.protocol==="https:"&&!u.username&&!u.password&&!u.hash&&u.href===s}catch{return false}
}
function redirectUri(s){return typeof s==="string"&&s.length<=500&&https(s)&&!new URL(s).searchParams.has("code")&&!new URL(s).searchParams.has("state")&&!new URL(s).searchParams.has("error")&&!new URL(s).searchParams.has("iss")}
function exact(o,keys){return !!o&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k))}
function publicJwkOk(j){return !!j&&j.kty==="EC"&&j.crv==="P-256"&&j.alg==="ES256"&&j.use==="sig"&&opaque(j.kid)&&!Object.hasOwn(j,"d")&&challengeOk(j.x)&&challengeOk(j.y)}
function liveMatches(r,original,now){return fresh(r,now)&&r.ownerId===original.ownerId&&r.sessionId===original.sessionId}
export async function createOAuthCore({issuer,clients,publicJwk,signingKey,store,verifyOwnerSession,clock=Date.now}={}){
 if(typeof issuer!=="string"||!https(issuer)||new URL(issuer).search||issuer.endsWith("/")||!Array.isArray(clients)||clients.length<1||clients.length>16||typeof store?.transaction!=="function"||typeof verifyOwnerSession!=="function"||!publicJwkOk(publicJwk)||signingKey?.type!=="private"||signingKey?.extractable!==false||signingKey?.algorithm?.name!=="ECDSA"||signingKey.algorithm.namedCurve!=="P-256"||!signingKey.usages.includes("sign"))throw Error("Invalid OAuth issuer configuration");
 const registry=new Map();
 for(const c of clients){
  if(!exact(c,["clientId","redirectUris"])||!opaque(c.clientId)||registry.has(c.clientId)||!Array.isArray(c.redirectUris)||c.redirectUris.length<1||c.redirectUris.length>8||new Set(c.redirectUris).size!==c.redirectUris.length||!c.redirectUris.every(redirectUri))throw Error("Invalid OAuth client");
  registry.set(c.clientId,new Set(c.redirectUris));
 }
 const key=await crypto.subtle.importKey("jwk",{kty:"EC",crv:"P-256",x:publicJwk.x,y:publicJwk.y,ext:true,key_ops:["verify"]},{name:"ECDSA",namedCurve:"P-256"},false,["verify"]);
 const probe=crypto.getRandomValues(new Uint8Array(32)),signature=await crypto.subtle.sign({name:"ECDSA",hash:"SHA-256"},signingKey,probe);
 if(!await crypto.subtle.verify({name:"ECDSA",hash:"SHA-256"},key,signature,probe))throw Error("Signing key mismatch");
 const jwk=Object.freeze({kty:"EC",crv:"P-256",alg:"ES256",use:"sig",kid:publicJwk.kid,x:publicJwk.x,y:publicJwk.y});
 const clientOk=(id,redirect)=>registry.get(id)?.has(redirect)===true;
 const requestKeys=["response_type","client_id","redirect_uri","resource","scope","state","code_challenge","code_challenge_method"];
 const tokenKeys=["grant_type","client_id","redirect_uri","resource","code","code_verifier"];
 function paramsValid(p){return exact(p,requestKeys)&&p.response_type==="code"&&clientOk(p.client_id,p.redirect_uri)&&p.resource===MCP_RESOURCE&&scopeOk(scopes(p.scope))&&typeof p.state==="string"&&p.state.length>=1&&p.state.length<=512&&!/[\x00-\x1f\x7f]/.test(p.state)&&challengeOk(p.code_challenge)&&p.code_challenge_method==="S256"}
 function consentValid(r,now){return !!r&&challengeOk(r.id)&&r.expiresAt>now&&r.expiresAt<=now+600000&&paramsValid(r.params)}
 async function sign(claims){
  const segment=o=>b64(enc.encode(JSON.stringify(o))),body=segment({alg:"ES256",typ:"at+jwt",kid:jwk.kid})+"."+segment(claims);
  return body+"."+b64(await crypto.subtle.sign({name:"ECDSA",hash:"SHA-256"},signingKey,enc.encode(body)));
 }
 function callback(p,value,error=false){const u=new URL(p.redirect_uri);u.searchParams.set(error?"error":"code",value);u.searchParams.set("state",p.state);u.searchParams.set("iss",issuer);return u.href}
 async function begin(params){
  if(!paramsValid(params))return fail("invalid_request");
  const now=clock(),request={id:random(),params:structuredClone(params),createdAt:now,expiresAt:now+600000};
  try{await store.transaction(tx=>tx.insertAuthorizationRequest(request));return {ok:true,requestId:request.id,expiresAt:request.expiresAt}}catch{return fail("temporarily_unavailable")}
 }
 // Only owner consent UI uses inspect/decide. Never expose them as MCP tools.
 async function inspect(token,requestId){
  if(!challengeOk(requestId)||typeof token!=="string"||!token||token.length>4096)return fail("invalid_request");
  try{
   const r=await verifyOwnerSession(token),now=clock();if(!fresh(r,now))return fail("access_denied");
   return await store.transaction(async tx=>{
    const live=await tx.lockOwnerSession(r,now),request=await tx.lockAuthorizationRequest(requestId);
    if(!liveMatches(live,r,now)||!consentValid(request,now))return fail("access_denied");
    if(!await tx.bindAuthorizationRequest(requestId,live))return fail("access_denied");
    const projects=await tx.listOwnerProjects(live.ownerId);
    if(!Array.isArray(projects)||projects.length>10||projects.some(p=>!uuid(p.projectId)||typeof p.name!=="string"||p.name.length>60||!Number.isSafeInteger(p.revision)||p.revision<1))return fail("temporarily_unavailable");
    return {ok:true,clientId:request.params.client_id,redirectUri:request.params.redirect_uri,scopes:scopes(request.params.scope),resource:MCP_RESOURCE,expiresAt:request.expiresAt,projects};
   })
  }catch{return fail("temporarily_unavailable")}
 }
 async function decide(token,input){
  if(typeof token!=="string"||!token||token.length>4096||!exact(input,["requestId","projectId","decision"])||!challengeOk(input.requestId)||!["approve","deny"].includes(input.decision)||input.decision==="approve"&&!uuid(input.projectId)||input.decision==="deny"&&input.projectId!==null)return fail("invalid_request");
  try{
   const r=await verifyOwnerSession(token),now=clock();if(!fresh(r,now))return fail("access_denied");
   return await store.transaction(async tx=>{
    const live=await tx.lockOwnerSession(r,now),request=await tx.lockAuthorizationRequest(input.requestId);
    if(!liveMatches(live,r,now)||!consentValid(request,now)||request.reviewOwnerId!==r.ownerId||request.reviewSessionId!==r.sessionId)return fail("access_denied");
    const p=request.params;
    if(input.decision==="deny"){
     if(!await tx.consumeAuthorizationRequest(request.id))throw Error("request race");
     return {ok:true,redirect:callback(p,"access_denied",true)};
    }
    if(!await tx.lockOwnerProject(r.ownerId,input.projectId))return fail("access_denied");
    const expiresAt=Math.min(live.expiresAt,now+900000);
    if(expiresAt<=now+1000)return fail("access_denied");
    const grant={grantId:crypto.randomUUID(),ownerId:r.ownerId,projectId:input.projectId,sessionId:r.sessionId,clientId:p.client_id,scopes:scopes(p.scope),expiresAt,revoked:false};
    const code=random(),entry={codeHash:await sha(code),grantId:grant.grantId,ownerId:grant.ownerId,clientId:p.client_id,redirectUri:p.redirect_uri,resource:MCP_RESOURCE,challenge:p.code_challenge,expiresAt:Math.min(expiresAt,now+120000)};
    await tx.insertGrant(grant);await tx.insertCode(entry);
    if(!await tx.consumeAuthorizationRequest(request.id))throw Error("request race");
    return {ok:true,redirect:callback(p,code)};
   });
  }catch{return fail("temporarily_unavailable")}
 }
 async function exchange(p){
  if(!exact(p,tokenKeys)||p.grant_type!=="authorization_code"||!clientOk(p.client_id,p.redirect_uri)||p.resource!==MCP_RESOURCE||!challengeOk(p.code)||!verifierOk(p.code_verifier))return fail("invalid_grant");
  try{
   const hash=await sha(p.code),challenge=await sha(p.code_verifier);
   return await store.transaction(async tx=>{
    const now=clock(),entry=await tx.lockCode(hash);
    if(!entry||entry.codeHash!==hash||entry.expiresAt<=now||entry.clientId!==p.client_id||entry.redirectUri!==p.redirect_uri||entry.resource!==p.resource||!same(entry.challenge,challenge))return fail("invalid_grant");
    const g=await tx.lockExchangeGrant(entry,now);
    if(!g||g.revoked!==false||g.grantId!==entry.grantId||g.ownerId!==entry.ownerId||g.clientId!==entry.clientId||!uuid(g.sessionId)||!scopeOk(g.scopes)||!Number.isSafeInteger(g.expiresAt)||g.expiresAt<=now)return fail("invalid_grant");
    const iat=Math.floor(now/1000),exp=Math.min(iat+600,Math.floor(g.expiresAt/1000));
    if(exp<=iat)return fail("invalid_grant");
    const accessToken=await sign({iss:issuer,aud:MCP_RESOURCE,sub:g.ownerId,session_id:g.sessionId,studio_grant_id:g.grantId,client_id:g.clientId,jti:crypto.randomUUID(),aal:"aal2",is_anonymous:false,iat,exp,scope:g.scopes.join(" ")});
    if(!await tx.consumeCode(hash))throw Error("code race");
    return {ok:true,access_token:accessToken,token_type:"Bearer",expires_in:exp-iat,scope:g.scopes.join(" ")};
   });
  }catch{return fail("temporarily_unavailable")}
 }
 // Grant management is owner-only, independent of the MCP access token.
 async function ownerGrants(token,input){
  if(typeof token!=="string"||!token||token.length>4096||!exact(input,["action","grantId"])||!["list","revoke"].includes(input.action)||input.action==="list"&&input.grantId!==null||input.action==="revoke"&&!uuid(input.grantId))return fail("invalid_request");
  try{
   const r=await verifyOwnerSession(token),now=clock();if(!fresh(r,now))return fail("access_denied");
   return await store.transaction(async tx=>{
    const live=await tx.lockOwnerSession(r,now);if(!liveMatches(live,r,now))return fail("access_denied");
    if(input.action==="list"){
     const grants=await tx.listOwnerGrants(r.ownerId);
     if(!Array.isArray(grants)||grants.length>100)return fail("temporarily_unavailable");
     return {ok:true,grants:grants.map(g=>({grantId:g.grantId,projectId:g.projectId,clientId:g.clientId,scopes:g.scopes,expiresAt:g.expiresAt,revoked:g.revoked}))};
    }
    const revoked=await tx.revokeOwnerGrant(r.ownerId,input.grantId);
    return revoked?{ok:true,revoked:true}:fail("access_denied");
   });
  }catch{return fail("temporarily_unavailable")}
 }
 const metadata=Object.freeze({issuer,authorization_endpoint:issuer+"/authorize",token_endpoint:issuer+"/token",jwks_uri:issuer+"/jwks",response_types_supported:["code"],grant_types_supported:["authorization_code"],code_challenge_methods_supported:["S256"],token_endpoint_auth_methods_supported:["none"],scopes_supported:["studio:project:read","studio:project:propose"],authorization_response_iss_parameter_supported:true});
 return Object.freeze({metadata:()=>structuredClone(metadata),jwks:()=>({keys:[{...jwk}]}),begin,inspect,decide,exchange,ownerGrants});
}
