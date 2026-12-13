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
    endpoint.protocol!=="https:"||redirect!==endpoint.origin+endpoint.pathname||typeof allowEmail!=="boolean"||typeof clientId!=="string"||!clientId.trim())throw Error("invalid product registration");
 async function start(){
  const state=random(),nonce=random(),verifier=random();
  const challenge=encode(await crypto.subtle.digest("SHA-256",bytes.encode(verifier)));
  const query=new URLSearchParams({response_type:"code",client_id:clientId,redirect_uri:redirect,scope:allowEmail?"openid email":"openid",state,nonce,code_challenge:challenge,code_challenge_method:"S256"});
  return {url:issuer+"/oauth/authorize?"+query,transaction:{allowEmail,state,nonce,verifier,issuer,clientId,redirect,expiresAt:Date.now()+300000}};
 }
 async function exchange(url,take){
  const callback=new URL(url),params=callback.searchParams;
  if(callback.origin+callback.pathname!==redirect||callback.username||callback.password||callback.hash||
    !params.get("code")||!params.get("state")||params.has("iss")&&params.get("iss")!==issuer)throw Error("invalid callback");
  for(const name of params.keys())if(!["code","state","iss"].includes(name)||params.getAll(name).length!==1)throw Error("invalid callback");
  const tx=await take();
  if(!tx||tx.allowEmail!==allowEmail||tx.issuer!==issuer||tx.clientId!==clientId||tx.redirect!==redirect||!Number.isFinite(tx.expiresAt)||tx.expiresAt<=Date.now()||
    tx.state!==params.get("state")||!tx.nonce||!tx.verifier)throw Error("invalid transaction");
  const request=(path,init={})=>transport(issuer+path,{...init,redirect:"manual",credentials:"omit",cache:"no-store",signal:AbortSignal.timeout(8000)});
  const exchanged=await request("/oauth/token",{method:"POST",body:new URLSearchParams({grant_type:"authorization_code",code:params.get("code"),client_id:clientId,redirect_uri:redirect,code_verifier:tx.verifier})});
  if(!exchanged.ok)throw Error("grant rejected");
  const {id_token:jwt}=await boundedJSON(exchanged);
  if(typeof jwt!=="string"||jwt.length>16384||jwt.split(".").length!==3)throw Error("invalid ID token");
  const [h,p,s]=jwt.split("."),header=parse(h);
  if(header.alg!=="ES256"||!header.kid||header.crit)throw Error("unsupported ID token");
  const response=await request("/.well-known/jwks.json");
  if(!response.ok)throw Error("keys unavailable");
  const matches=(await boundedJSON(response)).keys.filter(k=>k.kid===header.kid&&k.kty==="EC"&&k.crv==="P-256"&&(!k.alg||k.alg==="ES256")&&(!k.use||k.use==="sig"));
  if(matches.length!==1)throw Error("unknown key");
  const key=await crypto.subtle.importKey("jwk",matches[0],{name:"ECDSA",namedCurve:"P-256"},false,["verify"]);
  if(!await crypto.subtle.verify({name:"ECDSA",hash:"SHA-256"},key,decode(s),bytes.encode(h+"."+p)))throw Error("invalid signature");
  const claims=parse(p),now=Date.now()/1000;
  if(claims.iss!==issuer||claims.aud!==clientId||claims.nonce!==tx.nonce||typeof claims.sub!=="string"||!claims.sub||
    !Number.isFinite(claims.exp)||claims.exp<=now||!Number.isFinite(claims.iat)||claims.iat>now+30||
    ("nbf" in claims&&!(Number.isFinite(claims.nbf)&&claims.nbf<=now))||("azp" in claims&&claims.azp!==clientId))throw Error("invalid claims");
  return {expiresAt:Math.min(Date.now()+300000,claims.exp*1000),identity:{issuer,subject:claims.sub,...(allowEmail&&claims.email_verified===true&&typeof claims.email==="string"?{email:claims.email}:{})}};
 }
 async function finish(url,take){return (await exchange(url,take)).identity;}
 // Sessions and grants stay in trusted product storage. Never accept a user
 // or permissions list from an HTTP request.
 function sessions({store,permissions}){
  if(!Array.isArray(permissions)||!permissions.length||!permissions.every(p=>typeof p==="string"&&p.trim()))throw Error("invalid permissions");
  const allowed=new Set(permissions);
  const digest=async handle=>encode(await crypto.subtle.digest("SHA-256",bytes.encode(handle)));
  const valid=handle=>typeof handle==="string"&&/^[A-Za-z0-9_-]{43}$/.test(handle);
  async function login(url,take){
   const {identity,expiresAt}=await exchange(url,take);
   const handle=random();
   const saved=await store.create(await digest(handle),{issuer,clientId,subject:identity.subject,expiresAt,allowEmail});
   if(saved!==true)throw Error("session unavailable");
   return {handle,expiresAt,identity};
  }
  async function authorize(handle,operation){
   if(!valid(handle))return {status:401};
   if(!allowed.has(operation))return {status:403};
   try{
    // One atomic check of expiry, live grant generation, ACL and quota.
    const record=await store.admit(await digest(handle),operation);
    if(!record)return {status:401};
    if(record===429||record===403)return {status:record};
    const {subject,expiresAt}=record;
    if(record.clientId!==clientId||record.issuer!==issuer||record.allowEmail!==allowEmail||
       typeof subject!=="string"||!subject.trim()||!Number.isFinite(expiresAt)||expiresAt<=Date.now()||
       record.operation!==operation)return {status:403};
    return {status:200,owner:{issuer,clientId,subject}};
   }catch{return {status:503};}
  }
  async function logout(handle){
   if(valid(handle))await store.remove(await digest(handle));
  }
  return {login,authorize,logout};
 }
 return {start,finish,sessions};
}

