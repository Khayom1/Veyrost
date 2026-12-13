// Server-side OIDC public-client adapter. The product owns an atomic store
// indexed by a separate random HttpOnly browser handle, never by query state.
const bytes=new TextEncoder();
const encode=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");
function decode(value){
 if(!/^[A-Za-z0-9_-]+$/.test(value))throw Error("invalid encoding");
 return Uint8Array.from(atob(value.replaceAll("-","+").replaceAll("_","/")),c=>c.charCodeAt(0));
}
const parse=value=>JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(decode(value)));
const random=()=>encode(crypto.getRandomValues(new Uint8Array(32)));
export function productClient({issuer,clientId,redirect,allowEmail=false,local=false,transport=fetch}){
 const broker=new URL(issuer),endpoint=new URL(redirect);
 if(!(broker.protocol==="https:"||local&&broker.origin==="http://127.0.0.1:54321")||issuer!==broker.origin+"/auth/v1"||
    endpoint.protocol!=="https:"||redirect!==endpoint.origin+endpoint.pathname||!clientId)throw Error("invalid product registration");
 async function start(){
  const state=random(),nonce=random(),verifier=random();
  const challenge=encode(await crypto.subtle.digest("SHA-256",bytes.encode(verifier)));
  const query=new URLSearchParams({response_type:"code",client_id:clientId,redirect_uri:redirect,scope:allowEmail?"openid email":"openid",state,nonce,code_challenge:challenge,code_challenge_method:"S256"});
  return {url:issuer+"/oauth/authorize?"+query,transaction:{state,nonce,verifier,issuer,clientId,redirect,expiresAt:Date.now()+300000}};
 }
 async function finish(url,take){
  const callback=new URL(url),params=callback.searchParams;
  if(callback.origin+callback.pathname!==redirect||callback.username||callback.password||callback.hash||
    !params.get("code")||!params.get("state")||params.has("iss")&&params.get("iss")!==issuer)throw Error("invalid callback");
  for(const name of params.keys())if(!["code","state","iss"].includes(name)||params.getAll(name).length!==1)throw Error("invalid callback");
  const tx=await take();
  if(!tx||tx.issuer!==issuer||tx.clientId!==clientId||tx.redirect!==redirect||!Number.isFinite(tx.expiresAt)||tx.expiresAt<=Date.now()||
    tx.state!==params.get("state")||!tx.nonce||!tx.verifier)throw Error("invalid transaction");
  const request=(path,init={})=>transport(issuer+path,{...init,redirect:"manual",credentials:"omit",cache:"no-store",signal:AbortSignal.timeout(8000)});
  const exchanged=await request("/oauth/token",{method:"POST",body:new URLSearchParams({grant_type:"authorization_code",code:params.get("code"),client_id:clientId,redirect_uri:redirect,code_verifier:tx.verifier})});
  if(!exchanged.ok)throw Error("grant rejected");
  const {id_token:jwt}=await exchanged.json();
  if(typeof jwt!=="string"||jwt.length>16384||jwt.split(".").length!==3)throw Error("invalid ID token");
  const [h,p,s]=jwt.split("."),header=parse(h);
  if(header.alg!=="ES256"||!header.kid||header.crit)throw Error("unsupported ID token");
  const response=await request("/.well-known/jwks.json");
  if(!response.ok)throw Error("keys unavailable");
  const matches=(await response.json()).keys.filter(k=>k.kid===header.kid&&k.kty==="EC"&&k.crv==="P-256"&&(!k.alg||k.alg==="ES256")&&(!k.use||k.use==="sig"));
  if(matches.length!==1)throw Error("unknown key");
  const key=await crypto.subtle.importKey("jwk",matches[0],{name:"ECDSA",namedCurve:"P-256"},false,["verify"]);
  if(!await crypto.subtle.verify({name:"ECDSA",hash:"SHA-256"},key,decode(s),bytes.encode(h+"."+p)))throw Error("invalid signature");
  const claims=parse(p),now=Date.now()/1000;
  if(claims.iss!==issuer||claims.aud!==clientId||claims.nonce!==tx.nonce||typeof claims.sub!=="string"||!claims.sub||
    !Number.isFinite(claims.exp)||claims.exp<=now||!Number.isFinite(claims.iat)||claims.iat>now+30||
    ("nbf" in claims&&!(Number.isFinite(claims.nbf)&&claims.nbf<=now))||("azp" in claims&&claims.azp!==clientId))throw Error("invalid claims");
  return {issuer,subject:claims.sub,...(allowEmail&&claims.email_verified===true&&typeof claims.email==="string"?{email:claims.email}:{})};
 }
 return {start,finish};
}
