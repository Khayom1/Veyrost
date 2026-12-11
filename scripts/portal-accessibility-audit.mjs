import assert from "node:assert/strict";
import { once } from "node:events";
import { readFile, realpath } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, resolve } from "node:path";
import { chromium } from "playwright";
import axe from "axe-core";
import worker from "../hosting/portal-worker.mjs";
import { storagePaths } from "../hosting/portal-routes.mjs";
import { summarizeLabSample, summarizeSearchFrameSamples } from "./portal-lab-metrics.mjs";
import { auditLabResourceBudget, RESOURCE_BUDGET } from "./portal-resource-budget.mjs";

const root=await realpath(process.argv[2]);
const strict=process.argv.includes("--strict");
const sitemap=await readFile(resolve(root,"sitemap.xml"),"utf8");
const urls=[...new Set([...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(m=>m[1]))];
const paths=urls.map(value=>{
 const url=new URL(value);
 assert.equal(url.origin,"https://veyrost.com");
 assert.equal(url.search,"");assert.equal(url.hash,"");
 assert.ok(storagePaths.has(url.pathname),"Unknown public route: "+url.pathname);
 assert.doesNotMatch(url.pathname,/^\/(account|orders|dashboard|moderator)(?:\/|$)/);
 return url.pathname;
});
assert.ok(paths.length>=40&&paths.length<=100,"Unexpected sitemap scope");
const types={".html":"text/html; charset=utf-8",".css":"text/css",".js":"application/javascript",".mjs":"application/javascript",".svg":"image/svg+xml",".png":"image/png",".jpg":"image/jpeg",".webp":"image/webp",".woff2":"font/woff2",".xml":"application/xml",".txt":"text/plain"};
const env={ASSETS:{async fetch(request){
 const file=resolve(root,"."+new URL(request.url).pathname);
 assert.ok(file.startsWith(root+"/"));
 try{return new Response(await readFile(file),{headers:{"content-type":types[extname(file)]??"application/octet-stream"}});}
 catch(error){if(error.code!=="ENOENT")throw error;return new Response(null,{status:404});}
}}};
const server=createServer(async(req,res)=>{
 try{
  const result=await worker.fetch(new Request("http://"+req.headers.host+req.url,{method:req.method}),env);
  res.writeHead(result.status,Object.fromEntries(result.headers));res.end(Buffer.from(await result.arrayBuffer()));
 }catch{res.writeHead(500);res.end("Fixture error");}
});
server.listen(0,"127.0.0.1");await once(server,"listening");
const origin="http://127.0.0.1:"+server.address().port;
let browser;const findings=[],lab=[],searchFrames=[];let scans=0,manual=0;
const tags=["wcag2a","wcag2aa","wcag21a","wcag21aa","wcag22a","wcag22aa"];
async function inspect(page,path,width,state){
 // Playwright evaluates the pinned local audit library; the deployed artifact is not modified.
 await page.evaluate(axe.source);
 const report=await page.evaluate(async tags=>{
  if(!window.axe)throw Error("axe unavailable");
  const result=await window.axe.run(document,{runOnly:{type:"tag",values:tags},resultTypes:["violations","incomplete"]});
  return {violations:result.violations.map(v=>({id:v.id,impact:v.impact,nodes:v.nodes.map(n=>n.target)})),incomplete:result.incomplete.map(v=>({id:v.id,nodes:v.nodes.length}))};
 },tags);
 scans++;manual+=report.incomplete.reduce((n,r)=>n+r.nodes,0);
 for(const item of report.violations)findings.push({path,width,state,...item});
 console.log("A11Y_SCAN",JSON.stringify({path,width,state,violations:report.violations.length,incomplete:report.incomplete.length}));
}
try{
 browser=await chromium.launch({headless:true,executablePath:process.env.VEYROST_CHROMIUM||undefined});
 for(const width of [320,1280]){
  const context=await browser.newContext({viewport:{width,height:900},reducedMotion:"reduce",serviceWorkers:"block"});
  await context.route("**/*",route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  await context.addInitScript(()=>{
   const p=location.pathname;
   const lang=/-ru(?:$|\/)/.test(p)?"ru":/-tg(?:$|\/)/.test(p)?"tj":"en";
   try{localStorage.setItem("veyrost-language",lang);localStorage.setItem("veyrost-platform:theme","dark")}catch{}
   const sample={supported:PerformanceObserver.supportedEntryTypes??[],lcp:null,shifts:[],longTaskCount:0};
   Object.defineProperty(window,"__portalLab",{value:sample});
   for(const type of ["largest-contentful-paint","layout-shift","longtask"]){
    if(!sample.supported.includes(type))continue;
    const observer=new PerformanceObserver(list=>{for(const e of list.getEntries()){
     if(type==="largest-contentful-paint")sample.lcp=e.startTime;
     else if(type==="layout-shift")sample.shifts.push({startTime:e.startTime,value:e.value,hadRecentInput:e.hadRecentInput});
     else sample.longTaskCount++;
    }});observer.observe({type,buffered:true});
   }
  });
  const page=await context.newPage();
  for(const path of paths){
   const response=await page.goto(origin+path,{waitUntil:"domcontentloaded",timeout:20000});
   assert.equal(response?.status(),200,path);assert.equal(new URL(page.url()).pathname,path,path);
   await page.waitForLoadState("load",{timeout:20000});
   await page.evaluate(()=>document.fonts?.ready);
   // A fixed 500 ms passive observation after load, before accessibility injection.
   await page.waitForTimeout(500);
   const raw=await page.evaluate(()=>{
    const sample=window.__portalLab??{supported:[],shifts:[]};
    const nav=performance.getEntriesByType("navigation")[0];
    const resources=performance.getEntriesByType("resource");
    return {...sample,fcp:performance.getEntriesByName("first-contentful-paint")[0]?.startTime??null,
     ttfb:nav?nav.responseStart-nav.startTime:null,dcl:nav?.domContentLoadedEventEnd??null,load:nav?.loadEventEnd??null,
     resources:resources.length,transferBytes:(nav?.transferSize??0)+resources.reduce((n,r)=>n+r.transferSize,0)};
   });
   const metrics={path,width,...summarizeLabSample(raw)};lab.push(metrics);
   console.log("PORTAL_LAB_SAMPLE",JSON.stringify(metrics));
   await inspect(page,path,width,"default");
  }
  await page.goto(origin+"/",{waitUntil:"domcontentloaded"});
  await page.waitForFunction(()=>!document.querySelector("#vp-home-query")?.disabled);
  // Trusted keyboard events, with a capture listener and next animation frame.
  // No query strings or event values are recorded; samples are isolated lab timing only.
  await page.evaluate(()=>{const field=document.querySelector("#vp-home-query");const times=[];Object.defineProperty(window,"__searchFrameTimes",{value:times});field.addEventListener("input",()=>{const start=performance.now();requestAnimationFrame(()=>times.push(performance.now()-start))},{capture:true});});
  const homeQuery=page.locator("#vp-home-query");await homeQuery.focus();
  for(const key of ["s","e","r","v"]){await page.keyboard.press(key);await page.waitForFunction(count=>window.__searchFrameTimes.length>=count,["s","e","r","v"].indexOf(key)+1);}
  assert.equal(await homeQuery.inputValue(),"serv");assert.ok(await page.locator("#vp-home-results a").count());
  const timing=summarizeSearchFrameSamples(await page.evaluate(()=>window.__searchFrameTimes));assert.equal(timing.samples,4);
  searchFrames.push({width,...timing});console.log("PORTAL_SEARCH_FRAME_LAB",JSON.stringify({width,...timing,scope:"synthetic input event to next animation frame; not paint, Lighthouse or INP"}));
  await inspect(page,"/",width,"search");
  await page.locator(".vp-home-search .vp-advanced-search summary").click();
  await inspect(page,"/",width,"advanced-search");
  await page.locator(".vp-trigger").click();
  await page.locator("#vp-dialog").waitFor({state:"visible"});
  await inspect(page,"/",width,"dialog");
  await page.locator("#vp-dialog .vp-advanced-search summary").click();
  await inspect(page,"/",width,"advanced-dialog");
  await page.locator("#vp-dialog .vp-display-disclosure summary").click();
  await page.locator("#vp-display-theme").selectOption("light");
  await inspect(page,"/",width,"dialog-light");
  await page.keyboard.press("Escape");
  await inspect(page,"/",width,"home-light");
  // Verify newly shared public themes in all three languages, including large text.
  for(const path of paths.filter(p=>/^\/(help|brief|status)(?:-ru|-tg)?$/.test(p))){
   await page.goto(origin+path,{waitUntil:"domcontentloaded"});
   await page.locator("[data-display-theme]").selectOption("light");
   await page.locator("[data-display-size]").selectOption("large");
   await page.locator("[data-display-motion]").selectOption("reduce");
   await inspect(page,path,width,"light-large");
   await page.locator("[data-display-reset]").click();
   await page.locator("[data-display-motion]").selectOption("system");
  }
  await context.close();
 }
 assert.equal(scans,paths.length*2+12+18);
 const summary={scope:"public sitemap routes; isolated Chromium, external requests blocked; default mobile/desktop, search states and nine public light/large-text pages",axeVersion:axe.version,scans,ruleViolations:findings.length,manualReviewNodes:manual,conformance:"NOT_CERTIFIED"};
 console.log("A11Y_SUMMARY",JSON.stringify(summary));
 assert.equal(lab.length,paths.length*2);assert.equal(searchFrames.length,2);
 console.log("PORTAL_LAB_SUMMARY",JSON.stringify({scope:"local Chromium, unthrottled, external requests blocked; 500 ms passive observation after load; not Lighthouse, not field CWV",samples:lab.length,lcpObserved:lab.filter(x=>x.lcpMs!==null).length,clsObserved:lab.filter(x=>x.cls!==null).length,lcpAbove2500:lab.filter(x=>x.lcpMs!==null&&x.lcpMs>2500).length,clsAbovePointOne:lab.filter(x=>x.cls!==null&&x.cls>0.1).length,inp:"NOT_MEASURED",fieldCWV:"NOT_MEASURED"}));
 const budgetFindings=auditLabResourceBudget(lab);
 console.log("PORTAL_RESOURCE_BUDGET",JSON.stringify({samples:lab.length,limits:RESOURCE_BUDGET,findings:budgetFindings,scope:"isolated browser resources only; not provider quotas or billing"}));
 if(strict&&budgetFindings.length)process.exitCode=1;
 for(const finding of findings)console.log("A11Y_FINDING",JSON.stringify(finding));
 if(strict&&findings.length)process.exitCode=1;
}finally{await browser?.close();server.close()}
