import test from "node:test";
import assert from "node:assert/strict";
import {localBriefDocument,localBriefPolicy,basePolicy} from "../hosting/portal-security.mjs";
import worker from "../hosting/portal-worker.mjs";
test("strict local-only policy is scoped to the three brief documents and their aliases",()=>{
 for(const p of ["/brief","/brief-ru","/brief-tg","/brief.html","/brief-ru.html","/brief-tg/"])assert.ok(localBriefDocument.test(p),p);
 for(const p of ["/orders","/help","/services","/brief-other","/assets/project-brief-page.mjs","/brief/example"])assert.ok(!localBriefDocument.test(p),p);
 assert.ok(localBriefPolicy.startsWith(basePolicy));
 const directives=localBriefPolicy.split("; ");
 for(const directive of ["connect-src 'none'","form-action 'none'","script-src-attr 'none'","frame-src 'none'"])assert.ok(directives.includes(directive),directive);
 assert.doesNotMatch(localBriefPolicy,/unsafe-inline|unsafe-eval|https:/);
});
test("brief security headers match on GET, HEAD and canonical redirects; unrelated documents retain policy",async()=>{
 const env={ASSETS:{fetch:async req=>new Response(req.method==="HEAD"?null:"<!doctype html><title>Fixture</title>",{headers:{"content-type":"text/html; charset=utf-8"}})}};
 const request=(path,method="GET")=>worker.fetch(new Request("https://veyrost.com"+path,{method}),env);
 for(const path of ["/brief","/brief-ru","/brief-tg"]){
  for(const method of ["GET","HEAD"]){
   const response=await request(path,method);
   assert.equal(response.status,200);
   assert.equal(response.headers.get("content-security-policy"),localBriefPolicy);
   assert.equal(response.headers.get("referrer-policy"),"no-referrer");
   assert.match(response.headers.get("permissions-policy"),/camera=\(\)/);
   if(method==="HEAD")assert.equal(await response.text(),"");
  }
 }
 const alias=await request("/brief-tg.html?service=audit");
 assert.equal(alias.status,308);assert.equal(alias.headers.get("location"),"https://veyrost.com/brief-tg?service=audit");
 assert.equal(alias.headers.get("referrer-policy"),"no-referrer");
 assert.equal((await request("/services")).headers.get("content-security-policy"),basePolicy);
});
