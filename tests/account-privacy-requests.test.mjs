import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {randomUUID} from "node:crypto";
import {AccountPrivacyLedger,privacyInput,privacyAuthority,PRIVACY_COVERAGE} from "../hosting/account-privacy-requests.mjs";
import {AccountPilotSession,handleAccountSession,SESSION_COOKIE} from "../hosting/account-server-session.mjs";
const origin="https://account.veyrost.com",auth="https://abcdefghijklmnopqrst.supabase.co";
const ownerA="11111111-1111-4111-8111-111111111111",ownerB="22222222-2222-4222-8222-222222222222",factor="33333333-3333-4333-8333-333333333333";
const all=["account","orders","processors","studio"];
function database(){
 const db=new DatabaseSync(":memory:");db.exec("PRAGMA foreign_keys=ON");
 const storage={sql:{exec:(query,...args)=>db.prepare(query).all(...args)},
  transactionSync:fn=>{db.exec("BEGIN IMMEDIATE");try{const result=fn();db.exec("COMMIT");return result;}catch(error){db.exec("ROLLBACK");throw error;}}};
 return {db,ctx:{storage,blockConcurrencyWhile:fn=>fn()}};
}
function authority(subject=ownerA){const now=Date.now();return {subject,validUntil:now+10000,loginAt:now-1000,mfaAt:now-1000};}
function create(kind="erasure",overrides={}){return {operation:"create",kind,products:kind==="erasure"?all:["account"],confirmation:kind==="erasure"?"REQUEST ERASURE":"REQUEST EXPORT",idempotencyKey:randomUUID(),...overrides};}
function send(ledger,input,proof=authority()){return ledger.fetch(new Request("https://privacy.internal/dispatch",{method:"POST",body:JSON.stringify({input,authority:proof})}));}
function fixture(t){const {db,ctx}=database();t.after(()=>db.close());return {db,ctx,ledger:new AccountPrivacyLedger(ctx)};}
function token(id=ownerA,changes={}){
 return "synthetic."+Buffer.from(JSON.stringify({sub:id,iss:auth+"/auth/v1",aud:"authenticated",session_id:"44444444-4444-4444-8444-444444444444",aal:"aal2",exp:Math.floor(Date.now()/1000)+3600,amr:[{method:"totp",timestamp:Math.floor(Date.now()/1000)}],...changes})).toString("base64url")+".fixture";
}
function user(id=ownerA){return {id,email:"person@example.invalid",email_confirmed_at:"2026-12-14",factors:[{id:factor,status:"verified",factor_type:"totp"}]};}
function session(id=ownerA){return {accessToken:token(id),userId:id,createdAt:Date.now(),expiresAt:Date.now()+600000,requireAal2:true};}
function namespaceSession(env){
 const map=new Map();
 env.ACCOUNT_SESSIONS={idFromName:key=>key,get:key=>{
  if(!map.has(key)){const values=new Map();const storage={get:async k=>values.get(k),put:async(k,v)=>values.set(k,v),deleteAll:async()=>values.clear(),setAlarm:async()=>{},transaction:async fn=>fn(storage)};map.set(key,new AccountPilotSession({storage},env));}
  return {fetch:(url,init)=>map.get(key).fetch(new Request(url,init))};
 }};
 return map;
}
async function appFixture(t){
 const ledgers=new Map(),objects=[];
 const env={ACCOUNT_SERVER_PILOT:"true",ACCOUNT_TEST_PRIVACY:"true",ACCOUNT_TEST_AUTH_ORIGIN:auth,ACCOUNT_TEST_PUBLISHABLE_KEY:"sb_publishable_fixture",
 ACCOUNT_PRIVACY:{idFromName:key=>key,get:key=>{
  if(!ledgers.has(key)){const {db,ctx}=database();objects.push(db);ledgers.set(key,new AccountPrivacyLedger(ctx));}
  return {fetch:(url,init)=>ledgers.get(key).fetch(new Request(url,init))};
 }}};
 namespaceSession(env);t.after(()=>{for(const db of objects)db.close();});
 const handle="a".repeat(64),cookie=SESSION_COOKIE+"="+handle;
 await env.ACCOUNT_SESSIONS.get(handle).fetch("https://internal/create",{method:"POST",body:JSON.stringify(session())});
 return {env,cookie,handle,ledgers};
}
const request=(cookie,input,headers={})=>new Request(origin+"/api/session/privacy",{method:"POST",headers:{"Content-Type":"application/json",Origin:origin,Cookie:cookie,...headers},body:JSON.stringify(input)});
test("privacy input is explicit and rejects forged subjects, product omission, executable scope and weak confirmation",()=>{
 const good=create();assert.ok(privacyInput(good));
 for(const bad of [{...good,subject:ownerB},{...good,confirmation:"delete"},{...good,products:["account"]},{...good,products:[...all,"studio"]},{...good,products:["account","<script>"]},{...good,idempotencyKey:"guess"},{...good,idempotencyKey:[good.idempotencyKey]},{operation:"receipt",id:[randomUUID()]},{operation:"cancel",id:[randomUUID()],revision:1,confirmation:"CANCEL REQUEST"},{...good,kind:"complete"},{operation:"list",subject:ownerB},{operation:"cancel",id:randomUUID(),revision:0,confirmation:"CANCEL REQUEST"},{operation:"receipt",id:"../../other"},null,[]])assert.equal(privacyInput(bad),null);
 assert.deepEqual(privacyInput(create("export",{products:["studio","account"]})).products,["account","studio"]);
 assert.ok(PRIVACY_COVERAGE.every(item=>item.review.endsWith("required")));
});
test("privacy authority requires live direct identity, strict audience and issuer, current login and fresh original MFA",()=>{
 const current=session(),profile=user();assert.ok(privacyAuthority(current,profile,auth,true));
 for(const changed of [{...current,revocationPending:true},{...current,userId:ownerB},{...current,createdAt:Date.now()-300001},{...current,expiresAt:Date.now()-1},{...current,accessToken:token(ownerA,{client_id:randomUUID()})},{...current,accessToken:token(ownerA,{aal:"aal1"})},{...current,accessToken:token(ownerA,{aud:"other-product"})},{...current,accessToken:token(ownerA,{iss:"https://other.invalid/auth/v1"})},{...current,accessToken:token(ownerA,{exp:1})},{...current,accessToken:token(ownerA,{session_id:"missing"})},{...current,accessToken:token(ownerA,{amr:[{method:"totp",timestamp:Math.floor(Date.now()/1000)-301}]})},{...current,accessToken:token(ownerA,{amr:[{method:"totp",timestamp:Math.floor(Date.now()/1000)+60}]})}])assert.equal(privacyAuthority(changed,profile,auth,true),null);
 for(const changed of [{...profile,is_anonymous:true},{...profile,deleted_at:"today"},{...profile,email_confirmed_at:null},{...profile,factors:[]},{...profile,factors:[{id:factor,status:"unverified",factor_type:"totp"}]}])assert.equal(privacyAuthority(current,changed,auth,true),null);
 const lease=privacyAuthority(current,profile,auth,true);assert.ok(lease.validUntil<=Date.now()+10000);assert.equal("accessToken" in lease,false);
 assert.ok(privacyAuthority({...current,createdAt:Date.now()-360000},profile,auth,false),"read-only status does not fabricate reauthentication");
});
test("private ledger persists a request, one-time idempotency and bounded immutable audit in actual SQLite",async t=>{
 const {db,ctx,ledger}=fixture(t),input=create();
 const results=await Promise.all(Array.from({length:5},()=>send(ledger,input)));
 assert.deepEqual(results.map(r=>r.status),[200,200,200,200,200]);
 const values=await Promise.all(results.map(r=>r.json()));assert.equal(new Set(values.map(v=>v.request.id)).size,1);assert.equal(values.filter(v=>v.created).length,1);
 const id=values[0].request.id;assert.equal(values[0].request.status,"pending_review");
 const restarted=new AccountPrivacyLedger(ctx),list=await (await send(restarted,{operation:"list"})).json();
 assert.equal(list.subject,ownerA);assert.equal(list.requests.length,1);assert.equal(list.execution,"manual_review_required");
 const receipt=await (await send(restarted,{operation:"receipt",id})).json();
 assert.equal(receipt.receipt.scope,"request_metadata_only");assert.equal(receipt.receipt.events.length,2);
 await send(restarted,{operation:"receipt",id});assert.equal(db.prepare("SELECT count(*) AS n FROM privacy_events").get().n,2);
 const raw=JSON.stringify(db.prepare("SELECT * FROM privacy_requests").all());
 assert.doesNotMatch(raw,new RegExp(input.idempotencyKey));assert.doesNotMatch(raw,/accessToken|refreshToken|person@example|REQUEST ERASURE/);
 assert.throws(()=>db.exec("DELETE FROM privacy_requests"),/retention/);
 assert.throws(()=>db.exec("UPDATE privacy_events SET action='cancelled'"),/immutable/);
 assert.throws(()=>db.exec("DELETE FROM privacy_events"),/retention/);
 assert.throws(()=>db.exec("UPDATE privacy_ledger_meta SET subject='"+ownerB+"'"),/immutable/);
});
test("private ledger denies subject rebinding and guessing another owner's request",async t=>{
 const one=fixture(t),two=fixture(t);const {request:{id}}=await (await send(one.ledger,create())).json();
 assert.equal((await send(one.ledger,{operation:"list"},authority(ownerB))).status,403);
 for(const input of [{operation:"receipt",id},{operation:"cancel",id,revision:1,confirmation:"CANCEL REQUEST"}])assert.equal((await send(two.ledger,input,authority(ownerB))).status,404);
 assert.equal((await (await send(two.ledger,{operation:"list"},authority(ownerB))).json()).requests.length,0);
 assert.equal(one.db.prepare("SELECT status FROM privacy_requests").get().status,"pending_review");
});
test("same idempotency key with different payload conflicts; cancelled request replay never reopens it",async t=>{
 const {ledger,db}=fixture(t),input=create("export");const first=await (await send(ledger,input)).json(),id=first.request.id;
 assert.equal((await send(ledger,{...input,products:["studio"]})).status,409);
 assert.equal((await send(ledger,create("export"))).status,409);
 const cancel={operation:"cancel",id,revision:1,confirmation:"CANCEL REQUEST"};
 const answers=await Promise.all([send(ledger,cancel),send(ledger,cancel)]);
 for(const answer of answers)assert.equal((await answer.json()).request.status,"cancelled");
 assert.equal((await (await send(ledger,input)).json()).request.status,"cancelled");
 assert.equal(db.prepare("SELECT count(*) AS n FROM privacy_events WHERE action='cancelled'").get().n,1);
 assert.equal((await send(ledger,{...cancel,revision:2})).status,200);
 const fresh=await (await send(ledger,create("export"))).json();assert.notEqual(fresh.request.id,id);
 assert.equal((await send(ledger,{operation:"cancel",id:fresh.request.id,revision:2,confirmation:"CANCEL REQUEST"})).status,409);
});
test("new-request rate and capacity limits preserve cancellation, status and retained evidence",async t=>{
 const {ledger,db}=fixture(t);
 let last;
 for(let i=0;i<3;i++){
  last=(await (await send(ledger,create("export"))).json()).request;
  if(i<2)assert.equal((await send(ledger,{operation:"cancel",id:last.id,revision:1,confirmation:"CANCEL REQUEST"})).status,200);
 }
 assert.equal((await send(ledger,create())).status,429);
 assert.equal((await send(ledger,{operation:"cancel",id:last.id,revision:1,confirmation:"CANCEL REQUEST"})).status,200);
 assert.equal((await send(ledger,{operation:"list"})).status,200);
 assert.equal((await send(ledger,create("export"))).status,429);
 assert.equal(db.prepare("SELECT count(*) AS n FROM privacy_requests").get().n,3);
});
test("SQLite uniqueness and append-only constraints reject accidental policy weakening",async t=>{
 const {ledger,db}=fixture(t);await send(ledger,create());
 const row=db.prepare("SELECT * FROM privacy_requests").get();
 assert.throws(()=>db.prepare("INSERT INTO privacy_requests SELECT ?,kind,products,status,created_at,updated_at,revision,?,payload_hash,login_at,mfa_at FROM privacy_requests LIMIT 1").run(randomUUID(),"b".repeat(64)),/UNIQUE/);
 assert.throws(()=>db.prepare("UPDATE privacy_requests SET kind='export' WHERE id=?").run(row.id),/immutable/);
 assert.throws(()=>db.prepare("UPDATE privacy_requests SET status='complete' WHERE id=?").run(row.id),/immutable|CHECK/);
});
test("expired or inflated authority cannot write and public/internal route confusion fails closed",async t=>{
 const {ledger,db}=fixture(t);
 for(const proof of [{...authority(),validUntil:Date.now()-1},{...authority(),validUntil:Date.now()+60000},{...authority(),mfaAt:Date.now()-300001},{...authority(),loginAt:Date.now()+10000}])assert.equal((await send(ledger,create(),proof)).status,403);
 assert.equal(db.prepare("SELECT count(*) AS n FROM privacy_requests").get().n,0);
 assert.equal((await ledger.fetch(new Request(origin+"/api/session/privacy",{method:"POST",body:"{}"}))).status,404);
 assert.equal((await ledger.fetch(new Request("https://privacy.internal/dispatch",{method:"POST",body:"{"}))).status,400);
});
test("public privacy handler rejects CSRF, forged fields, disabled bindings and current Auth denial",async t=>{
 const {env,cookie,ledgers}=await appFixture(t);let denied=false,unavailable=false;
 t.mock.method(globalThis,"fetch",async(url)=>{assert.equal(url,auth+"/auth/v1/user");return Response.json(denied?{}:user(),{status:unavailable?503:denied?401:200});});
 assert.equal((await handleAccountSession(request(cookie,create(),{Origin:"https://studio.veyrost.com"}),env)).status,403);
 assert.equal((await handleAccountSession(request(cookie,{...create(),subject:ownerB}),env)).status,400);
 assert.equal((await handleAccountSession(request(cookie,create()),{...env,ACCOUNT_TEST_PRIVACY:"false"})).status,404);
 assert.equal((await handleAccountSession(request(cookie,create()),{...env,ACCOUNT_PRIVACY:undefined})).status,404);
 unavailable=true;assert.equal((await handleAccountSession(request(cookie,create()),env)).status,503);unavailable=false;
 assert.equal(ledgers.size,0);
 denied=true;assert.equal((await handleAccountSession(request(cookie,create()),env)).status,401);assert.equal(ledgers.size,0);
});
test("serialized privacy reads current session and Auth again before ledger mutation; no cached actor authorization",async t=>{
 const {env,cookie,ledgers}=await appFixture(t);let calls=0;
 t.mock.method(globalThis,"fetch",async(url)=>{assert.equal(url,auth+"/auth/v1/user");calls++;return calls===1?Response.json(user()):Response.json({},{status:401});});
 assert.equal((await handleAccountSession(request(cookie,create()),env)).status,401);
 assert.equal(calls,2);assert.equal(ledgers.size,0);
});
test("logout cannot overtake an admitted privacy transaction, and all later operations are denied",async t=>{
 const {env,cookie,handle}=await appFixture(t);let release,entered,checks=0;
 const gate=new Promise(resolve=>{release=resolve;}),ready=new Promise(resolve=>{entered=resolve;});
 t.mock.method(globalThis,"fetch",async(url)=>{
  if(url===auth+"/auth/v1/user"){checks++;if(checks===2){entered();await gate;}return Response.json(user());}
  if(url===auth+"/auth/v1/logout?scope=local")return new Response(null,{status:204});
  throw Error("unexpected upstream");
 });
 const submitted=handleAccountSession(request(cookie,create()),env);await ready;
 let completed=false;
 const logout=env.ACCOUNT_SESSIONS.get(handle).fetch("https://internal/revoke-device",{method:"POST",body:JSON.stringify({owner:ownerA})}).then(r=>{completed=true;return r;});
 await Promise.resolve();assert.equal(completed,false);
 release();assert.equal((await submitted).status,200);assert.equal((await logout).status,200);
 assert.equal((await handleAccountSession(request(cookie,{operation:"list"}),env)).status,401);
});
test("already revoked local session cannot reach Auth or ledger and failed storage does not report success",async t=>{
 const {env,cookie,handle,ledgers}=await appFixture(t);
 t.mock.method(globalThis,"fetch",async(url)=>{
  if(url===auth+"/auth/v1/logout?scope=local")return new Response(null,{status:503});
  if(url===auth+"/auth/v1/user")return Response.json(user());
  throw Error("unexpected");
 });
 const broken={...env,ACCOUNT_PRIVACY:{idFromName:key=>key,get:()=>({fetch:async()=>{throw Error("offline");}})}};
 const other="b".repeat(64);namespaceSession(broken);
 await broken.ACCOUNT_SESSIONS.get(other).fetch("https://internal/create",{method:"POST",body:JSON.stringify({...session(),expiresAt:Date.now()+800})});
 assert.equal((await handleAccountSession(request(SESSION_COOKIE+"="+other,create()),broken)).status,503);
 assert.equal((await env.ACCOUNT_SESSIONS.get(handle).fetch("https://internal/revoke-device",{method:"POST",body:JSON.stringify({owner:ownerA})})).status,503);
 assert.equal((await handleAccountSession(request(cookie,create()),env)).status,401);assert.equal(ledgers.size,0);
});
test("privacy request requires enrolled recent MFA even when first-party profile can be read without MFA",async t=>{
 const {env,handle,cookie,ledgers}=await appFixture(t),object=env.ACCOUNT_SESSIONS.get(handle);
 await object.fetch("https://internal/delete",{method:"POST"});
 await object.fetch("https://internal/create",{method:"POST",body:JSON.stringify({...session(),requireAal2:false,accessToken:token(ownerA,{aal:"aal1",amr:[]})})});
 t.mock.method(globalThis,"fetch",async()=>Response.json({...user(),factors:[]}));
 const response=await handleAccountSession(request(cookie,create()),env);
 assert.equal(response.status,403);assert.equal((await response.json()).error,"privacy_mfa_required");assert.equal(ledgers.size,0);
});

