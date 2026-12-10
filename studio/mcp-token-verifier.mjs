import {MCP_RESOURCE} from "./mcp-connector.mjs";

// Pinned ES256 public keys only. No untrusted JWKS URLs, algorithm negotiation,
// secret keys or acceptance of a token from another API. Key rotation is an
// explicit configuration operation with overlapping trusted public keys.
const kidOk=s=>typeof s==="string"&&/^[A-Za-z0-9_.:-]{1,100}$/.test(s);
const b64Ok=s=>typeof s==="string"&&/^[A-Za-z0-9_-]+$/.test(s)&&s.length%4!==1;
function decode(s){
 if(!b64Ok(s))throw Error("encoding");
 const raw=atob(s.replaceAll("-","+").replaceAll("_","/"));
 const bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));
 const canonical=btoa(raw).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");
 if(canonical!==s)throw Error("encoding");
 return bytes;
}
function object(part){
 const value=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(decode(part)));
 if(!value||typeof value!=="object"||Array.isArray(value))throw Error("object");
 return value;
}
function trustedKey(jwk){
 return !!jwk&&typeof jwk==="object"&&kidOk(jwk.kid)&&jwk.kty==="EC"&&jwk.crv==="P-256"&&jwk.alg==="ES256"&&jwk.use==="sig"&&!Object.hasOwn(jwk,"d")&&b64Ok(jwk.x)&&b64Ok(jwk.y)&&decode(jwk.x).length===32&&decode(jwk.y).length===32&&(jwk.key_ops===undefined||Array.isArray(jwk.key_ops)&&jwk.key_ops.length===1&&jwk.key_ops[0]==="verify");
}
export async function createPinnedTokenVerifier({issuer,clients,publicKeys,clock=Date.now}={}){
 if(typeof issuer!=="string"||!/^https:\/\/[A-Za-z0-9.-]+(?::\d+)?(?:\/[^?#]*)?$/.test(issuer)||!Array.isArray(clients)||clients.length<1||clients.length>16||new Set(clients).size!==clients.length||!clients.every(s=>typeof s==="string"&&s.length>=1&&s.length<=200)||!Array.isArray(publicKeys)||publicKeys.length<1||publicKeys.length>8)throw Error("Invalid verifier configuration");
 const allowedClients=new Set(clients),keys=new Map();
 for(const jwk of publicKeys){
  if(!trustedKey(jwk)||keys.has(jwk.kid))throw Error("Invalid public key configuration");
  const key=await crypto.subtle.importKey("jwk",{kty:"EC",crv:"P-256",x:jwk.x,y:jwk.y,ext:true,key_ops:["verify"]},{name:"ECDSA",namedCurve:"P-256"},false,["verify"]);
  keys.set(jwk.kid,key);
 }
 return async function verifyToken(token,expected={}){
  try{
   if(expected.issuer!==issuer||expected.audience!==MCP_RESOURCE||typeof token!=="string"||token.length>4096)return null;
   const parts=token.split(".");if(parts.length!==3)return null;
   const [header,body,signature]=parts,h=object(header);
   if(Object.keys(h).some(k=>!["alg","typ","kid"].includes(k))||h.alg!=="ES256"||h.typ!=="at+jwt"||!kidOk(h.kid)||!keys.has(h.kid))return null;
   const sig=decode(signature);if(sig.length!==64)return null;
   const verified=await crypto.subtle.verify({name:"ECDSA",hash:"SHA-256"},keys.get(h.kid),sig,new TextEncoder().encode(header+"."+body));
   if(!verified)return null;
   const c=object(body),now=Math.floor(clock()/1000);
   if(c.iss!==issuer||c.aud!==MCP_RESOURCE||!allowedClients.has(c.client_id)||!Number.isSafeInteger(now)||!Number.isSafeInteger(c.iat)||!Number.isSafeInteger(c.exp)||c.iat>now||c.iat<now-900||c.exp<=now||c.exp>c.iat+900||(c.nbf!==undefined&&(!Number.isSafeInteger(c.nbf)||c.nbf>now)))return null;
   return c;
  }catch{return null}
 };
}
