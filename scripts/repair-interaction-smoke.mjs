import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {setTimeout as delay} from "node:timers/promises";
import {chromium} from "playwright";
const base="http://127.0.0.1:4182";
const server=spawn("python3",["-m","http.server","4182","--bind","127.0.0.1"],{stdio:"ignore"});
const mock=`const user={id:"00000000-0000-4000-8000-000000000001",email:"repair@example.invalid",email_confirmed_at:"2026-12-05T00:00:00Z"};export const supabase={auth:{getUser:async()=>({data:{user},error:null}),getSession:async()=>({data:{session:{user}},error:null}),mfa:{getAuthenticatorAssuranceLevel:async()=>({data:{currentLevel:"aal1",nextLevel:"aal1"},error:null})},onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})}};`;
let browser;
async function run(width,reduced,method){
 const context=await browser.newContext({viewport:{width,height:844},reducedMotion:reduced?"reduce":"no-preference"});
 try{
  await context.route("**/assets/veyrost-auth-client.mjs",r=>r.fulfill({contentType:"application/javascript",body:mock}));
  const page=await context.newPage();
  await page.goto(base+"/index.html",{waitUntil:"domcontentloaded"});
  await page.waitForFunction(()=>!document.documentElement.classList.contains("veyrost-auth-pending")&&!!document.getElementById("menu-repair-notice"));
  const menu=page.locator("#menu-toggle");
  await page.locator("#layout-toggle").click();
  await menu.click();
  const rect=await menu.boundingBox();assert.ok(rect);
  await page.mouse.move(rect.x+rect.width/2,rect.y+rect.height/2);
  await page.mouse.down();await page.mouse.move(rect.x+rect.width/2+100,rect.y+rect.height/2+100,{steps:8});await page.mouse.up();
  await page.locator("#menu-repair-notice").waitFor({state:"visible"});
  assert.equal(await menu.getAttribute("data-detached"),"true");
  await page.locator(".menu-repair-button").click();
  if(!reduced){
    const console=page.locator(".vr-repair-console");
    await console.waitFor({state:"visible"});
    if(method==="skip")await console.locator(".vr-repair-skip").click();
    if(method==="resize")await page.setViewportSize({width:width+40,height:844});
    if(method==="full"){
      await page.waitForFunction(()=>document.querySelectorAll(".vr-repair-wire-grid .is-connected").length===7,null,{timeout:20000});
    }
    await console.waitFor({state:"detached",timeout:25000});
  }
  await page.waitForFunction(()=>document.getElementById("menu-toggle")?.dataset.detached==="false"&&!document.documentElement.classList.contains("veyrost-layout-editing"));
  assert.equal(await page.locator(".veyrost-repair-layer").count(),0);
  assert.equal(await menu.getAttribute("aria-disabled"),"false");
  await menu.click();
  assert.equal(await menu.getAttribute("aria-expanded"),"true");
  assert.equal(await page.locator("#mobile-nav").getAttribute("aria-hidden"),"false");
  await page.keyboard.press("Escape");
  assert.equal(await menu.getAttribute("aria-expanded"),"false");
  console.log("PASS repair recovery",width,reduced,method);
 }finally{await context.close();}
}
try{
 for(let i=0;i<60;i++){try{if((await fetch(base+"/index.html")).ok)break;}catch{}if(i===59)throw Error("server unavailable");await delay(250);}
 browser=await chromium.launch({headless:true});
 await run(390,false,"full");
 await run(1280,false,"skip");
 await run(360,false,"resize");
 await run(390,true,"instant");
}finally{await browser?.close();server.kill("SIGTERM");}
