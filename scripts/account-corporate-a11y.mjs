// Local portal Worker with static assets and no live network or customer traffic.
import {chromium} from "playwright";
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {readFile} from "node:fs/promises";
import worker from "../hosting/portal-worker.mjs";

const origin="https://veyrost.com";
const types={css:"text/css",js:"text/javascript",mjs:"text/javascript",html:"text/html",svg:"image/svg+xml",png:"image/png",webp:"image/webp",woff2:"font/woff2",json:"application/json"};
const env={ASSETS:{async fetch(request){
 const path=new URL(request.url).pathname;
 try{return new Response(await readFile("."+path),{headers:{"content-type":types[path.split(".").pop()]||"application/octet-stream"}});}
 catch{return new Response(null,{status:404});}
}}};
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true});
try{
 const ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:"reduce",serviceWorkers:"block"});
 await ctx.route("**/*",async route=>{
  const req=route.request();
  if(new URL(req.url()).origin!==origin||req.method()!=="GET")return route.abort();
  const response=await worker.fetch(new Request(req.url()),env);
  return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
 });
 for(const path of ["/","/company","/products","/projects","/help","/account","/privacy","/terms","/contact","/missing-fixture"]){
  const page=await ctx.newPage();
  await page.addInitScript({path:createRequire(import.meta.url).resolve("axe-core/axe.min.js")});
  const res=await page.goto(origin+path,{waitUntil:"load",timeout:30000});
  assert.equal(res.status(),path==="/missing-fixture"?404:200);
  assert.equal(res.headers()["x-content-type-options"],"nosniff");
  assert.ok(res.headers()["strict-transport-security"]);
  const report=await page.evaluate(async()=>{
   await document.fonts.ready;
   const runOnly={type:"tag",values:["wcag2a","wcag2aa","wcag21a","wcag21aa","wcag22aa"]};
   const {violations}=await window.axe.run(document,{runOnly});
   return {width:document.documentElement.scrollWidth,issues:violations.map(v=>[v.id,v.nodes.map(n=>n.target)])};
  });
  assert.ok(report.width<=391,path);
  assert.deepEqual(report.issues,[],path+" accessibility check");
  console.log("PASS",path,res.status(),"mobile layout, security headers and automated accessibility");
  await page.close();
 }
}finally{await browser.close();}