async function boundedJSON(response){
 const reader=response.body?.getReader();
 if(!reader)throw Error("empty issuer response");
 let size=0,text="";
 const decoder=new TextDecoder("utf-8",{fatal:true});
 try{
  while(true){
   const {done,value}=await reader.read();
   if(done)return JSON.parse(text+decoder.decode());
   size+=value.byteLength;
   if(size>65536)throw Error();
   text+=decoder.decode(value,{stream:true});
  }
 }catch{
  void reader.cancel().catch(()=>{});
  throw Error("invalid issuer response");
 }finally{reader.releaseLock();}
}

// One private SQLite database per registration. Compatible with Durable
// Object sql.exec and transactionSync. Only trusted backends may set grants.
export function productSessionStore(storage,{limit=60}={}){
 if(!Number.isSafeInteger(limit)||limit<1)throw Error("invalid quota");
 const run=(query,...args)=>[...storage.sql.exec(query,...args)];
 run("CREATE TABLE IF NOT EXISTS product_sessions (key TEXT PRIMARY KEY, subject TEXT NOT NULL, expires INTEGER NOT NULL, record TEXT NOT NULL)");
 run("CREATE INDEX IF NOT EXISTS product_subject ON product_sessions(subject)");
 run("CREATE TABLE IF NOT EXISTS product_grants (subject TEXT PRIMARY KEY, permissions TEXT NOT NULL, window INTEGER NOT NULL, used INTEGER NOT NULL)");
 const revoke=subject=>storage.transactionSync(()=>{
  run("DELETE FROM product_sessions WHERE subject=?",subject);
  run("DELETE FROM product_grants WHERE subject=?",subject);
 });
 return {
  grant(subject,permissions){
   if(typeof subject!=="string"||!subject.trim()||!Array.isArray(permissions)||!permissions.every(p=>typeof p==="string"&&p))throw Error("invalid grant");
   storage.transactionSync(()=>{
    run("DELETE FROM product_sessions WHERE subject=?",subject);
    run("INSERT OR REPLACE INTO product_grants VALUES(?,?,0,0)",subject,JSON.stringify(permissions));
   });
  },
  revoke,
  create(key,record){
   return storage.transactionSync(()=>{
    run("DELETE FROM product_sessions WHERE expires<=?",Date.now());
    if(!run("SELECT 1 FROM product_grants WHERE subject=?",record.subject).length)return false;
    run("INSERT INTO product_sessions VALUES(?,?,?,?)",key,record.subject,record.expiresAt,JSON.stringify(record));
    return true;
   });
  },
  admit(key,operation){
   return storage.transactionSync(()=>{
    const [row]=run("SELECT s.record,s.subject,g.permissions,g.window,g.used FROM product_sessions s JOIN product_grants g USING(subject) WHERE s.key=? AND s.expires>?",key,Date.now());
    if(!row)return null;
    if(!JSON.parse(row.permissions).includes(operation))return 403;
    const window=Math.floor(Date.now()/60000),used=row.window===window?row.used:0;
    if(used>=limit)return 429;
    run("UPDATE product_grants SET window=?,used=? WHERE subject=?",window,used+1,row.subject);
    return {...JSON.parse(row.record),operation};
   });
  },
  remove(key){run("DELETE FROM product_sessions WHERE key=?",key);}
 };
}

// Mount only on a private service binding dedicated to Account, never on a
// public route. The registration and store come from trusted configuration.
export function productRevocationService(clientId,store){
 return {async fetch(request){
  if(request.url!=="https://internal/revoke"||request.method!=="POST")return new Response(null,{status:404});
  try{
   const input=await boundedJSON(request);
   if(!clientId||input?.clientId!==clientId||typeof input.subject!=="string"||!input.subject.trim())return new Response(null,{status:403});
   await store.revoke(input.subject);
   return new Response(null,{status:204});
  }catch{return new Response(null,{status:503});}
 }};
}
