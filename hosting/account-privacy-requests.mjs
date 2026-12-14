// Private request records only. This module cannot erase data, dispatch processors,
// approve retention, or issue product exports. The Worker verifies Auth first.
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const isUuid=value=>typeof value==="string"&&uuid.test(value);
const products=Object.freeze(["account","orders","processors","studio"]);
export const PRIVACY_REQUEST_LIMITS=Object.freeze({history:100,createsPerDay:3,page:100});
export const PRIVACY_COVERAGE=Object.freeze([
 Object.freeze({product:"account",categories:["profile","identity","sessions","security"],review:"inventory_required",excludedFromExport:["passwords","MFA secrets","tokens","recovery material"]}),
 Object.freeze({product:"studio",categories:["repositories","memberships","integrations","Pages"],review:"inventory_and_shared_ownership_required"}),
 Object.freeze({product:"orders",categories:["orders","replies","contracts"],review:"retention_and_legal_holds_required"}),
 Object.freeze({product:"processors",categories:["Storage","email","hosting","diagnostics","backups"],review:"processor_and_backup_inventory_required"})
]);
function json(status,value){return Response.json(value,{status,headers:{"Cache-Control":"private, no-store","Content-Type":"application/json","X-Content-Type-Options":"nosniff","X-Robots-Tag":"noindex, nofollow","Referrer-Policy":"no-referrer","Content-Security-Policy":"default-src 'none'; frame-ancestors 'none'"}});}
function exact(value,keys){return !!value&&typeof value==="object"&&!Array.isArray(value)&&Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));}
export function privacyInput(value){
 if(!value||typeof value!=="object"||Array.isArray(value))return null;
 if(value.operation==="list")return exact(value,["operation"])?{operation:"list"}:null;
 if(value.operation==="receipt")return exact(value,["operation","id"])&&isUuid(value.id)?{operation:"receipt",id:value.id}:null;
 if(value.operation==="cancel")return exact(value,["operation","id","revision","confirmation"])&&isUuid(value.id)&&Number.isSafeInteger(value.revision)&&value.revision>=1&&value.revision<=2&&value.confirmation==="CANCEL REQUEST"?{operation:"cancel",id:value.id,revision:value.revision}:null;
 if(value.operation!=="create"||!exact(value,["operation","kind","products","confirmation","idempotencyKey"]))return null;
 if(!["export","erasure"].includes(value.kind)||!isUuid(value.idempotencyKey)||value.confirmation!==(value.kind==="erasure"?"REQUEST ERASURE":"REQUEST EXPORT"))return null;
 if(!Array.isArray(value.products)||value.products.length<1||value.products.length>products.length||value.products.some(item=>!products.includes(item))||new Set(value.products).size!==value.products.length)return null;
 const chosen=[...value.products].sort();
 if(value.kind==="erasure"&&JSON.stringify(chosen)!==JSON.stringify(products))return null;
 return {operation:"create",kind:value.kind,products:chosen,idempotencyKey:value.idempotencyKey};
}
// Call only after first-party Auth /user has validated this SAME access token.
// A rotated access token is not a new login. No browser-supplied claims are used.
export function privacyAuthority(session,user,authOrigin,sensitive,now=Date.now()){
 if(!session||session.revocationPending||!isUuid(user?.id)||session.userId!==user.id||
    !user.email_confirmed_at||user.is_anonymous===true||user.deleted_at||
    !Number.isSafeInteger(session.expiresAt)||session.expiresAt<=now)return null;
 let claims;
 try{
  const pieces=session.accessToken.split(".");
  if(pieces.length!==3)return null;
  claims=JSON.parse(atob(pieces[1].replace(/-/g,"+").replace(/_/g,"/")));
 }catch{return null;}
 if(claims.sub!==user.id||claims.iss!==authOrigin+"/auth/v1"||claims.aud!=="authenticated"||
    Object.hasOwn(claims,"client_id")||!isUuid(claims.session_id)||
    !Number.isSafeInteger(claims.exp)||claims.exp*1000<=now)return null;
 const authority={subject:user.id,validUntil:Math.min(now+10000,session.expiresAt,claims.exp*1000)};
 if(!sensitive)return authority;
 if(!Number.isSafeInteger(session.createdAt)||session.createdAt>now||session.createdAt<now-300000||
    claims.aal!=="aal2"||!Array.isArray(claims.amr)||
    !Array.isArray(user.factors)||!user.factors.some(f=>f.status==="verified"&&f.factor_type==="totp"&&isUuid(f.id)))return null;
 const times=claims.amr.filter(a=>a&&a.method==="totp"&&Number.isSafeInteger(a.timestamp)).map(a=>a.timestamp*1000);
 if(!times.length)return null;
 const mfaAt=Math.max(...times);
 if(mfaAt>now||mfaAt<=now-300000)return null;
 authority.loginAt=session.createdAt;authority.mfaAt=mfaAt;
 authority.validUntil=Math.min(authority.validUntil,session.createdAt+300000,mfaAt+300000);
 return authority.validUntil>now?authority:null;
}
async function hash(value){return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value))),b=>b.toString(16).padStart(2,"0")).join("");}
function record(row){return {id:row.id,kind:row.kind,products:JSON.parse(row.products),status:row.status,createdAt:row.created_at,updatedAt:row.updated_at,revision:row.revision};}
function authorityValid(authority,sensitive,now){
 if(!authority||!isUuid(authority.subject)||!Number.isSafeInteger(authority.validUntil)||authority.validUntil<=now||authority.validUntil>now+15000)return false;
 return !sensitive||(Number.isSafeInteger(authority.loginAt)&&Number.isSafeInteger(authority.mfaAt)&&authority.loginAt<=now&&authority.mfaAt<=now&&authority.loginAt>now-300000&&authority.mfaAt>now-300000&&authority.validUntil<=Math.min(authority.loginAt+300000,authority.mfaAt+300000));
}
const schema=[
 "CREATE TABLE IF NOT EXISTS privacy_ledger_meta (id INTEGER PRIMARY KEY CHECK(id=1), version INTEGER NOT NULL CHECK(version=1), subject TEXT NOT NULL CHECK(length(subject)=36)) STRICT",
 "CREATE TABLE IF NOT EXISTS privacy_requests (id TEXT PRIMARY KEY CHECK(length(id)=36), kind TEXT NOT NULL CHECK(kind IN ('export','erasure')), products TEXT NOT NULL CHECK(length(products)<=80), status TEXT NOT NULL CHECK(status IN ('pending_review','cancelled')), created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, revision INTEGER NOT NULL CHECK(revision IN (1,2)), idempotency_hash TEXT NOT NULL UNIQUE CHECK(length(idempotency_hash)=64), payload_hash TEXT NOT NULL CHECK(length(payload_hash)=64), login_at INTEGER NOT NULL, mfa_at INTEGER NOT NULL, CHECK(updated_at>=created_at), CHECK((status='pending_review' AND revision=1) OR (status='cancelled' AND revision=2))) STRICT",
 "CREATE UNIQUE INDEX IF NOT EXISTS privacy_one_pending_kind ON privacy_requests(kind) WHERE status='pending_review'",
 "CREATE TABLE IF NOT EXISTS privacy_events (event_id INTEGER PRIMARY KEY, request_id TEXT NOT NULL REFERENCES privacy_requests(id), action TEXT NOT NULL CHECK(action IN ('created','cancelled','receipt_issued')), at INTEGER NOT NULL, login_at INTEGER NOT NULL, mfa_at INTEGER NOT NULL, UNIQUE(request_id,action)) STRICT",
 "CREATE TRIGGER IF NOT EXISTS privacy_request_immutable BEFORE UPDATE ON privacy_requests WHEN NEW.id<>OLD.id OR NEW.kind<>OLD.kind OR NEW.products<>OLD.products OR NEW.created_at<>OLD.created_at OR NEW.idempotency_hash<>OLD.idempotency_hash OR NEW.payload_hash<>OLD.payload_hash OR NEW.login_at<>OLD.login_at OR NEW.mfa_at<>OLD.mfa_at OR OLD.status<>'pending_review' OR NEW.status<>'cancelled' OR NEW.revision<>OLD.revision+1 BEGIN SELECT RAISE(ABORT,'immutable privacy request'); END",
 "CREATE TRIGGER IF NOT EXISTS privacy_request_no_delete BEFORE DELETE ON privacy_requests BEGIN SELECT RAISE(ABORT,'privacy retention review required'); END",
 "CREATE TRIGGER IF NOT EXISTS privacy_events_no_update BEFORE UPDATE ON privacy_events BEGIN SELECT RAISE(ABORT,'immutable privacy audit'); END",
 "CREATE TRIGGER IF NOT EXISTS privacy_events_no_delete BEFORE DELETE ON privacy_events BEGIN SELECT RAISE(ABORT,'privacy retention review required'); END",
 "CREATE TRIGGER IF NOT EXISTS privacy_owner_no_update BEFORE UPDATE ON privacy_ledger_meta BEGIN SELECT RAISE(ABORT,'immutable privacy owner'); END",
 "CREATE TRIGGER IF NOT EXISTS privacy_owner_no_delete BEFORE DELETE ON privacy_ledger_meta BEGIN SELECT RAISE(ABORT,'immutable privacy owner'); END"
];
export class AccountPrivacyLedger{
 constructor(ctx){
  this.ctx=ctx;this.tail=Promise.resolve();
  this.ready=ctx.blockConcurrencyWhile(async()=>{
   ctx.storage.transactionSync(()=>{for(const sql of schema)ctx.storage.sql.exec(sql);});
  });
 }
 fetch(request){const job=this.tail.then(async()=>{await this.ready;return this.dispatch(request);});this.tail=job.catch(()=>{});return job;}
 async dispatch(request){
  try{
   if(request.method!=="POST"||request.url!=="https://privacy.internal/dispatch")return json(404,{error:"not_found"});
   const raw=await request.text();if(new TextEncoder().encode(raw).length>8192)return json(400,{error:"invalid_request"});
   let envelope;try{envelope=JSON.parse(raw);}catch{return json(400,{error:"invalid_request"});}
   const input=privacyInput(envelope?.input);
   if(!exact(envelope,["input","authority"])||!input)return json(400,{error:"invalid_request"});
   const sensitive=input.operation!=="list",authority=envelope.authority;
   if(!authorityValid(authority,sensitive,Date.now()))return json(403,{error:"reauthentication_required"});
   let idem,payload;
   if(input.operation==="create"){
    idem=await hash("veyrost-privacy-idempotency-v1:"+authority.subject+":"+input.idempotencyKey);
    payload=await hash(JSON.stringify({kind:input.kind,products:input.products}));
   }
   return this.ctx.storage.transactionSync(()=>{
    // Recheck inside the actual write transaction, including after hashing.
    const now=Date.now(),sql=this.ctx.storage.sql;
    if(!authorityValid(authority,sensitive,now))return json(403,{error:"reauthentication_required"});
    let meta=[...sql.exec("SELECT version,subject FROM privacy_ledger_meta WHERE id=1")][0];
    if(!meta){sql.exec("INSERT INTO privacy_ledger_meta(id,version,subject) VALUES(1,1,?)",authority.subject);meta={version:1,subject:authority.subject};}
    if(meta.version!==1||meta.subject!==authority.subject)return json(403,{error:"access_denied"});
    const audit=(id,action)=>sql.exec("INSERT INTO privacy_events(request_id,action,at,login_at,mfa_at) VALUES(?,?,?,?,?) ON CONFLICT(request_id,action) DO NOTHING",id,action,now,authority.loginAt,authority.mfaAt);
    if(input.operation==="list"){
     const requests=[...sql.exec("SELECT * FROM privacy_requests ORDER BY created_at DESC,id DESC LIMIT 100")].map(record);
     return json(200,{subject:meta.subject,requests,coverage:PRIVACY_COVERAGE,limits:PRIVACY_REQUEST_LIMITS,execution:"manual_review_required"});
    }
    if(input.operation==="create"){
     const retry=[...sql.exec("SELECT * FROM privacy_requests WHERE idempotency_hash=?",idem)][0];
     if(retry)return retry.payload_hash===payload?json(200,{subject:meta.subject,request:record(retry),created:false}):json(409,{error:"idempotency_conflict"});
     if([...sql.exec("SELECT id FROM privacy_requests WHERE kind=? AND status='pending_review'",input.kind)].length)return json(409,{error:"request_pending"});
     const total=[...sql.exec("SELECT count(*) AS count FROM privacy_requests")][0].count;
     if(total>=PRIVACY_REQUEST_LIMITS.history)return json(429,{error:"privacy_capacity"});
     const recent=[...sql.exec("SELECT count(*) AS count FROM privacy_requests WHERE created_at>?",now-86400000)][0].count;
     if(recent>=PRIVACY_REQUEST_LIMITS.createsPerDay)return json(429,{error:"rate_limited"});
     const id=crypto.randomUUID();
     sql.exec("INSERT INTO privacy_requests(id,kind,products,status,created_at,updated_at,revision,idempotency_hash,payload_hash,login_at,mfa_at) VALUES(?,?,?,'pending_review',?,?,1,?,?,?,?)",id,input.kind,JSON.stringify(input.products),now,now,idem,payload,authority.loginAt,authority.mfaAt);
     audit(id,"created");
     const created=[...sql.exec("SELECT * FROM privacy_requests WHERE id=?",id)][0];
     return json(200,{subject:meta.subject,request:record(created),created:true});
    }
    const row=[...sql.exec("SELECT * FROM privacy_requests WHERE id=?",input.id)][0];
    if(!row)return json(404,{error:"not_found"});
    if(input.operation==="cancel"){
     if(row.status==="cancelled"&&(input.revision===1||input.revision===2))return json(200,{subject:meta.subject,request:record(row),cancelled:true});
     if(row.status!=="pending_review"||row.revision!==input.revision)return json(409,{error:"invalid_revision"});
     sql.exec("UPDATE privacy_requests SET status='cancelled',revision=revision+1,updated_at=? WHERE id=? AND status='pending_review' AND revision=?",now,input.id,input.revision);
     audit(input.id,"cancelled");
     return json(200,{subject:meta.subject,request:record([...sql.exec("SELECT * FROM privacy_requests WHERE id=?",input.id)][0]),cancelled:true});
    }
    audit(input.id,"receipt_issued");
    return json(200,{subject:meta.subject,receipt:{
     format:"veyrost-privacy-request-v1",scope:"request_metadata_only",execution:"manual_review_required",
     subject:meta.subject,request:record(row),coverage:PRIVACY_COVERAGE.filter(item=>JSON.parse(row.products).includes(item.product)),
     events:[...sql.exec("SELECT action,at,login_at AS loginAt,mfa_at AS mfaAt FROM privacy_events WHERE request_id=? ORDER BY event_id",input.id)]
    }});
   });
  }catch{return json(503,{error:"unavailable"});}
 }
}