test("ledger rechecks authorization deadline inside the write transaction after hashing",async t=>{
 const {ledger,db}=fixture(t);
 let now=Date.now();
 t.mock.method(Date,"now",()=>now);
 const digest=crypto.subtle.digest.bind(crypto.subtle);
 t.mock.method(crypto.subtle,"digest",async(...args)=>{const result=await digest(...args);now+=1000;return result;});
 const response=await send(ledger,create(),{...authority(),validUntil:now+1500});
 assert.equal(response.status,403);
 assert.equal(db.prepare("SELECT count(*) AS n FROM privacy_requests").get().n,0);
});
test("full ledger refuses new requests without pruning previous cases or blocking status and cancellation",async t=>{
 const {ledger,db}=fixture(t);
 await send(ledger,{operation:"list"});
 const insert=db.prepare("INSERT INTO privacy_requests(id,kind,products,status,created_at,updated_at,revision,idempotency_hash,payload_hash,login_at,mfa_at) VALUES(?,'export','[\"account\"]',?,1,?,?,?,?,1,1)");
 const ids=[];
 for(let i=0;i<100;i++){const id=randomUUID(),pending=i===99;ids.push(id);insert.run(id,pending?"pending_review":"cancelled",pending?1:2,pending?1:2,i.toString(16).padStart(64,"0"),"c".repeat(64));}
 const result=await send(ledger,create());
 assert.equal(result.status,429);assert.equal((await result.json()).error,"privacy_capacity");
 assert.equal((await (await send(ledger,{operation:"list"})).json()).requests.length,100);
 assert.equal((await send(ledger,{operation:"cancel",id:ids[99],revision:1,confirmation:"CANCEL REQUEST"})).status,200);
 const closed=db.prepare("SELECT status,revision FROM privacy_requests WHERE id=?").get(ids[99]);assert.equal(closed.status,"cancelled");assert.equal(closed.revision,2);
 assert.equal(db.prepare("SELECT count(*) AS n FROM privacy_events WHERE action='cancelled'").get().n,1);
 assert.equal((await send(ledger,{operation:"receipt",id:ids[0]})).status,200);
 assert.equal(db.prepare("SELECT count(*) AS n FROM privacy_requests").get().n,100);
});

