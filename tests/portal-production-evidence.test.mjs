import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { sentinelFiles, verifyPublicSamples } from "../scripts/portal-production-evidence.mjs";

function sample(path,body="fixture:"+path,overrides={}){
 const file=sentinelFiles.find(([route])=>route===path)?.[1]??"index.html";
 const type=file.endsWith(".mjs")?"text/javascript":file.endsWith(".xml")?"application/xml":file.endsWith(".txt")?"text/plain":"text/html";
 return new Response(body,{headers:{"content-type":type+"; charset=utf-8","x-content-type-options":"nosniff",...overrides}});
}
async function fixture(fn){
 const root=await mkdtemp(join(tmpdir(),"veyrost-samples-test-"));
 try{
  for(const [path,file] of sentinelFiles){
   const dest=join(root,file);await mkdir(dirname(dest),{recursive:true});await writeFile(dest,"fixture:"+path);
  }
  return await fn(root);
 }finally{await rm(root,{recursive:true,force:true});}
}

test("sample evidence compares exact artifact bytes at bounded canonical public routes",async()=>fixture(async artifactDir=>{
 const called=[];
 const result=await verifyPublicSamples({artifactDir,fetcher:async(url,options)=>{
  called.push(url);
  assert.equal(options.credentials,"omit");
  assert.equal(options.redirect,"manual");
  assert.equal(options.cache,"no-store");
  assert.ok(options.signal instanceof AbortSignal);
  return sample(new URL(url).pathname);
 }});
 assert.equal(result.status,"SAMPLES_MATCH");
 assert.equal(result.checked,12);
 assert.equal(result.matched,12);
 assert.equal(result.scope,"public-sample-only");
 assert.deepEqual(called,sentinelFiles.map(([p])=>"https://veyrost.com"+p));
 assert.ok(!called.some(u=>/\/(account|orders|moderator|dashboard)(?:[/?]|$)/.test(u)));
}));

test("evidence fails closed for stale content, redirect, noindex, unexpected route and network failure",async()=>fixture(async artifactDir=>{
 const result=await verifyPublicSamples({artifactDir,fetcher:async(url)=>{
  switch(new URL(url).pathname){
   case "/":return sample("/","stale");
   case "/services":return new Response(null,{status:302,headers:{location:"https://example.invalid/"}});
   case "/help":return sample("/help","fixture:/help",{"x-robots-tag":"NOINDEX"});
   case "/help-tg":throw Error("synthetic failure");
   case "/brief-tg":{const response=sample("/brief-tg");Object.defineProperty(response,"url",{value:"https://example.invalid/"});return response;}
   case "/privacy":return sample("/privacy",null);
   default:return sample(new URL(url).pathname);
  }
 }});
 assert.equal(result.status,"NOT_VERIFIED");
 assert.equal(result.matched,6);
 assert.deepEqual(result.results.slice(0,6).map(r=>r.state),["CONTENT_MISMATCH","HTTP_MISMATCH","INDEXABILITY_MISMATCH","UNVERIFIED","ORIGIN_OR_ROUTE_MISMATCH","UNVERIFIED"]);
 assert.doesNotMatch(JSON.stringify(result),/synthetic failure|example\.invalid|fixture:/);
}));

test("oversized response is not accepted and no provider response content is returned",async()=>fixture(async artifactDir=>{
 const result=await verifyPublicSamples({artifactDir,fetcher:async url=>new URL(url).pathname==="/"?sample("/","x".repeat(2*1024*1024+1)):sample(new URL(url).pathname)});
 assert.equal(result.status,"NOT_VERIFIED");
 assert.equal(result.matched,11);
 assert.equal(result.results[0].state,"UNVERIFIED");
}));

test("matching bytes cannot hide unsafe or unusable HTTP response metadata",async()=>fixture(async artifactDir=>{
 const result=await verifyPublicSamples({artifactDir,fetcher:async url=>{
  const path=new URL(url).pathname;
  if(path==="/")return sample(path,undefined,{"content-type":"text/plain"});
  if(path==="/services")return sample(path,undefined,{"x-content-type-options":"invalid"});
  if(path==="/help"){const r=sample(path);r.headers.delete("x-content-type-options");return r;}
  if(path==="/help-tg"){const r=sample(path);Object.defineProperty(r,"redirected",{value:true});return r;}
  if(path==="/sitemap.xml")return sample(path,undefined,{"content-type":"text/html"});
  if(path==="/assets/platform-ui.mjs")return sample(path,undefined,{"content-type":"application/octet-stream"});
  if(path==="/assets/help-center.mjs")return sample(path,undefined,{"content-type":"Application/JavaScript; charset=UTF-8"});
  return sample(path);
 }});
 assert.equal(result.status,"NOT_VERIFIED");
 assert.equal(result.matched,6);
 const states=Object.fromEntries(result.results.map(r=>[r.path,r.state]));
 assert.deepEqual([states["/"],states["/services"],states["/help"],states["/help-tg"],states["/sitemap.xml"],states["/assets/platform-ui.mjs"],states["/assets/help-center.mjs"]],["MEDIA_TYPE_MISMATCH","SECURITY_HEADER_MISMATCH","SECURITY_HEADER_MISMATCH","ORIGIN_OR_ROUTE_MISMATCH","MEDIA_TYPE_MISMATCH","MEDIA_TYPE_MISMATCH","MATCH"]);
}));

test("provider handshake and body deadlines cannot block the remaining public sample checks",async()=>fixture(async artifactDir=>{
 let cancelled=false;let signal;
 const report=await verifyPublicSamples({artifactDir,timeoutMs:30,fetcher:async(url,options)=>{
  const path=new URL(url).pathname;
  if(path==="/"){signal=options.signal;return new Promise(()=>{});}
  if(path==="/services")return sample(path,new ReadableStream({cancel(){cancelled=true;return new Promise(()=>{});}}));
  return sample(path);
 }});
 assert.equal(report.status,"NOT_VERIFIED");
 assert.equal(report.matched,10);
 assert.equal(signal.aborted,true);
 assert.equal(cancelled,true);
 assert.deepEqual(report.results.slice(0,2).map(x=>x.state),["UNVERIFIED","UNVERIFIED"]);
}));
test("rejected response cleanup never blocks verification and none is treated as noindex",async()=>fixture(async artifactDir=>{
 let cancelled=false;
 const result=await verifyPublicSamples({artifactDir,timeoutMs:100,fetcher:async url=>{
  const path=new URL(url).pathname;
  if(path==="/")return sample(path,new ReadableStream({cancel(){cancelled=true;return new Promise(()=>{});}}),{"content-type":"text/plain"});
  if(path==="/services")return sample(path,undefined,{"x-robots-tag":"googlebot: none"});
  return sample(path);
 }});
 assert.equal(result.matched,10);
 assert.equal(cancelled,true);
 assert.deepEqual(result.results.slice(0,2).map(x=>x.state),["MEDIA_TYPE_MISMATCH","INDEXABILITY_MISMATCH"]);
}));
