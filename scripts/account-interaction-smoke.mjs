import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {get} from "node:http";
import {setTimeout as delay} from "node:timers/promises";
import {chromium} from "playwright";
import {documentPolicy} from "../hosting/portal-security.mjs";
const base="http://127.0.0.1:4181";
const server=spawn("python3",["-m","http.server","4181","--bind","127.0.0.1"],{stdio:"ignore"});
let browser;
try{
 for(let i=0;i<60;i++){try{if(await new Promise((resolve,reject)=>{const req=get(base+"/account.html",res=>{res.resume();res.on("end",()=>resolve(res.statusCode===200));res.on("error",reject);});req.on("error",reject);req.setTimeout(3000,()=>req.destroy(Error("readiness timeout")));}))break;}catch{}if(i===59)throw Error("server unavailable");await delay(250);}
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined});
 const context=await browser.newContext({viewport:{width:360,height:800}});
 await context.route("**/account.html",async route=>{const response=await route.fetch();const body=await response.text();await route.fulfill({response,body,headers:{...response.headers(),"content-security-policy":await documentPolicy(body)}});});
 // Simulate the browser losing its external auth SDK, without any production credential or account operation.
 await context.route("**/assets/veyrost-auth-client.mjs",route=>route.abort());
 const page=await context.newPage();await page.goto(base+"/account.html");
 await page.locator("#tab-register").click();
 await page.locator("#name-wrap").waitFor({state:"visible"});
 assert.equal(await page.locator("#tab-register").getAttribute("aria-pressed"),"true");
 await page.locator("#password-toggle").click();
 assert.equal(await page.locator("#password").getAttribute("type"),"text");
 await page.locator("#auth-retry").waitFor({state:"visible"});
 assert.equal(await page.locator("#auth-submit").isDisabled(),true);
 await page.locator("#tab-login").click();
 assert.equal(await page.locator("#name-wrap").isHidden(),true);
 await page.evaluate(()=>{const script=document.createElement("script");script.textContent="window.__unauthorizedFixture = true";document.head.append(script);});
 assert.equal(await page.evaluate(()=>window.__unauthorizedFixture),undefined);
 console.log("PASS CSP rejects an unauthorized inline script; trusted account bootstrap remains functional");
 await context.close();
 // Mock ONLY the external client and CAPTCHA; test actual account form handlers without sending email.
 const good=await browser.newContext({viewport:{width:390,height:844}});
 await good.route("**/account.html",async route=>{const response=await route.fetch();const body=await response.text();await route.fulfill({response,body,headers:{...response.headers(),"content-security-policy":await documentPolicy(body)}});});
 await good.route("**/assets/veyrost-auth-client.mjs",route=>route.fulfill({contentType:"application/javascript",body:`export const SUPABASE_URL="https://ausqyjwouxfkbnzbyogf.supabase.co";export const SUPABASE_PUBLISHABLE_KEY="mock";const user={id:"synthetic-owner",email:"test@example.invalid",email_confirmed_at:"2026-12-06"};export const supabase={auth:{getUser:async()=>({data:{user}}),mfa:{getAuthenticatorAssuranceLevel:async()=>({data:{currentLevel:"aal1",nextLevel:"aal1"}})},verifyOtp:async(input)=>{window.__verification=input;return {data:{session:{user},user}}},resetPasswordForEmail:async(email,options)=>{window.__recovery={email,options};return {}},getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>({}),signUp:async(input)=>{window.__signup=input;return {data:{session:null},error:null}}}};`}));
 await good.route("https://ausqyjwouxfkbnzbyogf.supabase.co/auth/v1/settings",route=>route.fulfill({contentType:"application/json",headers:{"access-control-allow-origin":"*","access-control-allow-headers":"apikey"},body:'{"external":{"google":false}}'}));
 await good.route("https://challenges.cloudflare.com/turnstile/**",route=>route.fulfill({contentType:"application/javascript",body:'window.turnstile={render:(_id,options)=>{options.callback("mock-test-token");return 1},reset:()=>{}};'}));
 const p=await good.newPage();await p.goto(base+"/account.html");
 await p.locator("#tab-register").click();await p.locator("#full-name").fill("Test User");await p.locator("#email").fill("test@example.invalid");await p.locator("#password").fill("test-password-2026");
 await p.locator("#auth-submit:enabled").waitFor();await p.waitForFunction(()=>!!window.turnstile);
 await p.locator("#auth-submit").click();
 await p.waitForFunction(()=>!!window.__signup);
 const submitted=await p.evaluate(()=>({email:window.__signup.email,token:window.__signup.options.captchaToken,name:window.__signup.options.data.full_name}));
 assert.deepEqual(submitted,{email:"test@example.invalid",token:"mock-test-token",name:"Test User"});
 await p.locator("#resend").waitFor({state:"visible"});
 assert.equal(await p.locator("#google-signin").isHidden(),true);
 assert.equal(await p.locator("#github-signin").isHidden(),true);
 await p.locator("#email-code-form").waitFor({state:"visible"});
 assert.equal(await p.locator("#email-code-address").inputValue(),"test@example.invalid");
 await p.locator("#email-code-value").fill("01234567");
 await p.locator("#email-code-submit").click();
 await p.waitForURL(base+"/index.html");
 const recovery=await good.newPage();await recovery.goto(base+"/account.html");
 await recovery.locator("#email").fill("test@example.invalid");
 await recovery.locator("#forgot-password:enabled").waitFor();
 await recovery.waitForFunction(()=>!!window.turnstile);
 await recovery.locator("#forgot-password").click();
 await recovery.locator("#email-code-form").waitFor({state:"visible"});
 assert.equal(await recovery.locator("#email-code-purpose").inputValue(),"recovery");
 await recovery.locator("#email-code-value").fill("01234567");
 await recovery.locator("#email-code-submit").click();
 await recovery.locator("#reset-form").waitFor({state:"visible"});
 assert.deepEqual(await recovery.evaluate(()=>window.__verification),{email:"test@example.invalid",token:"01234567",type:"recovery"});
 assert.equal(await recovery.locator("#email-code-value").inputValue(),"");
 assert.equal(new URL(recovery.url()).search,"");
 const signed=await browser.newContext({viewport:{width:360,height:800}});
 await signed.route("**/account.html",async route=>{const response=await route.fetch();const body=await response.text();await route.fulfill({response,body,headers:{...response.headers(),"content-security-policy":await documentPolicy(body)}});});
 await signed.route("**/assets/veyrost-auth-client.mjs",route=>route.fulfill({contentType:"application/javascript",body:'export const SUPABASE_URL="https://ausqyjwouxfkbnzbyogf.supabase.co";export const SUPABASE_PUBLISHABLE_KEY="mock";const user={id:"synthetic-owner",email:"long-account-address@example.invalid",email_confirmed_at:"2026-12-06",user_metadata:{full_name:"Test User"}};export const supabase={rpc:async name=>({data:{balance:130,monthly:100,bonus:30,next_refill:"2027-01-01",profile_reward:true,completed_reward:false,history:[{type:"welcome",monthly_delta:100,bonus_delta:20,date:"2026-12-06"}]}}),auth:{getSession:async()=>({data:{session:{user}}}),getUser:async()=>({data:{user}}),mfa:{getAuthenticatorAssuranceLevel:async()=>({data:{currentLevel:"aal1",nextLevel:"aal1"}})},onAuthStateChange:()=>({}),updateUser:async input=>{window.__profile=input;return {data:{user}}},signOut:async input=>{window.__signout=input;if(window.__failSignout)return {error:{message:"Failed to fetch"}};if(window.__throwSignout)throw Error("offline");return {}}}};'}));
 await signed.route("https://ausqyjwouxfkbnzbyogf.supabase.co/auth/v1/settings",route=>route.fulfill({contentType:"application/json",headers:{"access-control-allow-origin":"*","access-control-allow-headers":"apikey"},body:'{"external":{"google":false}}'}));
 await signed.route("https://challenges.cloudflare.com/turnstile/**",route=>route.abort());
 const dash=await signed.newPage();await dash.goto(base+"/account.html");await dash.locator("#account-ready").waitFor({state:"visible"});await dash.waitForFunction(()=>document.getElementById("vrc-balance").textContent==="130 VRC");assert.equal(await dash.locator("#vrc-wallet").isVisible(),true);await dash.locator("#vrc-tasks-label").click();assert.match(await dash.locator("#vrc-tasks").textContent(),/20 VRC/);
 for(const width of [320,360,390,768,1440]){
  await dash.setViewportSize({width,height:850});
  assert(await dash.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"no horizontal overflow at "+width);
  for(const id of ["enroll-mfa","revoke-sessions","export-account","signout"]){const b=await dash.locator("#"+id).boundingBox();assert(b&&b.height>=44&&b.x>=0&&b.x+b.width<=width+1,id);}
 }
 await dash.setViewportSize({width:390,height:844});
 await dash.locator("#language-menu-toggle").click();await dash.locator('[data-lang="ru"]').click();assert.equal(await dash.locator("#profile-heading span").textContent(),"Профиль");
 await dash.locator("#profile-name").fill("Updated Test User");await dash.locator("#profile-form button").click();await dash.waitForFunction(()=>window.__profile?.data?.full_name==="Updated Test User");
 await dash.locator("#revoke-sessions").click();await dash.waitForFunction(()=>window.__signout?.scope==="others");
 await dash.evaluate(()=>{window.__failSignout=true;});await dash.locator("#signout").click();await dash.locator("#account-status").waitFor({state:"visible"});assert.match(await dash.locator("#account-status").textContent(),/подключ/i);assert.equal(await dash.locator("#account-ready").isVisible(),true);
 await dash.evaluate(()=>{window.__failSignout=false;window.__throwSignout=true;});await dash.locator("#signout").click();await dash.locator("#signout:enabled").waitFor();assert.equal(await dash.locator("#account-ready").isVisible(),true);
 await dash.evaluate(()=>{window.__throwSignout=false;});await dash.locator("#signout").click();await dash.locator("#auth-panel").waitFor({state:"visible"});assert.equal(await dash.evaluate(()=>window.__signout.scope),"local");
 assert.equal(await dash.locator("#profile-name").inputValue(),"");assert.equal(await dash.locator("#account-email").textContent(),"—");assert.equal(await dash.locator("#vrc-wallet").isHidden(),true);assert.equal(await dash.locator("#vrc-balance").textContent(),"—");assert.equal(await dash.locator("#account-status").textContent(),"");assert.equal(await dash.locator("#security-panel").isHidden(),true);
 console.log("PASS logout failure feedback, retry and private view cleanup (mock)");
 await signed.close();
 console.log("PASS signed-in dashboard layout, language, profile and session actions (mock)");

 // Test actual provider controls with mocked discovery and OAuth, never a real provider account.
 const oauth=await browser.newContext({viewport:{width:390,height:844}});
 await oauth.route("**/account.html",async route=>{const response=await route.fetch();const body=await response.text();await route.fulfill({response,body,headers:{...response.headers(),"content-security-policy":await documentPolicy(body)}});});
 await oauth.route("**/assets/veyrost-auth-client.mjs",route=>route.fulfill({contentType:"application/javascript",body:'export const SUPABASE_URL="https://ausqyjwouxfkbnzbyogf.supabase.co";export const SUPABASE_PUBLISHABLE_KEY="mock";export const supabase={auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>({}),signInWithOAuth:async input=>{window.__oauth=input;return {error:{code:"access_denied"}}}}};'}));
 let enabled=true;
 await oauth.route("https://ausqyjwouxfkbnzbyogf.supabase.co/auth/v1/settings",route=>route.fulfill({contentType:"application/json",headers:{"access-control-allow-origin":"*","access-control-allow-headers":"apikey"},body:JSON.stringify({external:{google:false,github:enabled}})}));
 await oauth.route("https://challenges.cloudflare.com/turnstile/**",route=>route.abort());
 const op=await oauth.newPage();await op.goto(base+"/account.html");
 await op.locator("#github-signin:enabled").waitFor({state:"visible"});
 assert.equal(await op.locator("#google-signin").isHidden(),true);
 await op.locator("#github-signin").click();
 await op.waitForFunction(()=>!!window.__oauth);
 assert.deepEqual(await op.evaluate(()=>window.__oauth),{provider:"github",options:{redirectTo:base+"/account.html",scopes:"user:email"}});
 await op.locator("#github-signin:enabled").waitFor({state:"visible"});
 await op.evaluate(()=>{delete window.__oauth;});
 enabled=false;
 await op.locator("#github-signin").click();
 await op.locator("#github-signin").waitFor({state:"hidden"});
 await op.waitForFunction(()=>!document.getElementById("auth-message").hidden);
 assert.equal(await op.evaluate(()=>window.__oauth),undefined);
 await oauth.close();
 console.log("PASS GitHub provider discovery, minimal scope, cancellation recovery and disabled-provider recheck (mock)");

 await good.close();
 console.log("PASS account tabs, password visibility, SDK failure recovery and mocked signup + recovery codes");
}finally{await browser?.close();server.kill("SIGTERM");}
