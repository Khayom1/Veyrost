import test from "node:test";
import assert from "node:assert/strict";
import worker, { fetchPortalAsset } from "../hosting/portal-worker.mjs";
const origin="https://veyrost.com";
const request=(path,method="GET")=>new Request(origin+path,{method});
const provider=fetch=>({ASSETS:{fetch}});
test("known release routes fail closed on unavailable or missing asset provider responses",async()=>{
 for(const fetch of [()=>{throw Error("private-internal-fixture")},()=>new Response("private-internal-fixture",{status:404}),()=>new Response("private-internal-fixture",{status:500})]){
  for(const path of ["/","/help-tg","/account","/assets/platform-core.mjs"]){
   for(const method of ["GET","HEAD"]){
    const r=await worker.fetch(request(path,method),provider(fetch));
    assert.equal(r.status,503,path);assert.equal(r.headers.get("cache-control"),"no-store");assert.equal(r.headers.get("retry-after"),"60");
    assert.match(r.headers.get("content-security-policy"),/default-src 'none'/);
    assert.match(r.headers.get("x-robots-tag"),/noindex/);
    const body=await r.text();assert.doesNotMatch(body,/private-internal-fixture/);
    if(method==="HEAD")assert.equal(body,"");else assert.match(body,/temporarily unavailable/);
   }
  }
 }
});
test("unknown URLs remain 404 even when the error document fails, without exposing provider body",async()=>{
 for(const fetch of [()=>{throw Error("private-internal-fixture")},()=>new Response("private-internal-fixture",{status:500}),()=>new Response("not found upstream",{status:404})]){
  const r=await worker.fetch(request("/unknown-route"),provider(fetch));
  assert.equal(r.status,404);assert.equal(r.headers.get("cache-control"),"no-store");assert.doesNotMatch(await r.text(),/private-internal-fixture|not found upstream/);
 }
});
test("conditional public asset responses remain 304 and redirects do not call the provider",async()=>{
 const r=await worker.fetch(request("/assets/platform-core.mjs"),provider(()=>new Response(null,{status:304,headers:{etag:'"fixture"'}})));
 assert.equal(r.status,304);assert.equal(await r.text(),"");
 const alias=await worker.fetch(request("/help.html"),provider(()=>{throw Error("must not be called")}));
 assert.equal(alias.status,308);assert.equal(alias.headers.get("location"),origin+"/help");
});

test("protected documents ignore conditional and range requests and keep full response policy",async()=>{
 const html="<script>window.fixture = true;</script>";
 const conditional={"range":"bytes=0-5","if-range":"\"fixture\"","if-none-match":"\"fixture\"","if-modified-since":"Thu, 01 Jan 1970 00:00:00 GMT","if-match":"\"fixture\"","if-unmodified-since":"Thu, 01 Jan 1970 00:00:00 GMT"};
 for(const path of ["/account","/account.html?code=fixture","/orders","/dashboard","/moderator"]){
  for(const method of ["GET","HEAD"]){
   const r=await worker.fetch(new Request(origin+path,{method,headers:conditional}),provider(req=>{
    for(const name of Object.keys(conditional))assert.equal(req.headers.get(name),null,name);
    return new Response(method==="HEAD"?null:html,{headers:{"content-type":"text/html",etag:'"fixture"'}});
   }));
   assert.equal(r.status,200,path);
   assert.match(r.headers.get("cache-control"),/no-store/);
   if(method==="GET"){
    assert.match(r.headers.get("content-security-policy"),/sha256-/);
    assert.equal(await r.text(),html);
   }else assert.equal(await r.text(),"");
  }
 }
});

test("protected documents reject unexpected partial or conditional upstream representations",async()=>{
 for(const status of [204,206,304]){
  for(const path of ["/account","/orders","/dashboard","/moderator"]){
   const r=await worker.fetch(request(path),provider(()=>new Response(status===206?"private-partial-fixture":null,{status,headers:{"content-type":"text/html"}})));
   assert.equal(r.status,503,path+" "+status);
   assert.equal(r.headers.get("cache-control"),"no-store");
   assert.match(r.headers.get("content-security-policy"),/default-src 'none'/);
   assert.doesNotMatch(await r.text(),/private-partial-fixture/);
  }
 }
});

test("protected routes reject unexpected media types rather than serving unprotected markup",async()=>{
 for(const path of ["/account","/account.html?code=fixture","/orders","/dashboard","/moderator"]){
  for(const method of ["GET","HEAD"]){
   for(const type of [null,"application/xhtml+xml","application/text/html","text/htmlx","text/plain"]){
    const r=await worker.fetch(request(path,method),provider(()=>new Response(method==="HEAD"?null:new TextEncoder().encode("<script>private-fixture()</script>"),{headers:type?{"content-type":type}:{}})));
    assert.equal(r.status,503,path+" "+method+" "+type);
    assert.match(r.headers.get("content-security-policy"),/default-src 'none'/);
    assert.equal(r.headers.get("cache-control"),"no-store");
    assert.doesNotMatch(await r.text(),/private-fixture/);
   }
   const valid=await worker.fetch(request(path,method),provider(()=>new Response(method==="HEAD"?null:"<script>window.fixture=true;</script>",{headers:{"content-type":"Text/HTML; charset=utf-8"}})));
   assert.equal(valid.status,200);
   assert.equal(valid.headers.get("content-type"),"text/html; charset=utf-8");
   if(method==="GET")assert.match(valid.headers.get("content-security-policy"),/sha256-/);
  }
 }
});
test("provider failure returns 503 without waiting for stalled stream cancellation",async()=>{
 let cancels=0,timer;
 const body=new ReadableStream({cancel(){cancels++;return new Promise(()=>{})}});
 try{
  const response=await Promise.race([
   worker.fetch(request("/account"),provider(()=>new Response(body,{status:500}))),
   new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error("failure response stalled")),1000)})
  ]);
  assert.equal(response.status,503);
  assert.equal(cancels,1);
  assert.equal(response.headers.get("cache-control"),"no-store");
  assert.match(await response.text(),/temporarily unavailable/);
 }finally{clearTimeout(timer)}
});

