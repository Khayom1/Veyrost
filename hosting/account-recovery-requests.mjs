// Request-only intake. Registered-email control is not MFA recovery authority.
// No factor mutation, credential reset, Account session or product grant exists here.
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const isUuid=v=>typeof v==="string"&&uuid.test(v);
const exact=(v,keys)=>!!v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
export const RECOVERY_REQUEST_LIMITS=Object.freeze({history:20,createsPerDay:2});
export const RECOVERY_REQUEST_SCOPE="registered_email_request_only";
const json=(status,value)=>Response.json(value,{status,headers:{"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","X-Robots-Tag":"noindex, nofollow","Referrer-Policy":"no-referrer","Content-Security-Policy":"default-src 'none'; frame-ancestors 'none'"}});
export function recoveryInput(value){
 if(!value||typeof value!=="object"||Array.isArray(value))return null;
 if(value.operation==="status"&&exact(value,["operation"]))return {operation:"status"};
 if(value.operation==="create"&&exact(value,["operation","idempotencyKey","confirmation"])&&isUuid(value.idempotencyKey)&&value.confirmation==="REQUEST REVIEW")return {operation:"create",idempotencyKey:value.idempotencyKey,confirmation:value.confirmation};
 if(value.operation==="cancel"&&exact(value,["operation","id","revision","confirmation"])&&isUuid(value.id)&&Number.isSafeInteger(value.revision)&&[1,2].includes(value.revision)&&value.confirmation==="CANCEL REQUEST")return {operation:"cancel",id:value.id,revision:value.revision,confirmation:value.confirmation};
 return null;
}
export function recoveryBody(value){
 if(!exact(value,["email","otp","captchaToken","request"])||typeof value.email!=="string"||value.email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.email)||typeof value.otp!=="string"||!/^[0-9]{8}$/.test(value.otp)||typeof value.captchaToken!=="string"||!value.captchaToken||value.captchaToken.length>4096)return null;
 const request=recoveryInput(value.request);
 return request?{email:value.email.toLowerCase(),otp:value.otp,captchaToken:value.captchaToken,request}:null;
}
// This is claim inspection only AFTER /user validates this exact provider-issued
// access token. It never accepts a JWT, subject or authority supplied by a browser.
export function recoveryAuthority(token,user,authOrigin,email,verifiedAt,now=Date.now()){
 if(!isUuid(user?.id)||typeof user.email!=="string"||user.email.toLowerCase()!==email||!user.email_confirmed_at||user.is_anonymous===true||user.deleted_at||
    !Array.isArray(user.factors)||user.factors.some(f=>!f||!["verified","unverified"].includes(f.status))||!user.factors.some(f=>f.status==="verified"&&f.factor_type==="totp"&&isUuid(f.id))||
    !Number.isSafeInteger(verifiedAt)||verifiedAt>now||verifiedAt<=now-20000)return null;
 let claims;try{const pieces=token.split(".");if(pieces.length!==3)return null;claims=JSON.parse(atob(pieces[1].replace(/-/g,"+").replace(/_/g,"/")));}catch{return null;}
 if(claims.sub!==user.id||claims.iss!==authOrigin+"/auth/v1"||claims.aud!=="authenticated"||Object.hasOwn(claims,"client_id")||!isUuid(claims.session_id)||!["aal1","aal2"].includes(claims.aal)||
    !Number.isSafeInteger(claims.iat)||claims.iat*1000>now+1000||claims.iat*1000<verifiedAt-60000||
    !Number.isSafeInteger(claims.exp)||claims.exp*1000<=now||claims.exp*1000>now+7200000)return null;
 return {subject:user.id,proofAt:verifiedAt,validUntil:Math.min(now+10000,verifiedAt+20000,claims.exp*1000)};
}
// Dependencies are private server adapters. The Worker binds them to the single
// configured first-party Auth project. Tests use only disposable local Auth.
export async function consumeRecoveryProof(authOrigin,input,requestAuth,revoke){
 let token,result={status:503,error:"unavailable"},revoked=false;
 try{
  const proofAt=Date.now();
  const response=await requestAuth("/verify",{method:"POST",body:{type:"recovery",email:input.email,token:input.otp,gotrue_meta_security:{captcha_token:input.captchaToken}}});
  if(!response.ok)return {status:response.status===429?429:response.status>=500?503:400,error:response.status===429?"rate_limited":response.status>=500?"unavailable":"invalid_code"};
  const issued=await response.json();token=issued.access_token;
  if(typeof token!=="string"||!token||!Number.isSafeInteger(issued.expires_in)||issued.expires_in<1||issued.expires_in>7200)throw Error("invalid grant");
  const check=await requestAuth("/user",{token});
  if(!check.ok)result={status:check.status===401||check.status===403?403:503,error:check.status===401||check.status===403?"recovery_proof_required":"unavailable"};
  else{
   const authority=recoveryAuthority(token,await check.json(),authOrigin,input.email,proofAt);
   result=authority?{authority}:{status:403,error:"recovery_proof_required"};
  }
 }catch{result={status:503,error:"unavailable"};}
 finally{if(typeof token==="string"&&token)try{revoked=await revoke(token)===true;}catch{}}
 // A consumed OTP is never enough to acknowledge intake when the provisional
 // provider session could not be closed. No token is retained in the ledger.
 if(!revoked||result.authority?.validUntil<=Date.now())return {status:503,error:"unavailable"};
 return result;
}
function validAuthority(a,now){
 return exact(a,["subject","proofAt","validUntil"])&&isUuid(a.subject)&&Number.isSafeInteger(a.proofAt)&&a.proofAt<=now&&a.proofAt>now-20000&&Number.isSafeInteger(a.validUntil)&&a.validUntil>now&&a.validUntil<=Math.min(now+15000,a.proofAt+20000);
}
const schema=[
 "CREATE TABLE IF NOT EXISTS recovery_meta(id INTEGER PRIMARY KEY CHECK(id=1),version INTEGER NOT NULL CHECK(version=1),subject TEXT NOT NULL CHECK(length(subject)=36)) STRICT",
 "CREATE TABLE IF NOT EXISTS recovery_requests(id TEXT PRIMARY KEY CHECK(length(id)=36),status TEXT NOT NULL CHECK(status IN ('pending_review','cancelled')),created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL,revision INTEGER NOT NULL CHECK(revision IN (1,2)),idempotency_hash TEXT NOT NULL UNIQUE CHECK(length(idempotency_hash)=64),proof_at INTEGER NOT NULL,CHECK(updated_at>=created_at),CHECK((status='pending_review' AND revision=1) OR (status='cancelled' AND revision=2))) STRICT",
 "CREATE UNIQUE INDEX IF NOT EXISTS recovery_one_pending ON recovery_requests(status) WHERE status='pending_review'",
 "CREATE TABLE IF NOT EXISTS recovery_events(event_id INTEGER PRIMARY KEY,request_id TEXT NOT NULL REFERENCES recovery_requests(id),action TEXT NOT NULL CHECK(action IN ('created','cancelled')),at INTEGER NOT NULL,proof_at INTEGER NOT NULL,UNIQUE(request_id,action)) STRICT",
 "CREATE TRIGGER IF NOT EXISTS recovery_request_immutable BEFORE UPDATE ON recovery_requests WHEN NEW.id<>OLD.id OR NEW.created_at<>OLD.created_at OR NEW.idempotency_hash<>OLD.idempotency_hash OR NEW.proof_at<>OLD.proof_at OR OLD.status<>'pending_review' OR NEW.status<>'cancelled' OR NEW.revision<>2 BEGIN SELECT RAISE(ABORT,'immutable recovery request'); END",
 "CREATE TRIGGER IF NOT EXISTS recovery_request_no_delete BEFORE DELETE ON recovery_requests BEGIN SELECT RAISE(ABORT,'review retention first'); END",
 "CREATE TRIGGER IF NOT EXISTS recovery_events_no_update BEFORE UPDATE ON recovery_events BEGIN SELECT RAISE(ABORT,'immutable recovery audit'); END",
 "CREATE TRIGGER IF NOT EXISTS recovery_events_no_delete BEFORE DELETE ON recovery_events BEGIN SELECT RAISE(ABORT,'review retention first'); END",
 "CREATE TRIGGER IF NOT EXISTS recovery_owner_no_update BEFORE UPDATE ON recovery_meta BEGIN SELECT RAISE(ABORT,'immutable recovery owner'); END",
 "CREATE TRIGGER IF NOT EXISTS recovery_owner_no_delete BEFORE DELETE ON recovery_meta BEGIN SELECT RAISE(ABORT,'immutable recovery owner'); END"
];
const record=row=>row?{id:row.id,status:row.status,createdAt:row.created_at,updatedAt:row.updated_at,revision:row.revision}:null;
const digest=async value=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value))),n=>n.toString(16).padStart(2,"0")).join("");
export class AccountRecoveryLedger{
 constructor(ctx){this.ctx=ctx;this.tail=Promise.resolve();this.ready=ctx.blockConcurrencyWhile(async()=>ctx.storage.transactionSync(()=>{for(const query of schema)ctx.storage.sql.exec(query);}));}
 fetch(request){const job=this.tail.then(async()=>{await this.ready;return this.dispatch(request);});this.tail=job.catch(()=>{});return job;}
 async dispatch(request){
  try{
   if(request.method!=="POST"||request.url!=="https://recovery.internal/dispatch")return json(404,{error:"not_found"});
   const raw=await request.text();if(new TextEncoder().encode(raw).length>4096)return json(400,{error:"invalid_request"});
   const envelope=JSON.parse(raw),input=recoveryInput(envelope?.input),authority=envelope?.authority;
   if(!exact(envelope,["input","authority"])||!input)return json(400,{error:"invalid_request"});
   if(!validAuthority(authority,Date.now()))return json(403,{error:"recovery_proof_required"});
   const idem=input.operation==="create"?await digest("veyrost-recovery-request-v1:"+authority.subject+":"+input.idempotencyKey):null;
   return this.ctx.storage.transactionSync(()=>{
    const sql=this.ctx.storage.sql,now=Date.now();
    if(!validAuthority(authority,now))return json(403,{error:"recovery_proof_required"});
    let meta=[...sql.exec("SELECT version,subject FROM recovery_meta WHERE id=1")][0];
    if(!meta){sql.exec("INSERT INTO recovery_meta(id,version,subject) VALUES(1,1,?)",authority.subject);meta={version:1,subject:authority.subject};}
    if(meta.version!==1||meta.subject!==authority.subject)return json(403,{error:"access_denied"});
    const answer=(row,extra={})=>json(200,{subject:meta.subject,scope:RECOVERY_REQUEST_SCOPE,execution:"private_review_required",request:record(row),...extra});
    const audit=(id,action)=>sql.exec("INSERT INTO recovery_events(request_id,action,at,proof_at) VALUES(?,?,?,?) ON CONFLICT(request_id,action) DO NOTHING",id,action,now,authority.proofAt);
    if(input.operation==="status")return answer([...sql.exec("SELECT * FROM recovery_requests ORDER BY rowid DESC LIMIT 1")][0]);
    if(input.operation==="create"){
     const retry=[...sql.exec("SELECT * FROM recovery_requests WHERE idempotency_hash=?",idem)][0];if(retry)return answer(retry,{created:false});
     if([...sql.exec("SELECT id FROM recovery_requests WHERE status='pending_review'")].length)return json(409,{error:"recovery_pending"});
     if([...sql.exec("SELECT count(*) AS n FROM recovery_requests")][0].n>=RECOVERY_REQUEST_LIMITS.history)return json(429,{error:"recovery_capacity"});
     if([...sql.exec("SELECT count(*) AS n FROM recovery_requests WHERE created_at>?",now-86400000)][0].n>=RECOVERY_REQUEST_LIMITS.createsPerDay)return json(429,{error:"rate_limited"});
     const id=crypto.randomUUID();
     sql.exec("INSERT INTO recovery_requests(id,status,created_at,updated_at,revision,idempotency_hash,proof_at) VALUES(?,'pending_review',?,?,1,?,?)",id,now,now,idem,authority.proofAt);audit(id,"created");
     return answer([...sql.exec("SELECT * FROM recovery_requests WHERE id=?",id)][0],{created:true});
    }
    const row=[...sql.exec("SELECT * FROM recovery_requests WHERE id=?",input.id)][0];
    if(!row)return json(404,{error:"not_found"});
    if(row.status==="cancelled")return answer(row,{cancelled:true});
    if(row.status!=="pending_review"||row.revision!==input.revision)return json(409,{error:"invalid_revision"});
    sql.exec("UPDATE recovery_requests SET status='cancelled',revision=2,updated_at=? WHERE id=? AND revision=1",now,row.id);audit(row.id,"cancelled");
    return answer([...sql.exec("SELECT * FROM recovery_requests WHERE id=?",row.id)][0],{cancelled:true});
   });
  }catch{return json(503,{error:"unavailable"});}
 }
}
