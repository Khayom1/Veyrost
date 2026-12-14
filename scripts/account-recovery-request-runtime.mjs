// Actual workerd + SQLite and Chromium, with only synthetic identities.
// Every outbound Auth/CAPTCHA/browser request is intercepted; no real mailbox.
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {readFile,mkdtemp,rm} from "node:fs/promises";
import {resolve,join} from "node:path";
import {tmpdir} from "node:os";
import {randomUUID} from "node:crypto";
const require=createRequire(import.meta.url),{Miniflare}=require("miniflare"),{chromium}=require("playwright");
const bundle=resolve(process.argv[2]||"");if(!process.argv[2])throw Error("Provide the pinned Account bundle");
const root=join(bundle,"candidate/source"),publicRoot=join(bundle,"candidate/veyrost-account-pilot-release");
const origin="https://account.veyrost.com",auth="https://abcdefghijklmnopqrst.supabase.co";
const ownerA="11111111-1111-4111-8111-111111111111",ownerB="22222222-2222-4222-8222-222222222222",ownerC="33333333-3333-4333-8333-333333333333",factor="44444444-4444-4444-8444-444444444444";
const subjects=new Map([["first@example.invalid",ownerA],["second@example.invalid",ownerB],["unsecured@example.invalid",ownerC]]);
const codes=new Map(),tokens=new Map(),captchas=new Set();
let codeNumber=10000000,ipCount=0,denyLogout=false,denyUser=false,claimOverride={},mutations=0,browser;
const freshCaptcha=()=>"synthetic-captcha-"+randomUUID();
function verifyCaptcha(value){if(typeof value!=="string"||!value.startsWith("synthetic-captcha-")||captchas.has(value))return false;captchas.add(value);return true;}
function issued(id){
 const sid=randomUUID(),value="fixture."+Buffer.from(JSON.stringify({iss:auth+"/auth/v1",aud:"authenticated",sub:id,session_id:sid,aal:"aal1",iat:Math.floor(Date.now()/1000),exp:Math.floor(Date.now()/1000)+3600,...claimOverride})).toString("base64url")+".fixture";
 tokens.set(value,{id,sid,revoked:false});return {access_token:value,expires_in:3600,refresh_token:"server-only-"+randomUUID()};
}
const files={"/account.html":["account.html","text/html"],"/assets/account-pilot.mjs":["assets/account-pilot.mjs","text/javascript"],"/assets/account-pilot.css":["assets/account-pilot.css","text/css"],"/assets/veyrost-emblem.svg":["assets/veyrost-emblem.svg","image/svg+xml"],"/assets/veyrost-emblem.png":["assets/veyrost-emblem.png","image/png"]};
const persist=await mkdtemp(join(tmpdir(),"veyrost-recovery-request-"));
function runtime(enabled=true,version="candidate"){
 const currentRoot=join(bundle,version,"source"),currentPublic=join(bundle,version,"veyrost-account-pilot-release");
 return new Miniflare({
  modules:true,modulesRoot:currentRoot,scriptPath:join(currentRoot,"hosting/account-center-worker.mjs"),compatibilityDate:"2025-12-01",
  durableObjects:{ACCOUNT_SESSIONS:{className:"AccountPilotSession",useSQLite:true},...(version==="candidate"?{ACCOUNT_RECOVERY:{className:"AccountRecoveryLedger",useSQLite:true}}:{})},
  durableObjectsPersist:persist,
  bindings:{ACCOUNT_ISOLATED_TEST:"true",ACCOUNT_SERVER_PILOT:"true",ACCOUNT_TEST_EMAIL_OPS:"true",ACCOUNT_TEST_BREACH_SCREEN:"true",ACCOUNT_TEST_RECOVERY_REQUESTS:enabled?"true":"false",ACCOUNT_TEST_MFA:"true",ACCOUNT_TEST_AUTH_ORIGIN:auth,ACCOUNT_TEST_PUBLISHABLE_KEY:"sb_publishable_fixture",ACCOUNT_TEST_TURNSTILE_SITE_KEY:"fixture_sitekey",ACCOUNT_TEST_TURNSTILE_SECRET:"synthetic-secret"},
  serviceBindings:{ASSETS:async request=>{const file=files[new URL(request.url).pathname];return file?new Response(await readFile(join(currentPublic,file[0])),{headers:{"Content-Type":file[1]}}):new Response(null,{status:404});}},
  outboundService:async request=>{
   const url=new URL(request.url);
   if(url.origin==="https://challenges.cloudflare.com"){
    assert.equal(url.pathname,"/turnstile/v0/siteverify");
    const form=new URLSearchParams(await request.text());assert.equal(form.get("secret"),"synthetic-secret");assert.ok(form.get("remoteip"));
    return Response.json({success:verifyCaptcha(form.get("response")),hostname:"account.veyrost.com"});
   }
   assert.equal(url.origin,auth,"Only synthetic Auth may be contacted");
   const bearer=request.headers.get("authorization")?.replace(/^Bearer /,""),session=tokens.get(bearer);
   if(url.pathname==="/auth/v1/recover"){
    const data=await request.json();assert.equal(verifyCaptcha(data.gotrue_meta_security?.captcha_token),true);
    if(subjects.has(data.email))codes.set(data.email,String(++codeNumber));
    return Response.json({});
   }
   if(url.pathname==="/auth/v1/verify"){
    const data=await request.json();assert.equal(data.type,"recovery");
    if(!codes.has(data.email)||codes.get(data.email)!==data.token)return Response.json({},{status:400});
    codes.delete(data.email);return Response.json(issued(subjects.get(data.email)));
   }
   if(url.pathname==="/auth/v1/token"){
    const data=await request.json();assert.equal(verifyCaptcha(data.gotrue_meta_security?.captcha_token),true);
    return subjects.has(data.email)?Response.json(issued(subjects.get(data.email))):Response.json({},{status:401});
   }
   if(url.pathname==="/auth/v1/user"&&request.method==="GET"){
    if(!session||session.revoked||denyUser)return Response.json({},{status:401});
    return Response.json({id:session.id,email:[...subjects].find(([,id])=>id===session.id)[0],email_confirmed_at:"2026-12-14",factors:session.id===ownerC?[]:[{id:factor,status:"verified",factor_type:"totp"}]});
   }
   if(url.pathname==="/auth/v1/logout"){
    assert.equal(url.search,"?scope=local");
    if(denyLogout)return new Response(null,{status:403});if(session)session.revoked=true;return new Response(null,{status:204});
   }
   mutations++;throw Error("Forbidden credential/factor mutation or external protocol");
  }
 });
}
let mf=runtime();
const post=(action,input,ip)=>mf.dispatchFetch(origin+"/api/session/"+action,{method:"POST",headers:{Origin:origin,"Content-Type":"application/json","CF-Connecting-IP":ip||"192.0.2."+((++ipCount%240)+1)},body:JSON.stringify(input)});
async function codeFor(email){assert.equal((await post("recover",{email,captchaToken:freshCaptcha()})).status,202);return codes.get(email);}
const create=()=>({operation:"create",idempotencyKey:randomUUID(),confirmation:"REQUEST REVIEW"});
async function act(email,request){return post("recovery-request",{email,otp:await codeFor(email),captchaToken:freshCaptcha(),request});}
try{
 const input=create(),emailA="first@example.invalid",emailB="second@example.invalid";
 const otp=await codeFor(emailA),captcha=freshCaptcha(),payload={email:emailA,otp,captchaToken:captcha,request:input};
 const created=await post("recovery-request",payload);assert.equal(created.status,200);assert.equal(created.headers.has("set-cookie"),false);
 const row=(await created.json()).request;assert.equal(row.status,"pending_review");
 assert.equal((await post("recovery-request",payload)).status,403,"one-use CAPTCHA rejects replay before OTP");
 assert.equal((await post("recovery-request",{...payload,captchaToken:freshCaptcha()})).status,400,"one-use OTP rejects fresh-CAPTCHA replay");
 const retry=await act(emailA,input);assert.equal((await retry.json()).request.id,row.id);
 assert.equal((await (await act(emailB,{operation:"status"})).json()).request,null);
 assert.equal((await act(emailB,{operation:"cancel",id:row.id,revision:1,confirmation:"CANCEL REQUEST"})).status,404);
 assert.equal((await act("unsecured@example.invalid",create())).status,403,"no enrolled verified TOTP");
 assert.equal((await mf.dispatchFetch(origin+"/api/session/recovery-request",{method:"POST",headers:{Origin:"https://studio.veyrost.com","Content-Type":"application/json","CF-Connecting-IP":"192.0.2.247"},body:JSON.stringify(payload)})).status,403);
 for(const override of [{aud:"studio"},{client_id:randomUUID()},{session_id:"missing"},{exp:1}]){
  claimOverride=override;assert.equal((await act(emailA,{operation:"status"})).status,403);
 }claimOverride={};
 denyUser=true;assert.equal((await act(emailA,{operation:"status"})).status,403);denyUser=false;
 denyLogout=true;assert.equal((await act(emailB,create())).status,503);denyLogout=false;
 assert.equal((await (await act(emailB,{operation:"status"})).json()).request,null,"unconfirmed grant revocation cannot record a request");
 const cancel={operation:"cancel",id:row.id,revision:1,confirmation:"CANCEL REQUEST"};
 assert.equal((await act(emailA,cancel)).status,200);assert.equal((await act(emailA,cancel)).status,200);
 assert.equal((await (await act(emailA,input)).json()).request.status,"cancelled");
 const concurrent=create();const results=await Promise.all([act(emailB,concurrent),act(emailB,concurrent)]);
 // Email issuance itself is single-latest-code. At most one concurrent proof
 // can succeed; any successful retries converge on the same SQLite request.
 assert.ok(results.every(r=>[200,400].includes(r.status)));const accepted=await Promise.all(results.filter(r=>r.status===200).map(r=>r.json()));
 assert.ok(accepted.length>=1);assert.equal(new Set(accepted.map(r=>r.request.id)).size,1);
 const bId=accepted[0].request.id;await act(emailB,{operation:"cancel",id:bId,revision:1,confirmation:"CANCEL REQUEST"});
 const login=await post("login",{email:emailA,password:"synthetic-password",captchaToken:freshCaptcha()});
 assert.equal(login.status,403);assert.equal((await login.json()).error,"mfa_code_required");assert.equal(login.headers.has("set-cookie"),false);
 const rate=await Promise.all(Array.from({length:13},()=>post("recovery-request",{},"203.0.113.101")));
 assert.equal(rate.filter(r=>r.status===429).length,1);assert.equal(rate.find(r=>r.status===429).headers.get("retry-after"),"60");
 assert.equal(mutations,0);
 console.log("PASS recovery request workerd SQLite: three identities, CAPTCHA/OTP replay, IDOR/CSRF, revoked/foreign/expired claims, required grant revocation and unchanged MFA login boundary");
 await mf.dispose();mf=runtime(false);
 assert.equal((await post("recovery-request",payload)).status,404);
 assert.match(await (await mf.dispatchFetch(origin+"/account")).text(),/data-recovery-requests="false"/);
 await mf.dispose();mf=runtime(false,"recovery-rollback");
 assert.equal((await post("recovery-request",payload)).status,404,"pinned five-module predecessor has no new endpoint");
 assert.equal((await mf.dispatchFetch(origin+"/account")).status,200,"prior Account remains available");
 await mf.dispose();mf=runtime();
 assert.equal((await (await act(emailA,{operation:"status"})).json()).request.id,row.id);
 console.log("PASS recovery request persistent SQLite restart, disabled-route rollback and pinned five-module predecessor rollback retain records without granting access");

 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined});
 const ctx=await browser.newContext({viewport:{width:320,height:850}});
 let lostReply=false,held=null,browserIp=1;
 await ctx.route("**/*",async route=>{
  const request=route.request(),url=new URL(request.url());
  if(url.origin==="https://challenges.cloudflare.com")return route.fulfill({contentType:"application/javascript",body:'window.turnstile={render:(_id,o)=>{window.fixtureCaptcha=o;queueMicrotask(()=>o.callback("synthetic-captcha-"+crypto.randomUUID()));return 1;},reset:()=>queueMicrotask(()=>window.fixtureCaptcha.callback("synthetic-captcha-"+crypto.randomUUID()))};'});
  if(url.origin!==origin)return route.abort();
  const headers=await request.allHeaders();headers["cf-connecting-ip"]="198.51.100."+((browserIp++%230)+1);
  const reply=await mf.dispatchFetch(request.url(),{method:request.method(),headers,body:request.postDataBuffer()??undefined});
  if(url.pathname==="/api/session/recovery-request"){
   const sent=JSON.parse(request.postData());assert.equal("password" in sent,false);assert.equal("subject" in sent,false);
   assert.equal(reply.headers.has("set-cookie"),false);
   if(lostReply&&sent.request.operation==="create"){lostReply=false;assert.equal(reply.status,200);return route.fulfill({status:503,json:{error:"unavailable"}});}
   if(held){const gate=held;held=null;gate.entered();await gate.wait;}
  }
  return route.fulfill({status:reply.status,headers:Object.fromEntries(reply.headers),body:Buffer.from(await reply.arrayBuffer())});
 });
 const page=await ctx.newPage(),errors=[];page.on("pageerror",e=>errors.push(e.message));
 await page.addInitScript({path:require.resolve("axe-core/axe.min.js")});
 await page.goto(origin+"/account");await page.locator("#login").waitFor({state:"visible"});
 await page.locator("#lost-factor-mode").click();await page.locator('input[name="email"]').fill(emailA);
 const sendEmail=async()=>{await page.locator("#submit:enabled").waitFor();await page.locator("#submit").click();await page.locator("#recovery-controls").waitFor({state:"visible"});};
 await sendEmail();
 for(const lang of ["tg","ru","en"]){
  await page.locator("#language").selectOption(lang);assert.equal(await page.locator("html").getAttribute("lang"),lang);
  for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:850});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"recovery width "+lang+" "+width);}
  const violations=await page.evaluate(async()=>(await window.axe.run(document,{runOnly:{type:"tag",values:["wcag2a","wcag2aa","wcag21a","wcag21aa","wcag22aa"]}})).violations.map(v=>[v.id,v.nodes.map(n=>n.target)]));
  assert.deepEqual(violations,[]);
 }
 const submit=async(confirmation="")=>{
  await page.locator('input[name="otp"]').fill(codes.get(emailA));
  if(confirmation)await page.locator('input[name="recoveryConfirmation"]').fill(confirmation);
  await page.locator("#submit:enabled").waitFor();await page.locator("#submit").focus();await page.keyboard.press("Enter");
 };
 lostReply=true;await submit("REQUEST REVIEW");
 await page.waitForFunction(()=>document.getElementById("status").textContent.includes("unavailable"));
 assert.equal(await page.locator("#recovery-receipt").isVisible(),false);
 await page.locator("#recovery-new-code").click();await sendEmail();await submit("REQUEST REVIEW");
 await page.locator("#recovery-receipt").waitFor({state:"visible"});assert.match(await page.locator("#recovery-result").textContent(),/Waiting for private review/);
 assert.equal(await page.locator("#signed").isVisible(),false);assert.deepEqual(await ctx.cookies(),[]);
 const browserId=await page.locator("#recovery-result p").nth(1).textContent();
 await page.locator("#recovery-operation").selectOption("cancel");await page.locator("#recovery-new-code").click();await sendEmail();await submit("CANCEL REQUEST");
 await page.waitForFunction(()=>document.getElementById("recovery-result").textContent.includes("Request cancelled"));
 assert.ok((await page.locator("#recovery-result").textContent()).includes(browserId));
 assert.equal(await page.locator('input[name="otp"]').inputValue(),"");
 assert.equal(await page.locator('input[name="password"]').inputValue(),"");
 assert.deepEqual(await page.evaluate(()=>({local:localStorage.length,session:sessionStorage.length})),{local:0,session:0});
 await page.locator("#recovery-operation").selectOption("status");await page.locator("#recovery-new-code").click();await sendEmail();
 let entered,release;const pending=new Promise(resolve=>{entered=resolve;});held={entered,wait:new Promise(resolve=>{release=resolve;})};
 await submit();await pending;
 await page.evaluate(()=>{window.dispatchEvent(new PageTransitionEvent("pagehide",{persisted:true}));window.dispatchEvent(new PageTransitionEvent("pageshow",{persisted:true}));});
 release();await page.waitForFunction(()=>document.getElementById("login").getAttribute("aria-busy")==="false");
 assert.equal(await page.locator("#recovery-receipt").isVisible(),false);assert.equal(await page.locator("#recovery-result").textContent(),"");assert.equal(await page.locator('input[name="otp"]').inputValue(),"");assert.equal(await page.locator("#recovery-controls").isVisible(),false);assert.equal(await page.locator("#recovery-intro").isVisible(),true);
 assert.deepEqual(errors,[]);assert.equal(mutations,0);
 console.log("PASS recovery request Chromium: real persisted create/lost-response retry/cancel, no session cookie or credential mutation, TG/RU/EN, four widths, axe, keyboard, no browser storage and pagehide late-response suppression");
 await ctx.close();
}finally{
 if(browser)await browser.close();await mf.dispose();await rm(persist,{recursive:true,force:true});
}