test("unresponsive private transport releases the session queue only when its ledger write lease expires", {timeout:4000},async t=>{
 const {env,handle}=await appFixture(t),object=env.ACCOUNT_SESSIONS.get(handle);
 await object.fetch("https://internal/delete",{method:"POST"});
 await object.fetch("https://internal/create",{method:"POST",body:JSON.stringify({...session(),expiresAt:Date.now()+800})});
 let authoritySent;
 env.ACCOUNT_PRIVACY={idFromName:key=>key,get:()=>({fetch:async(_url,init)=>{authoritySent=JSON.parse(init.body).authority;return new Promise(()=>{});}})};
 t.mock.method(globalThis,"fetch",async(url)=>{
  if(url===auth+"/auth/v1/user")return Response.json(user());
  if(url===auth+"/auth/v1/logout?scope=local")return new Response(null,{status:204});
  throw Error("unexpected");
 });
 const operation=object.fetch("https://internal/privacy",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(create())});
 const logout=object.fetch("https://internal/revoke-device",{method:"POST",body:JSON.stringify({owner:ownerA})});
 assert.equal((await operation).status,503);assert.ok(authoritySent.validUntil<=Date.now());
 assert.equal((await logout).status,200);
});

test("early ambiguous private transport failures cannot let logout overtake a late ledger write", {timeout:8000},async t=>{
 for(const mode of ["reject","invalid-json","wrong-owner","gateway-503"]){
  await t.test(mode,async child=>{
   const {env,handle}=await appFixture(child),object=env.ACCOUNT_SESSIONS.get(handle),{ledger,db}=fixture(child);
   await object.fetch("https://internal/delete",{method:"POST"});
   await object.fetch("https://internal/create",{method:"POST",body:JSON.stringify({...session(),expiresAt:Date.now()+650})});
   let dispatched,writeComplete=false,logoutAt=0,lateResult,proof;
   const remote=new Promise(resolve=>{dispatched=resolve;});
   env.ACCOUNT_PRIVACY={idFromName:key=>key,get:()=>({fetch:async(_url,init)=>{
    const envelope=JSON.parse(init.body);proof=envelope.authority;
    // Model delivery to the real ledger even though the reply is lost/corrupt.
    setTimeout(async()=>{lateResult=await send(ledger,envelope.input,envelope.authority);writeComplete=true;dispatched();},60);
    if(mode==="reject")throw Error("reply lost after dispatch");
    if(mode==="invalid-json")return new Response("{broken",{status:200});
    if(mode==="wrong-owner")return Response.json({subject:ownerB},{status:200});
    return Response.json({error:"unavailable"},{status:503});
   }})};
   child.mock.method(globalThis,"fetch",async(url)=>{
    if(url===auth+"/auth/v1/user")return Response.json(user());
    if(url===auth+"/auth/v1/logout?scope=local"){logoutAt=Date.now();assert.equal(writeComplete,true,"remote write orders before logout");return new Response(null,{status:204});}
    throw Error("unexpected");
   });
   const input=create(),operation=object.fetch("https://internal/privacy",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(input)});
   const logout=object.fetch("https://internal/revoke-device",{method:"POST",body:JSON.stringify({owner:ownerA})});
   await remote;assert.equal(lateResult.status,200);assert.equal(logoutAt,0);
   assert.equal((await operation).status,503);assert.equal((await logout).status,200);
   assert.ok(logoutAt>=proof.validUntil,"do not release the queue while a write lease is valid");
   assert.equal(db.prepare("SELECT count(*) AS n FROM privacy_requests").get().n,1);
   assert.equal((await send(ledger,create("export"),proof)).status,403,"no mutation after logout under expired authorization");
   assert.equal(db.prepare("SELECT count(*) AS n FROM privacy_requests").get().n,1);
  });
 }
});
