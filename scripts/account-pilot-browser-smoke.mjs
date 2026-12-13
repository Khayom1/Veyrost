import {createRequire} from "node:module";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {chromium} from "playwright";
import worker from "../hosting/account-center-worker.mjs";
import {AccountPilotSession,SESSION_COOKIE} from "../hosting/account-server-session.mjs";

const origin="https://account.veyrost.com";
const authOrigin="https://abcdefghijklmnopqrst.supabase.co";
const factor="11111111-1111-1111-1111-111111111111",challenge="22222222-2222-2222-2222-222222222222";
const user={id:"fixture-user",email:"account@example.invalid",email_confirmed_at:"2026-12-12",factors:[{id:factor,status:"verified",factor_type:"totp"}]};
const assetMap={"/account.html":["hosting/account-center-pilot.html","text/html"],"/assets/account-pilot.mjs":["hosting/account-center-pilot.mjs","text/javascript"],"/assets/account-pilot.css":["hosting/account-center-pilot.css","text/css"],"/assets/veyrost-emblem.svg":["assets/veyrost-emblem.svg","image/svg+xml"],"/assets/veyrost-emblem.png":["assets/veyrost-emblem.png","image/png"]};
const objects=new Map();
const env={ACCOUNT_TEST_EMAIL_OPS:"true",ACCOUNT_TEST_BREACH_SCREEN:"true",ACCOUNT_TEST_TURNSTILE_SECRET:"synthetic-only",ACCOUNT_TEST_OAUTH:"true",ACCOUNT_TEST_MFA:"true",ACCOUNT_ISOLATED_TEST:"true",ACCOUNT_SERVER_PILOT:"true",ACCOUNT_TEST_AUTH_ORIGIN:authOrigin,ACCOUNT_TEST_PUBLISHABLE_KEY:"sb_publishable_fixture",ACCOUNT_TEST_TURNSTILE_SITE_KEY:"fixture_sitekey",ACCOUNT_SESSIONS:{idFromName:n=>n,get:n=>{if(!objects.has(n)){const values=new Map();const storage={get:async k=>values.get(k),put:async(k,v)=>values.set(k,v),setAlarm:async()=>{},deleteAll:async()=>values.clear(),transaction:async fn=>fn(storage)};objects.set(n,new AccountPilotSession({storage},env));}return {fetch:(url,init)=>objects.get(n).fetch(new Request(url,init))};}},ASSETS:{fetch:async r=>{const asset=assetMap[new URL(r.url).pathname];return asset?new Response(await readFile(new URL("../"+asset[0],import.meta.url)),{headers:{"Content-Type":asset[1]}}):new Response(null,{status:404});}}};
const token="fixture."+Buffer.from(JSON.stringify({aal:"aal2",sub:user.id,exp:Math.floor(Date.now()/1000)+3600})).toString("base64url")+".fixture";
const originalFetch=globalThis.fetch;
let challenges=0,verifications=0,revocations=0,otherRevocations=0,rotations=0,renewalFixture=false,rejectIdentity=false;
globalThis.fetch=async(url,init)=>{
 const u=new URL(url);assert.equal(u.origin,authOrigin,"never call real Auth");
 if(u.pathname==="/auth/v1/token"&&u.searchParams.get("grant_type")==="refresh_token"){assert.equal(renewalFixture,true);rotations++;return Response.json({access_token:token,refresh_token:"fixture-rotated-session",expires_in:3600});}
 if(u.pathname==="/auth/v1/token"){const input=JSON.parse(init.body);assert.equal(input.gotrue_meta_security.captcha_token,"mock-test-captcha");return Response.json({access_token:"first-factor-fixture",expires_in:3600});}
 if(u.pathname==="/auth/v1/user")return rejectIdentity?Response.json({},{status:401}):Response.json(user);
 if(u.pathname==="/auth/v1/factors/"+factor+"/challenge"){challenges++;return Response.json({id:challenge});}
 if(u.pathname==="/auth/v1/factors/"+factor+"/verify"){verifications++;const input=JSON.parse(init.body);assert.equal(input.challenge_id,challenge);return input.code==="123456"?Response.json({access_token:token,expires_in:renewalFixture?30:3600,...(renewalFixture?{refresh_token:"fixture-initial-session"}:{})}):Response.json({},{status:422});}
 if(u.pathname==="/auth/v1/logout"){if(u.searchParams.get("scope")==="others")otherRevocations++;else revocations++;return new Response(null,{status:204});}
 throw Error("Unexpected Auth request: "+u.pathname);
};
let browser;
try{
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined});
 const ctx=await browser.newContext({viewport:{width:360,height:800}});
 // All traffic is intercepted. Neither the public domain nor a real Auth provider is contacted.
 let deviceGate=null,logoutCount=0,failLogout=false;
 await ctx.route("**/*",async route=>{
  const req=route.request(),url=new URL(req.url());
  if(url.origin==="https://challenges.cloudflare.com")return route.fulfill({contentType:"application/javascript",body:'window.turnstile={render:(_id,o)=>{window.__fixtureCaptcha=o;queueMicrotask(()=>o.callback("mock-test-captcha"));return 1;},reset:()=>queueMicrotask(()=>window.__fixtureCaptcha.callback("mock-test-captcha"))};'});
  if(url.origin!==origin)return route.abort();
  if(url.pathname==="/api/session/devices"&&deviceGate)await deviceGate;
  if(url.pathname==="/api/session/logout"){
   logoutCount++;
   if(failLogout)return route.fulfill({status:503,json:{error:"unavailable"}});
  }
  const headers=await req.allHeaders();headers["cf-connecting-ip"]="192.0.2.7";
  const body=req.postDataBuffer();
  const response=await worker.fetch(new Request(req.url(),{method:req.method(),headers,body:body??undefined}),env);
  return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
 });
 const page=await ctx.newPage();const errors=[];page.on("pageerror",e=>errors.push(e.message));
 const axe=createRequire(import.meta.url).resolve("axe-core/axe.min.js");
 await page.addInitScript({path:axe});
 const audit=async()=>{
  const violations=await page.evaluate(async()=> (await window.axe.run(document,{runOnly:{type:"tag",values:["wcag2a","wcag2aa","wcag21a","wcag21aa","wcag22aa"]}})).violations.map(v=>[v.id,v.nodes.map(n=>n.target)]));
  assert.deepEqual(violations,[]);
 };
 await page.goto(origin+"/account");
 await page.locator("#login").waitFor({state:"visible"});
 assert.equal(await page.locator("#providers button").count(),2);
 assert.ok(await page.locator("#providers").isVisible());
 for(const lang of ["tg","ru","en"]){
  await page.locator("#language").selectOption(lang);
  await page.setViewportSize({width:320,height:850});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await audit();
 }
 await page.locator('[data-mode="signup"]').focus();
 await page.keyboard.press("Enter");
 assert.ok(await page.locator('input[name="email"]').evaluate(e=>e===document.activeElement));
 await audit();
 await page.locator('[data-mode="recover"]').click();
 await audit();
 await page.locator('[data-mode="login"]').click();
 if(process.env.ACCOUNT_SCREENSHOT)await page.screenshot({path:process.env.ACCOUNT_SCREENSHOT,fullPage:true});
 const signIn=async code=>{
  await page.locator('input[name="email"]').fill(user.email);
  await page.locator('input[name="password"]').fill("test-fixture-password");
  if(code!==undefined)await page.locator('input[name="mfaCode"]').fill(code);
  await page.locator("#submit:enabled").waitFor();await page.locator("#submit").click();
 };
 await signIn();
 await page.locator("#mfa-field").waitFor({state:"visible"});
 assert.equal((await ctx.cookies()).some(x=>x.name===SESSION_COOKIE),false);
 assert.equal(challenges,0);
 await signIn("000000");
 await page.waitForFunction(()=>document.getElementById("status").textContent.includes("not accepted"));
 assert.equal((await ctx.cookies()).some(x=>x.name===SESSION_COOKIE),false);
 await signIn("123456");
 await page.locator("#signed").waitFor({state:"visible"});
 const cookie=(await ctx.cookies()).find(x=>x.name===SESSION_COOKIE);
 assert.ok(cookie?.secure&&cookie.httpOnly&&cookie.sameSite==="Lax");assert.equal(cookie.domain,"account.veyrost.com");
 assert.equal(await page.evaluate(()=>document.cookie.includes("__Host-veyrost-account")),false);
 assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
 await page.reload();await page.locator("#signed").waitFor({state:"visible"});
 assert.equal(await page.locator("#identity").textContent(),user.email);
 for(const width of [320,360,390,768,1440]){await page.setViewportSize({width,height:850});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"no horizontal overflow at "+width);}
 await page.locator("#language").selectOption("tg");assert.equal(await page.locator("html").getAttribute("lang"),"tg");
 await page.locator("#profile summary").click();
 await page.locator('input[name="fullName"]:enabled').waitFor();
 await audit();
 await page.locator("#profile summary").click();
 await page.locator("#personal-data summary").click();
 assert.equal(await page.locator("#personal-data a").getAttribute("href"),"https://veyrost.com/contact");
 assert.equal(await page.locator("#download-profile").textContent(),"Боргирии профил");
 await audit();
 const [download]=await Promise.all([page.waitForEvent("download"),page.locator("#download-profile").click()]);
 assert.equal(download.suggestedFilename(),"veyrost-profile.json");
 assert.deepEqual(JSON.parse(await readFile(await download.path(),"utf8")),{id:user.id,email:user.email,name:""});
 await download.delete();
 await page.locator("#personal-data summary").click();
 console.log("PASS scoped private profile download and support route");
 await page.setViewportSize({width:1440,height:1200});
 const signOutPosition=()=>page.locator("#logout").evaluate(el=>el.getBoundingClientRect().top+scrollY);
 const beforeDevices=await signOutPosition();
 await page.locator("#devices").click();
 await page.locator("#list").getByText("TOTP",{exact:false}).waitFor();
 assert.match(await page.locator("#list").textContent(),/✓/);
 assert.equal(await signOutPosition(),beforeDevices,"device results must not move the sign-out target");
 await page.setViewportSize({width:1440,height:850});
 await audit();
 console.log("PASS keyboard and axe checks for sign-in, signup, recovery, profile and security");
 assert.equal(await page.locator("#providers").isVisible(),false);
 await page.locator("#other-sessions").click();
 await page.locator("#other-confirmation").waitFor({state:"visible"});
 await page.locator("#cancel-other").click();
 assert.equal(otherRevocations,0);
 await page.locator("#other-sessions").click();
 await page.locator("#confirm-other").click();
 await page.locator("#other-confirmation").waitFor({state:"hidden"});
 assert.equal(otherRevocations,1);
 assert.equal(await page.locator("#signed").isVisible(),true);
 // A blocked device request must not swallow the next sign-out click.
 failLogout=true;
 await page.locator("#logout").click();
 await page.locator("#logout:enabled").waitFor();
 assert.equal(await page.locator("#signed").isVisible(),true);
 assert.ok(await page.locator("#status").textContent());
 failLogout=false;
 let release;
 deviceGate=new Promise(resolve=>{release=resolve;});
 const inflight=page.waitForRequest(r=>new URL(r.url()).pathname==="/api/session/devices");
 await page.locator("#devices").click();
 await inflight;
 try{
  await page.locator("#logout").click();
  assert.equal(await page.locator("#logout").isDisabled(),true);
  assert.equal(logoutCount,1);
 }finally{release();deviceGate=null;}
 await page.locator("#login").waitFor({state:"visible",timeout:6000});
 assert.equal(logoutCount,2);
 console.log("PASS logout retry and single queued sign-out while devices are loading");
 assert.equal((await ctx.cookies()).some(x=>x.name===SESSION_COOKIE),false);
 assert.equal(await page.locator("#list").textContent(),"");
 assert.equal(challenges,2);assert.equal(verifications,2);assert.equal(revocations,3);
 // A short lifetime exercises browser-driven renewal without waiting ten minutes.
 env.ACCOUNT_TEST_REFRESH="true";renewalFixture=true;
 await page.locator("#language").selectOption("en");
 await signIn();
 await page.locator("#mfa-field").waitFor({state:"visible"});
 const renewed=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/session/refresh"&&r.status()===200);
 await signIn("123456");await page.locator("#signed").waitFor({state:"visible"});
 const refreshed=await renewed;
 const result=await refreshed.json();
 assert.equal(result.authenticated,true);assert.equal(result.refreshable,true);
 assert.ok(result.expiresIn>=590&&result.expiresIn<=600);
 assert.equal(rotations,1);
 assert.doesNotMatch(JSON.stringify(result),/fixture-initial-session|fixture-rotated-session/);
 assert.equal(await page.locator("#expires").textContent(),"This isolated session may renew while this page is visible, for at most eight hours.");
 assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
 rejectIdentity=true;
 await page.reload();await page.locator("#login").waitFor({state:"visible"});
 assert.equal(await page.locator("#identity").textContent(),"");
 assert.equal((await ctx.cookies()).some(x=>x.name===SESSION_COOKIE),false);
 console.log("PASS isolated browser session renewal, bounded expiry text, token privacy and identity rejection (synthetic)");
 // A failing session check must not expose the account UI or its provider actions.
 await page.route(origin+"/api/session",route=>route.fulfill({status:503,contentType:"application/json",body:JSON.stringify({error:"unavailable"})}));
 await page.reload();await page.locator("#retry").waitFor({state:"visible"});
 for(const id of ["signed","login","providers","step","email-actions","consent","other-confirmation"]){
  assert.equal(await page.locator("#"+id).isVisible(),false,"session check failure hides "+id);
 }
 assert.equal(await page.locator("#identity").textContent(),"");
 assert.equal(await page.locator("#list").textContent(),"");
 assert.equal(await page.locator("#secret").textContent(),"");
 await page.unroute(origin+"/api/session");
 await page.locator("#retry").click();await page.locator("#login").waitFor({state:"visible"});
 assert.equal(await page.locator("#providers").isVisible(),true);
 console.log("PASS isolated browser session-check failure closes account actions and retry restores sign-in (synthetic)");
 assert.deepEqual(errors,[]);await ctx.close();
 console.log("PASS isolated account browser: required MFA, invalid code rejection, aal2 session, secure cookie, reload, localization, mobile layout and logout (all synthetic)");
}finally{globalThis.fetch=originalFetch;await browser?.close();}
