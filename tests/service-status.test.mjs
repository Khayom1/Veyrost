import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {checkPublicRoutes,publicStatusPaths} from "../assets/service-status.mjs";
import {storagePaths} from "../hosting/portal-routes.mjs";
import {searchDestination,searchInCategory} from "../assets/platform-core.mjs";
import records from "../assets/platform-index.mjs";

test("status only performs five fixed public HEAD requests without credentials or redirects",async()=>{
 for(const lang of ["en","ru","tg"]){
  const calls=[];
  const results=await checkPublicRoutes(lang,async(path,options)=>{
   calls.push(path);assert.equal(options.method,"HEAD");assert.equal(options.credentials,"omit");assert.equal(options.cache,"no-store");assert.equal(options.redirect,"error");assert.equal(options.referrerPolicy,"no-referrer");assert.ok(options.signal instanceof AbortSignal);
   assert.ok(storagePaths.has(path));assert.doesNotMatch(path,/account|orders|dashboard|moderator|https?:|[?#]/);
   return {status:200};
  });
  assert.deepEqual(calls,publicStatusPaths[lang]);
  assert.deepEqual(results,calls.map(path=>({path,state:"reachable",httpStatus:200})));
 }
 await assert.rejects(checkPublicRoutes("__proto__",()=>{throw Error("must not request")}),/Unsupported/);
});

test("mixed responses distinguish public HTTP status and unavailable evidence without exposing errors",async()=>{
 const outcomes=[200,503,404,0,null];let i=0;
 const result=await checkPublicRoutes("en",async()=>{
  const status=outcomes[i++];if(status===null)throw Error("private-provider-error-fixture");return {status};
 });
 assert.deepEqual(result.map(r=>[r.state,r.httpStatus]),[["reachable",200],["http-response",503],["http-response",404],["unverified",null],["unverified",null]]);
 assert.doesNotMatch(JSON.stringify(result),/private-provider-error-fixture/);
});

test("three status documents match the exact check allowlist, locale, SEO and discovery links",async()=>{
 const sitemap=await readFile(new URL("../sitemap.xml",import.meta.url),"utf8");
 const llms=await readFile(new URL("../llms.txt",import.meta.url),"utf8");
 for(const [lang,suffix,query] of [["en","","service reachability"],["ru","-ru","доступность сервисов"],["tg","-tg","дастрасии хизматрасониҳо"]]){
  const route="/status"+suffix;
  const html=await readFile(new URL("../status"+suffix+".html",import.meta.url),"utf8");
  assert.match(html,new RegExp('<html lang="'+lang+'">'));
  assert.ok(html.includes('rel="canonical" href="https://veyrost.com'+route+'"'));
  assert.ok(sitemap.includes("<loc>https://veyrost.com"+route+"</loc>"));
  assert.ok(llms.includes("https://veyrost.com"+route+")"));
  assert.deepEqual([...html.matchAll(/data-check="([^"]+)"/g)].map(m=>m[1]),publicStatusPaths[lang]);
  assert.equal((html.match(/data-state="unchecked"/g)||[]).length,5);
  assert.match(html,/id="check-public" type="button"[^>]*disabled/);
  assert.match(html,/role="status" aria-live="polite" aria-atomic="true"/);
  assert.ok(html.includes('href="https://studio.veyrost.com/about"'));
  const record=searchInCategory(records,query,"services")[0];assert.equal(record?.path,"/status",query);
  assert.equal(searchDestination(record.path,lang,new URL("https://veyrost.com/")),"https://veyrost.com"+route);
  const help=await readFile(new URL("../help"+suffix+".html",import.meta.url),"utf8");assert.ok(help.includes('href="'+route+'"'));
 }
});

test("public status checks terminate even if a transport ignores abort, and pre-aborted checks make no requests",async()=>{
 const controller=new AbortController();let calls=0;
 const never=()=>{calls++;return new Promise(()=>{})};
 const result=await checkPublicRoutes("en",never,{timeoutMs:5});assert.equal(calls,5);assert.ok(result.every(r=>r.state==="unverified"));
 const pending=checkPublicRoutes("en",never,{signal:controller.signal});controller.abort();assert.ok((await pending).every(r=>r.state==="unverified"));assert.equal(calls,10);
 assert.ok((await checkPublicRoutes("en",never,{signal:controller.signal})).every(r=>r.state==="unverified"));assert.equal(calls,10);
});