test("protected routes reject oversized, empty and malformed UTF-8 documents with stable 503",async()=>{
 for(const path of ["/account","/orders","/dashboard","/moderator"]){
  for(const body of [new Uint8Array(512*1024+1),new Uint8Array([0xc3,0x28]),"",null]){
   const r=await worker.fetch(request(path),provider(()=>new Response(body,{headers:{"content-type":"text/html"}})));
   assert.equal(r.status,503,path);
   assert.equal(r.headers.get("cache-control"),"no-store");
   assert.match(r.headers.get("content-security-policy"),/default-src 'none'/);
   assert.match(await r.text(),/temporarily unavailable/);
  }
 }
});
test("aborted protected request cancels an otherwise pending provider body",async()=>{
 const controller=new AbortController();let cancels=0;
 const body=new ReadableStream({cancel(){cancels++;return new Promise(()=>{})}});
 const pending=worker.fetch(new Request(origin+"/account",{signal:controller.signal}),provider(()=>new Response(body,{headers:{"content-type":"text/html"}})));
 controller.abort();
 const r=await pending;
 assert.equal(r.status,503);
 assert.equal(cancels,1);
 assert.equal(body.locked,false);
});

test("asset provider deadline rejects stalled headers and cancels a late body",async()=>{
 let resolve,forwarded,cancelled=0;
 const pending=fetchPortalAsset(req=>{forwarded=req;return new Promise(r=>{resolve=r})},request("/account"),{deadlineMs:20});
 await assert.rejects(pending,/Asset unavailable/);
 assert.equal(forwarded.signal.aborted,true);
 resolve(new Response(new ReadableStream({cancel(){cancelled++;return new Promise(()=>{})}})));
 await new Promise(r=>setTimeout(r,0));
 assert.equal(cancelled,1);
});
test("asset provider respects incoming abort and monotonic deadline",async()=>{
 const controller=new AbortController();let forwarded;
 const pending=fetchPortalAsset(req=>{forwarded=req;return new Promise(()=>{})},new Request(origin+"/account",{signal:controller.signal}));
 controller.abort();
 await assert.rejects(pending,/Asset unavailable/);
 assert.equal(forwarded.signal.aborted,true);
 let cancelled=0;
 await assert.rejects(fetchPortalAsset(()=>{
  const until=performance.now()+25;while(performance.now()<until){}
  return new Response(new ReadableStream({cancel(){cancelled++}}));
 },request("/account"),{deadlineMs:5}),/Asset unavailable/);
 assert.equal(cancelled,1);
});
test("valid asset header responses retain conditional status and body",async()=>{
 const original=new Response("fixture",{headers:{"content-type":"text/plain"}});
 const received=await fetchPortalAsset(req=>{assert.equal(req.headers.get("range"),"bytes=0-2");return original},new Request(origin+"/assets/platform-core.mjs",{headers:{range:"bytes=0-2"}}));
 assert.equal(received,original);assert.equal(await received.text(),"fixture");
});
test("unknown routes never reinterpret provider errors or partial non-HTML content as an HTML document",async()=>{
 for(const [status,type] of [[200,"text/plain"],[206,"text/html"],[304,"text/html"],[500,"text/html"]]){
  let cancelled=0;
  const r=await worker.fetch(new Request(origin+"/unknown-route?private=fixture",{headers:{range:"bytes=0-2","if-none-match":'"fixture"'}}),provider(req=>{
   assert.equal(new URL(req.url).search,"");
   assert.equal(req.headers.get("range"),null);assert.equal(req.headers.get("if-none-match"),null);
   return new Response(status===304?null:new ReadableStream({cancel(){cancelled++;return new Promise(()=>{})}}),{status,headers:{"content-type":type}});
  }));
  assert.equal(r.status,404);assert.match(r.headers.get("content-type"),/^text\/plain/);
  assert.match(r.headers.get("content-security-policy"),/default-src 'none'/);
  assert.equal(await r.text(),"VEYROST — page not found.");
  assert.equal(cancelled,status===304?0:1);
 }
});
test("complete HTML error documents retain genuine 404 and HEAD media-type parity",async()=>{
 for(const method of ["GET","HEAD"]){
  const r=await worker.fetch(request("/unknown-route",method),provider(()=>new Response(method==="GET"?"<h1>Not found</h1>":null,{headers:{"content-type":"text/html"}})));
  assert.equal(r.status,404);assert.match(r.headers.get("content-type"),/^text\/html/);
  assert.equal(await r.text(),method==="GET"?"<h1>Not found</h1>":"");
 }
});
