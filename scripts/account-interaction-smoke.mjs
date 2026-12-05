import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {setTimeout as delay} from "node:timers/promises";
import {chromium} from "playwright";
const base="http://127.0.0.1:4181";
const server=spawn("python3",["-m","http.server","4181","--bind","127.0.0.1"],{stdio:"ignore"});
let browser;
try{
 for(let i=0;i<60;i++){try{if((await fetch(base+"/account.html")).ok)break;}catch{}if(i===59)throw Error("server unavailable");await delay(250);}
 browser=await chromium.launch({headless:true});
 const context=await browser.newContext({viewport:{width:360,height:800}});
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
 await context.close();
 // Mock ONLY the external client and CAPTCHA; test actual account form handlers without sending email.
 const good=await browser.newContext({viewport:{width:390,height:844}});
 await good.route("**/assets/veyrost-auth-client.mjs",route=>route.fulfill({contentType:"application/javascript",body:`export const SUPABASE_URL="https://test.invalid";export const SUPABASE_PUBLISHABLE_KEY="mock";export const supabase={auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>({}),signUp:async(input)=>{window.__signup=input;return {data:{session:null},error:null}}}};`}));
 await good.route("https://test.invalid/auth/v1/settings",route=>route.fulfill({contentType:"application/json",headers:{"access-control-allow-origin":"*","access-control-allow-headers":"apikey"},body:'{"external":{"google":false}}'}));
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
 await good.close();
 console.log("PASS account tabs, password visibility, SDK failure recovery and mocked signup submission");
}finally{await browser?.close();server.kill("SIGTERM");}
