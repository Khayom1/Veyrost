// Actual workerd/SQLite persistence and browser acceptance. All identities and
// upstream requests are synthetic and every browser request is intercepted.
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {readFile,mkdtemp,rm} from "node:fs/promises";
import {resolve,join} from "node:path";
import {tmpdir} from "node:os";
import {randomUUID} from "node:crypto";
const require=createRequire(import.meta.url),{Miniflare}=require("miniflare"),{chromium}=require("playwright");
const bundle=resolve(process.argv[2]||"");
if(!process.argv[2])throw Error("Provide the exact isolated Account candidate bundle");
const root=join(bundle,"candidate/source"),publicRoot=join(bundle,"candidate/veyrost-account-pilot-release");
const origin="https://account.veyrost.com",auth="https://abcdefghijklmnopqrst.supabase.co";
const ownerA="11111111-1111-4111-8111-111111111111",ownerB="22222222-2222-4222-8222-222222222222",ownerC="33333333-3333-4333-8333-333333333333";
const factor="44444444-4444-4444-8444-444444444444",challenge="55555555-5555-4555-8555-555555555555";
const subjects=new Map([["first@example.invalid",ownerA],["second@example.invalid",ownerB],["unsecured@example.invalid",ownerC]]);
const firstTokens=new Map();let denied=null,ipCount=1,browser;
function token(id,aal="aal2"){return "synthetic."+Buffer.from(JSON.stringify({iss:auth+"/auth/v1",aud:"authenticated",sub:id,session_id:"66666666-6666-4666-8666-666666666666",aal,exp:Math.floor(Date.now()/1000)+3600,amr:aal==="aal2"?[{method:"totp",timestamp:Math.floor(Date.now()/1000)}]:[]})).toString("base64url")+".fixture";}
function subject(request){
 const value=request.headers.get("authorization")?.replace(/^Bearer /,"");
 if(firstTokens.has(value))return firstTokens.get(value);
 try{return JSON.parse(Buffer.from(value.split(".")[1],"base64url").toString()).sub;}catch{return null;}
}
const files={"/account.html":["account.html","text/html"],"/assets/account-pilot.mjs":["assets/account-pilot.mjs","text/javascript"],"/assets/account-pilot.css":["assets/account-pilot.css","text/css"],"/assets/veyrost-emblem.svg":["assets/veyrost-emblem.svg","image/svg+xml"],"/assets/veyrost-emblem.png":["assets/veyrost-emblem.png","image/png"]};
const persist=await mkdtemp(join(tmpdir(),"veyrost-privacy-workerd-"));
function runtime(enabled=true){
 return new Miniflare({
  modules:true,modulesRoot:root,scriptPath:join(root,"hosting/account-center-worker.mjs"),compatibilityDate:"2025-12-01",
  durableObjects:{ACCOUNT_SESSIONS:{className:"AccountPilotSession",useSQLite:true},ACCOUNT_PRIVACY:{className:"AccountPrivacyLedger",useSQLite:true}},
  durableObjectsPersist:persist,
  bindings:{ACCOUNT_ISOLATED_TEST:"true",ACCOUNT_SERVER_PILOT:"true",ACCOUNT_TEST_PRIVACY:enabled?"true":"false",ACCOUNT_TEST_MFA:"true",ACCOUNT_TEST_AUTH_ORIGIN:auth,ACCOUNT_TEST_PUBLISHABLE_KEY:"sb_publishable_fixture",ACCOUNT_TEST_TURNSTILE_SITE_KEY:"fixture_sitekey"},
  serviceBindings:{ASSETS:async request=>{const item=files[new URL(request.url).pathname];return item?new Response(await readFile(join(publicRoot,item[0])),{headers:{"Content-Type":item[1]}}):new Response(null,{status:404});}},
  outboundService:async request=>{
   const url=new URL(request.url);assert.equal(url.origin,auth,"No real provider may be contacted");
   if(url.pathname==="/auth/v1/token"){
    const input=await request.json(),id=subjects.get(input.email);if(!id)return Response.json({},{status:401});
    assert.equal(input.gotrue_meta_security?.captcha_token,"synthetic-captcha");
    const first=token(id,"aal1");firstTokens.set(first,id);
    return Response.json({access_token:first,expires_in:3600});
   }
   const id=subject(request);
   if(url.pathname==="/auth/v1/user"){
    if(!id||id===denied)return Response.json({},{status:401});
    return Response.json({id,email:[...subjects].find(([,value])=>value===id)[0],email_confirmed_at:"2026-12-14",factors:id===ownerC?[]:[{id:factor,status:"verified",factor_type:"totp"}]});
   }
   if(url.pathname==="/auth/v1/factors/"+factor+"/challenge")return Response.json({id:challenge});
   if(url.pathname==="/auth/v1/factors/"+factor+"/verify"){
    const data=await request.json();assert.equal(data.challenge_id,challenge);
    return data.code==="123456"?Response.json({access_token:token(id),expires_in:3600}):Response.json({},{status:422});
   }
   if(url.pathname==="/auth/v1/logout")return new Response(null,{status:204});
   throw Error("Unexpected intercepted Auth path");
  }
 });
}
let mf=runtime();
const post=(action,cookie="",data={},ip)=>mf.dispatchFetch(origin+"/api/session/"+action,{method:"POST",headers:{"Content-Type":"application/json",Origin:origin,Cookie:cookie,"CF-Connecting-IP":ip||"192.0.2."+((ipCount++%240)+1)},body:JSON.stringify(data)});
async function login(email){
 const r=await post("login","",{email,password:"synthetic-password",captchaToken:"synthetic-captcha",mfaCode:"123456"});
 assert.equal(r.status,200);return r.headers.get("set-cookie").split(";")[0];
}
const all=["account","orders","processors","studio"];
const make=()=>({operation:"create",kind:"erasure",products:all,confirmation:"REQUEST ERASURE",idempotencyKey:randomUUID()});
try{
 let a=await login("first@example.invalid"),b=await login("second@example.invalid"),c=await login("unsecured@example.invalid");
 const input=make(),answers=await Promise.all([post("privacy",a,input),post("privacy",a,input),post("privacy",a,input)]);
 for(const answer of answers)assert.equal(answer.status,200);
 const data=await Promise.all(answers.map(r=>r.json())),id=data[0].request.id;
 assert.equal(new Set(data.map(item=>item.request.id)).size,1);assert.equal(data.filter(item=>item.created).length,1);
 assert.equal(data[0].request.status,"pending_review");
 assert.equal((await (await post("privacy",b,{operation:"list"})).json()).requests.length,0);
 assert.equal((await post("privacy",b,{operation:"receipt",id})).status,404);
 assert.equal((await post("privacy",b,{operation:"cancel",id,revision:1,confirmation:"CANCEL REQUEST"})).status,404);
 assert.equal((await post("privacy",a,{...input,subject:ownerB})).status,400);
 assert.equal((await post("privacy",a,{...input,confirmation:"delete"})).status,400);
 assert.equal((await post("privacy",a,{...input,products:["account"]})).status,400);
 assert.equal((await post("privacy",c,make())).status,403);
 assert.equal((await post("privacy",a,make())).status,409);
 assert.equal((await post("privacy",a,{...input,kind:"export",confirmation:"REQUEST EXPORT",products:["account"]})).status,409);
 const cross=await mf.dispatchFetch(origin+"/api/session/privacy",{method:"POST",headers:{Origin:"https://studio.veyrost.com","Content-Type":"application/json",Cookie:a,"CF-Connecting-IP":"192.0.2.240"},body:JSON.stringify(input)});
 assert.equal(cross.status,403);
 const cancel={operation:"cancel",id,revision:1,confirmation:"CANCEL REQUEST"};
 assert.equal((await post("privacy",a,cancel)).status,200);assert.equal((await post("privacy",a,cancel)).status,200);
 assert.equal((await (await post("privacy",a,input)).json()).request.status,"cancelled");
 const receipt=await (await post("privacy",a,{operation:"receipt",id})).json();
 assert.equal(receipt.receipt.scope,"request_metadata_only");assert.equal(receipt.receipt.events.length,3);
 assert.doesNotMatch(JSON.stringify(receipt),/first@example|synthetic-password|access_token|refresh_token|idempotencyKey/);
 assert.equal((await post("logout",a)).status,200);
 assert.equal((await post("privacy",a,{operation:"list"})).status,401);
 a=await login("first@example.invalid");
 assert.equal((await (await post("privacy",a,{operation:"list"})).json()).requests[0].id,id);
 const throttled=await Promise.all(Array.from({length:13},()=>post("privacy",a,{operation:"list"},"203.0.113.42")));
 assert.equal(throttled.filter(r=>r.status===429).length,1);assert.equal(throttled.find(r=>r.status===429).headers.get("retry-after"),"60");
 denied=ownerA;assert.equal((await post("privacy",a,make())).status,401);denied=null;
 console.log("PASS privacy workerd SQLite: three identities, IDOR/CSRF, mandatory MFA, immutable pending/cancel lifecycle, idempotency/replay, revocation and rate limits");
 await mf.dispose();mf=runtime(false);
 a=await login("first@example.invalid");
 assert.equal((await post("privacy",a,{operation:"list"})).status,404);
 const disabled=await mf.dispatchFetch(origin+"/account");assert.match(await disabled.text(),/data-privacy="false"/);
 await mf.dispose();mf=runtime();
 a=await login("first@example.invalid");
 const recovered=await (await post("privacy",a,{operation:"list"})).json();
 assert.equal(recovered.requests.length,1);assert.equal(recovered.requests[0].id,id);assert.equal(recovered.requests[0].status,"cancelled");
 console.log("PASS privacy persistent SQLite restart and flag rollback preserve request and audit without execution");

 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined});
 const ctx=await browser.newContext({viewport:{width:320,height:850},acceptDownloads:true});
 let dropPrivacyReply=false,privacyHold=null;
 await ctx.route("**/*",async route=>{
  const req=route.request(),url=new URL(req.url());
  if(url.origin==="https://challenges.cloudflare.com")return route.fulfill({contentType:"application/javascript",body:'window.turnstile={render:(_id,o)=>{window.fixtureCaptcha=o;queueMicrotask(()=>o.callback("synthetic-captcha"));return 1;},reset:()=>queueMicrotask(()=>window.fixtureCaptcha.callback("synthetic-captcha"))};'});
  if(url.origin!==origin)return route.abort();
  const headers=await req.allHeaders();headers["cf-connecting-ip"]="198.51.100.9";
  const response=await mf.dispatchFetch(req.url(),{method:req.method(),headers,body:req.postDataBuffer()??undefined});
  const operation=url.pathname==="/api/session/privacy"?JSON.parse(req.postData()||"{}").operation:null;
  if(dropPrivacyReply&&operation==="create"){dropPrivacyReply=false;assert.equal(response.status,200);return route.fulfill({status:503,json:{error:"unavailable"}});}
  if(privacyHold?.operation===operation){const hold=privacyHold;privacyHold=null;hold.entered();await hold.gate;}
  await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
 });
 const page=await ctx.newPage(),errors=[];page.on("pageerror",e=>errors.push(e.message));
 await page.addInitScript({path:require.resolve("axe-core/axe.min.js")});
 await page.goto(origin+"/account");await page.locator("#login").waitFor({state:"visible"});
 const signIn=async code=>{
  await page.locator('input[name="email"]').fill("first@example.invalid");await page.locator('input[name="password"]').fill("synthetic-password");
  if(code)await page.locator('input[name="mfaCode"]').fill(code);
  await page.locator("#submit:enabled").waitFor();await page.locator("#submit").click();
 };
 await signIn();await page.locator("#mfa-field").waitFor({state:"visible"});await signIn("123456");await page.locator("#signed").waitFor({state:"visible"});
 await page.locator("#personal-data summary").click();await page.locator("#privacy-list section").waitFor();
 for(const lang of ["tg","ru","en"]){
  await page.locator("#language").selectOption(lang);assert.equal(await page.locator("html").getAttribute("lang"),lang);
  assert.ok((await page.locator("#privacy-title").textContent()).length>5);
  for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:850});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"privacy layout "+lang+" "+width);}
  const violations=await page.evaluate(async()=>(await window.axe.run(document,{runOnly:{type:"tag",values:["wcag2a","wcag2aa","wcag21a","wcag21aa","wcag22aa"]}})).violations.map(item=>[item.id,item.nodes.map(node=>node.target)]));
  assert.deepEqual(violations,[]);
 }
 await page.locator("#privacy-kind").selectOption("erasure");
 assert.equal(await page.locator("#privacy-products").evaluate(fieldset=>fieldset.disabled),true);
 assert.equal(await page.locator("#privacy-products input").first().isDisabled(),true);
 assert.match(await page.locator("#privacy-confirm-hint").textContent(),/REQUEST ERASURE/);
 await page.locator("#privacy-kind").selectOption("export");
 await page.locator('#privacy-request input[name="confirmation"]').fill("REQUEST EXPORT");
 await page.locator('#privacy-request button[type="submit"]').focus();await page.keyboard.press("Enter");
 await page.waitForFunction(()=>document.getElementById("status").textContent.includes("Request recorded"));
 assert.equal(await page.locator("#privacy-list section").count(),2);
 const first=page.locator("#privacy-list section").first();
 const requestId=await first.locator("small").textContent();
 const [download]=await Promise.all([page.waitForEvent("download"),first.getByRole("button",{name:/Download request receipt/}).click()]);
 assert.equal(download.suggestedFilename(),"veyrost-privacy-"+requestId+".json");
 const exported=JSON.parse(await readFile(await download.path(),"utf8"));await download.delete();
 assert.equal(exported.subject,ownerA);assert.equal(exported.request.id,requestId);assert.equal(exported.scope,"request_metadata_only");
 assert.equal(exported.request.status,"pending_review");
 page.once("dialog",dialog=>dialog.accept());
 await first.getByRole("button",{name:/Cancel request/}).click();
 await page.waitForFunction(()=>document.getElementById("status").textContent.includes("Request cancelled"));
 assert.match(await first.textContent(),/Cancelled/);
 // A lost reply may be retried after another device cancelled the request.
 // The retry must neither reopen it nor say that it is still awaiting review.
 dropPrivacyReply=true;
 await page.locator("#privacy-kind").selectOption("erasure");
 await page.locator('#privacy-request input[name="confirmation"]').fill("REQUEST ERASURE");
 await page.locator('#privacy-request button[type="submit"]').click();
 await page.waitForFunction(()=>document.getElementById("status").textContent.includes("unavailable"));
 const waiting=(await (await post("privacy",a,{operation:"list"})).json()).requests.find(item=>item.kind==="erasure"&&item.status==="pending_review");
 assert.ok(waiting);
 assert.equal((await post("privacy",a,{operation:"cancel",id:waiting.id,revision:1,confirmation:"CANCEL REQUEST"})).status,200);
 await page.locator('#privacy-request button[type="submit"]').click();
 await page.waitForFunction(()=>document.getElementById("status").textContent.includes("Request cancelled"));
 assert.equal((await (await post("privacy",a,{operation:"list"})).json()).requests.length,3);
 assert.match(await page.locator("#privacy-list section").first().textContent(),/Cancelled/);

 // Deliver a real, already-authorized response after pagehide. Neither a
 // private list nor a receipt download may cross this browser lifetime.
 let lateDownloads=0;page.on("download",()=>{lateDownloads++;});
 const hold=operation=>{
  let enter,release;const ready=new Promise(resolve=>{enter=resolve;}),gate=new Promise(resolve=>{release=resolve;});
  privacyHold={operation,entered:enter,gate};return {ready,release};
 };
 const hiddenList=hold("list");
 await page.locator("#privacy-refresh").click();await hiddenList.ready;
 await page.evaluate(()=>window.dispatchEvent(new Event("pagehide")));
 const listResponse=page.waitForResponse(response=>new URL(response.url()).pathname==="/api/session/privacy");
 hiddenList.release();await listResponse;
 await page.waitForFunction(()=>document.getElementById("signed").getAttribute("aria-busy")==="false");
 assert.equal(await page.locator("#privacy-list").textContent(),"");assert.equal(lateDownloads,0);
 await page.evaluate(()=>window.dispatchEvent(new Event("pageshow")));
 await page.locator("#privacy-refresh").click();await page.locator("#privacy-list section").first().waitFor();
 const hiddenReceipt=hold("receipt");
 await page.locator("#privacy-list section").first().getByRole("button",{name:/Download request receipt/}).click();await hiddenReceipt.ready;
 await page.evaluate(()=>window.dispatchEvent(new Event("pagehide")));
 const receiptResponse=page.waitForResponse(response=>new URL(response.url()).pathname==="/api/session/privacy");
 hiddenReceipt.release();await receiptResponse;
 await page.waitForFunction(()=>document.getElementById("signed").getAttribute("aria-busy")==="false");
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 assert.equal(await page.locator("#privacy-list").textContent(),"");assert.equal(lateDownloads,0);
 await page.evaluate(()=>window.dispatchEvent(new Event("pageshow")));
 assert.equal(await page.locator("#privacy-list").textContent(),"");
 console.log("PASS privacy browser rejects late list/download after pagehide and preserves cancelled retry semantics");
 assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
 assert.equal(await page.evaluate(()=>document.cookie.includes("__Host-veyrost-account")),false);
 await page.locator("#logout").click();await page.locator("#login").waitFor({state:"visible"});
 assert.equal(await page.locator("#privacy-list").textContent(),"");
 assert.deepEqual(errors,[]);await ctx.close();
 console.log("PASS privacy browser: real Worker/SQLite submit, receipt download, cancellation, keyboard, TG/RU/EN, four viewport widths, axe and private session clearing");
}finally{await browser?.close();await mf.dispose();await rm(persist,{recursive:true,force:true});}
