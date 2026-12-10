import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { sentinelFiles, verifyPublicSamples } from "../scripts/portal-production-evidence.mjs";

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
  return new Response("fixture:"+new URL(url).pathname);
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
   case "/":return new Response("stale");
   case "/services":return new Response(null,{status:302,headers:{location:"https://example.invalid/"}});
   case "/help":return new Response("fixture:/help",{headers:{"x-robots-tag":"NOINDEX"}});
   case "/help-tg":throw Error("synthetic failure");
   case "/brief-tg":{const response=new Response("fixture:/brief-tg");Object.defineProperty(response,"url",{value:"https://example.invalid/"});return response;}
   case "/privacy":return new Response(null,{status:200});
   default:return new Response("fixture:"+new URL(url).pathname);
  }
 }});
 assert.equal(result.status,"NOT_VERIFIED");
 assert.equal(result.matched,6);
 assert.deepEqual(result.results.slice(0,6).map(r=>r.state),["CONTENT_MISMATCH","HTTP_MISMATCH","INDEXABILITY_MISMATCH","UNVERIFIED","ORIGIN_OR_ROUTE_MISMATCH","UNVERIFIED"]);
 assert.doesNotMatch(JSON.stringify(result),/synthetic failure|example\.invalid|fixture:/);
}));

test("oversized response is not accepted and no provider response content is returned",async()=>fixture(async artifactDir=>{
 const result=await verifyPublicSamples({artifactDir,fetcher:async url=>new URL(url).pathname==="/"?new Response("x".repeat(2*1024*1024+1)):new Response("fixture:"+new URL(url).pathname)});
 assert.equal(result.status,"NOT_VERIFIED");
 assert.equal(result.matched,11);
 assert.equal(result.results[0].state,"UNVERIFIED");
}));
