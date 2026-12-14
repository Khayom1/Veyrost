import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {randomUUID} from "node:crypto";
import {AccountRecoveryLedger,recoveryInput,recoveryBody,recoveryAuthority,consumeRecoveryProof} from "../hosting/account-recovery-requests.mjs";
import {AccountPilotSession,handleAccountSession,SESSION_COOKIE} from "../hosting/account-server-session.mjs";
const origin="https://account.veyrost.com",auth="https://abcdefghijklmnopqrst.supabase.co";
const ownerA="11111111-1111-4111-8111-111111111111",ownerB="22222222-2222-4222-8222-222222222222",factor="33333333-3333-4333-8333-333333333333";
function database(){
 const db=new DatabaseSync(":memory:");db.exec("PRAGMA foreign_keys=ON");
 const storage={sql:{exec:(q,...args)=>db.prepare(q).all(...args)},transactionSync:fn=>{db.exec("BEGIN IMMEDIATE");try{const result=fn();db.exec("COMMIT");return result;}catch(e){db.exec("ROLLBACK");throw e;}}};
 return {db,ctx:{storage,blockConcurrencyWhile:fn=>fn()}};
}
function fixture(t){const {db,ctx}=database();t.after(()=>db.close());return {db,ledger:new AccountRecoveryLedger(ctx)};}
function authority(subject=ownerA){const now=Date.now();return {subject,proofAt:now,validUntil:now+10000};}
const create=()=>({operation:"create",idempotencyKey:randomUUID(),confirmation:"REQUEST REVIEW"});
const send=(ledger,input,proof=authority())=>ledger.fetch(new Request("https://recovery.internal/dispatch",{method:"POST",body:JSON.stringify({input,authority:proof})}));
const body=request=>({email:"owner@example.invalid",otp:"12345678",captchaToken:"synthetic-captcha",request});
function token(changes={}){return "fixture."+Buffer.from(JSON.stringify({sub:ownerA,iss:auth+"/auth/v1",aud:"authenticated",session_id:"44444444-4444-4444-8444-444444444444",aal:"aal1",iat:Math.floor(Date.now()/1000),exp:Math.floor(Date.now()/1000)+3600,...changes})).toString("base64url")+".fixture";}
const profile=(changes={})=>({id:ownerA,email:"owner@example.invalid",email_confirmed_at:"2026-12-14",factors:[{id:factor,factor_type:"totp",status:"verified"}],...changes});
test("lost-factor requests accept only explicit bounded request operations and fresh email-code form",()=>{
 const good=create();assert.ok(recoveryInput(good));assert.ok(recoveryBody(body(good)));
 for(const v of [{...good,subject:ownerB},{...good,confirmation:"RESET MFA"},{...good,idempotencyKey:[good.idempotencyKey]},{operation:"cancel",id:[randomUUID()],revision:1,confirmation:"CANCEL REQUEST"},{operation:"cancel",id:randomUUID(),revision:3,confirmation:"CANCEL REQUEST"},{operation:"approve"},{operation:"status",subject:ownerA},[],null])assert.equal(recoveryInput(v),null);
 for(const v of [{...body(good),email:[body(good).email]},{...body(good),otp:12345678},{...body(good),otp:"1234"},{...body(good),captchaToken:""},{...body(good),password:"never stored"},{...body(good),request:{...good,execution:"remove"}}])assert.equal(recoveryBody(v),null);
 assert.equal(recoveryBody({...body(good),email:"OWNER@example.invalid"}).email,"owner@example.invalid");
});
test("registered-email authority is not MFA authority and rejects foreign audience/client/session or stale identity",()=>{
 const now=Date.now(),p=profile(),t=token();const result=recoveryAuthority(t,p,auth,p.email,now);
 assert.ok(result);assert.deepEqual(Object.keys(result).sort(),["proofAt","subject","validUntil"]);
 for(const changes of [{sub:ownerB},{iss:"https://foreign.invalid/auth/v1"},{aud:"studio"},{aud:["authenticated"]},{client_id:randomUUID()},{session_id:"bad"},{session_id:[randomUUID()]},{aal:"unknown"},{exp:1},{exp:Math.floor(Date.now()/1000)+10000},{iat:1},{iat:Math.floor(Date.now()/1000)+30}])assert.equal(recoveryAuthority(token(changes),p,auth,p.email,now),null);
 for(const changes of [{id:ownerB},{email:"foreign@example.invalid"},{email_confirmed_at:null},{is_anonymous:true},{deleted_at:"today"},{factors:[]},{factors:[{id:factor,status:"unverified",factor_type:"totp"}]},{factors:[{id:[factor],status:"verified",factor_type:"totp"}]}])assert.equal(recoveryAuthority(t,profile(changes),auth,p.email,now),null);
 assert.equal(recoveryAuthority(t,p,auth,p.email,now-21000),null);
 assert.equal(recoveryAuthority(t,p,auth,p.email,now+1000),null);
});
test("proof consumes recovery OTP, verifies same token, and requires confirmed temporary-session revocation",async()=>{
 for(const mode of ["valid","logout-false","logout-throw","revoked","foreign","invalid-token","wrong-email"]){
  const calls=[],issued=mode==="invalid-token"?"bad":token(mode==="foreign"?{client_id:randomUUID()}:{});
  const request=async(path,options)=>{calls.push(path);if(path==="/verify"){assert.equal(options.body.type,"recovery");assert.equal(options.body.token,"12345678");return Response.json({access_token:issued,expires_in:3600});}
   assert.equal(path,"/user");assert.equal(options.token,issued);return mode==="revoked"?Response.json({},{status:401}):Response.json(profile(mode==="wrong-email"?{email:"foreign@example.invalid"}:{}));};
  const revoke=async t=>{assert.equal(t,issued);calls.push("logout");if(mode==="logout-throw")throw Error("fixture");return mode!=="logout-false";};
  const result=await consumeRecoveryProof(auth,body(create()),request,revoke);
  assert.deepEqual(calls,["/verify","/user","logout"]);
  assert.equal(Boolean(result.authority),mode==="valid");
  if(mode!=="valid")assert.ok([403,503].includes(result.status));
  assert.doesNotMatch(JSON.stringify(result),/access_token|refresh_token|owner@example|12345678|fixture\./);
 }
 let called=false;
 const rejected=await consumeRecoveryProof(auth,body(create()),async()=>Response.json({},{status:400}),async()=>{called=true;return true;});
 assert.deepEqual(rejected,{status:400,error:"invalid_code"});assert.equal(called,false);
});
test("actual SQLite has one pending request, concurrent idempotency, owner isolation and retained one-winner cancellation",async t=>{
 const {ledger,db}=fixture(t),input=create();
 const replies=await Promise.all(Array.from({length:3},()=>send(ledger,input)));
 const results=await Promise.all(replies.map(r=>r.json()));assert.equal(new Set(results.map(r=>r.request.id)).size,1);assert.equal(results.filter(r=>r.created).length,1);
 const id=results[0].request.id;
 assert.equal((await send(ledger,create())).status,409);
 assert.equal((await send(ledger,{operation:"status"},authority(ownerB))).status,403);
 const other=fixture(t);assert.equal((await send(other.ledger,{operation:"cancel",id,revision:1,confirmation:"CANCEL REQUEST"},authority(ownerB))).status,404);
 assert.equal((await send(ledger,{operation:"cancel",id,revision:2,confirmation:"CANCEL REQUEST"})).status,409);
 const cancel={operation:"cancel",id,revision:1,confirmation:"CANCEL REQUEST"};
 const cancelled=await Promise.all([send(ledger,cancel),send(ledger,cancel)]);
 for(const r of cancelled)assert.equal((await r.json()).request.status,"cancelled");
 assert.equal((await (await send(ledger,input)).json()).request.status,"cancelled","replay never reopens cancelled request");
 assert.equal(db.prepare("SELECT count(*) n FROM recovery_requests").get().n,1);assert.equal(db.prepare("SELECT count(*) n FROM recovery_events").get().n,2);
 const latest=await (await send(ledger,{operation:"status"})).json();
 assert.equal(latest.request.id,id);assert.equal(latest.scope,"registered_email_request_only");assert.equal(latest.execution,"private_review_required");
 assert.doesNotMatch(JSON.stringify(latest),/owner@example|access_token|refresh_token|password|factor|audit|history/);
 for(const sql of ["DELETE FROM recovery_requests","DELETE FROM recovery_events","UPDATE recovery_events SET action='created'","UPDATE recovery_meta SET subject='"+ownerB+"'","UPDATE recovery_requests SET status='pending_review',revision=1"])assert.throws(()=>db.exec(sql));
});
test("actual SQLite rejects expired leases after await and retains status/cancel capacity at the 20-record limit",async t=>{
 const {ledger,db}=fixture(t);assert.equal((await send(ledger,create(),{...authority(),validUntil:Date.now()-1})).status,403);
 assert.equal(db.prepare("SELECT count(*) n FROM recovery_requests").get().n,0);
 const old=Date.now()-172800000;
 for(let i=0;i<20;i++)db.prepare("INSERT INTO recovery_requests VALUES(?,?,?,?,?,?,?)").run(randomUUID(),i===19?"pending_review":"cancelled",old+i,old+i,i===19?1:2,String(i).padStart(64,"0"),old);
 const current=db.prepare("SELECT id FROM recovery_requests WHERE status='pending_review'").get().id;
 const result=await send(ledger,{operation:"cancel",id:current,revision:1,confirmation:"CANCEL REQUEST"});
 assert.equal(result.status,200);assert.equal((await result.json()).request.revision,2);
 assert.equal((await send(ledger,create())).status,429);
 assert.equal((await (await send(ledger,{operation:"status"})).json()).request.id,current);
 assert.equal(db.prepare("SELECT count(*) n FROM recovery_requests").get().n,20);assert.equal(db.prepare("SELECT count(*) n FROM recovery_events").get().n,1);
});
test("actual SQLite daily creation budget leaves cancellation and status operational",async t=>{
 const {ledger}=fixture(t);
 for(let i=0;i<2;i++){const r=await (await send(ledger,create())).json();assert.equal((await send(ledger,{operation:"cancel",id:r.request.id,revision:1,confirmation:"CANCEL REQUEST"})).status,200);}
 const denied=await send(ledger,create());assert.equal(denied.status,429);assert.equal((await denied.json()).error,"rate_limited");assert.equal((await send(ledger,{operation:"status"})).status,200);
});
function app(t){
 const objects=[],ledgers=new Map(),sessionValues=new Map(),calls=[];
 const env={ACCOUNT_SERVER_PILOT:"true",ACCOUNT_TEST_RECOVERY_REQUESTS:"true",ACCOUNT_TEST_EMAIL_OPS:"true",ACCOUNT_TEST_TURNSTILE_SECRET:"synthetic-secret",ACCOUNT_TEST_AUTH_ORIGIN:auth,ACCOUNT_TEST_PUBLISHABLE_KEY:"sb_publishable_fixture",
 ACCOUNT_RECOVERY:{idFromName:key=>key,get:key=>{if(!ledgers.has(key)){const f=database();objects.push(f.db);ledgers.set(key,new AccountRecoveryLedger(f.ctx));}return {fetch:(url,init)=>{calls.push("ledger");return ledgers.get(key).fetch(new Request(url,init));}};}},
 ACCOUNT_SESSIONS:{idFromName:key=>key,get:key=>({fetch:async()=>Response.json(sessionValues.get(key)||{},{status:sessionValues.has(key)?200:404})})}};
 t.after(()=>objects.forEach(db=>db.close()));
 return {env,calls,ledgers,sessionValues};
}
const request=(input,headers={})=>new Request(origin+"/api/session/recovery-request",{method:"POST",headers:{"Content-Type":"application/json",Origin:origin,"CF-Connecting-IP":"192.0.2.10",...headers},body:JSON.stringify(input)});
test("public request route validates CAPTCHA and provider proof before private storage; temporary credentials never become Account cookies",async t=>{
 const {env,calls,ledgers,sessionValues}=app(t),original=globalThis.fetch;let captcha=true,logout=true,used=false,claims={},issuedToken;
 t.after(()=>{globalThis.fetch=original;});
 globalThis.fetch=async(url,options)=>{
  const parsed=new URL(url);calls.push(parsed.pathname);
  if(parsed.origin==="https://challenges.cloudflare.com")return Response.json({success:captcha,hostname:"account.veyrost.com"});
  assert.equal(parsed.origin,auth);
  if(parsed.pathname==="/auth/v1/verify"){if(used)return Response.json({},{status:400});used=true;issuedToken=token(claims);return Response.json({access_token:issuedToken,expires_in:3600});}
  if(parsed.pathname==="/auth/v1/user"){assert.equal(new Headers(options.headers).get("authorization"),"Bearer "+issuedToken);return Response.json(profile());}
  if(parsed.pathname==="/auth/v1/logout")return new Response(null,{status:logout?204:403});
  throw Error("Unexpected Auth mutation");
 };
 const value=body(create());
 assert.equal((await handleAccountSession(request(value,{Origin:"https://studio.veyrost.com"}),env)).status,403);
 assert.equal((await handleAccountSession(request({...value,subject:ownerB}),env)).status,400);assert.equal(calls.length,0);
 captcha=false;assert.equal((await handleAccountSession(request(value),env)).status,403);assert.equal(used,false);assert.equal(ledgers.size,0);
 captcha=true;logout=false;assert.equal((await handleAccountSession(request(value),env)).status,503);assert.equal(ledgers.size,0);
 used=false;logout=true;calls.length=0;
 const created=await handleAccountSession(request(value),env);assert.equal(created.status,200);assert.equal(created.headers.has("set-cookie"),false);
 const output=await created.json();assert.equal(output.request.status,"pending_review");assert.equal("subject" in output,false);assert.deepEqual(calls,["/turnstile/v0/siteverify","/auth/v1/verify","/auth/v1/user","/auth/v1/logout","ledger"]);
 assert.equal((await handleAccountSession(request(value),env)).status,400,"same OTP cannot replay");
 used=false;const retry=await handleAccountSession(request(value),env);assert.equal((await retry.json()).request.id,output.request.id);
 used=false;claims={client_id:randomUUID()};assert.equal((await handleAccountSession(request(body({operation:"status"})),env)).status,403);claims={};
 env.ACCOUNT_TEST_RECOVERY_REQUESTS="false";assert.equal((await handleAccountSession(request(value),env)).status,404);env.ACCOUNT_TEST_RECOVERY_REQUESTS="true";
 sessionValues.set("a".repeat(64),{accessToken:"private",expiresAt:Date.now()+60000});
 assert.equal((await handleAccountSession(request(value,{Cookie:SESSION_COOKIE+"="+"a".repeat(64)}),env)).status,409);
});
test("ambiguous delayed private dispatch cannot create after its short lease",async t=>{
 const {ledger,db}=fixture(t);const proof=authority();proof.validUntil=Date.now()+25;
 const pending=send(ledger,create(),proof);const initial=await pending;assert.equal(initial.status,200);
 // Hold an invocation before dispatch, then deliver after expiry as a transport
 // might do after a caller timeout. The private transaction independently denies it.
 const next=create();await new Promise(resolve=>setTimeout(resolve,30));
 assert.equal((await send(ledger,next,proof)).status,403);assert.equal(db.prepare("SELECT count(*) n FROM recovery_requests").get().n,1);
});

test("write lease is rechecked inside the SQL transaction after asynchronous hashing",async t=>{
 const {ledger,db}=fixture(t);let now=Date.now();
 t.mock.method(Date,"now",()=>now);const proof={subject:ownerA,proofAt:now,validUntil:now+500};
 const digest=crypto.subtle.digest.bind(crypto.subtle);
 t.mock.method(crypto.subtle,"digest",async(...args)=>{const result=await digest(...args);now+=1000;return result;});
 assert.equal((await send(ledger,create(),proof)).status,403);
 assert.equal(db.prepare("SELECT count(*) n FROM recovery_requests").get().n,0);
});
