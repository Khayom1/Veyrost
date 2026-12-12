import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {pageFiles,routes,storagePaths} from "../hosting/portal-routes.mjs";
import {portalAssets} from "../hosting/portal-assets.mjs";

// Reconciled from PR #119 against the current route registry. Indexing
// classification is deliberately separate from server-side authorization.
const excluded = new Set(["account.html","orders.html","dashboard.html","moderator.html","studio.html","add-cars/demo.html","add-cars/index.html"]);
const canonical = file => file==="index.html"?"/":routes.get("/"+file);
function noindex(html){
 const head=html.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i)?.[1]||"";
 return [...head.matchAll(/<meta\b[^>]*>/gi)].some(([tag])=>{
  const attrs=new Map([...tag.matchAll(/([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)].map(m=>[m[1].toLowerCase(),m[2]??m[3]??m[4]]));
  return ["robots","googlebot","bingbot"].includes((attrs.get("name")||"").toLowerCase())&&/(?:^|[\s,])(?:noindex|none)(?:$|[\s,])/i.test(attrs.get("content")||"");
 });
}
function inspect(xml,documents){
 const errors=[],actual=new Set();
 const expected=new Set(pageFiles.filter(file=>!excluded.has(file)).map(canonical));
 for(const [_,raw] of xml.matchAll(/<loc>([^<]+)<\/loc>/g)){
  let url;try{url=new URL(raw)}catch{errors.push("invalid sitemap URL");continue}
  if(url.origin!=="https://veyrost.com"||url.username||url.password||url.search||url.hash||url.href!==raw){errors.push("noncanonical sitemap URL");continue}
  if(actual.has(url.pathname))errors.push("duplicate sitemap route "+url.pathname);
  actual.add(url.pathname);
  if(!expected.has(url.pathname))errors.push("unexpected sitemap route "+url.pathname);
 }
 for(const route of expected)if(!actual.has(route))errors.push("missing sitemap route "+route);
 for(const file of pageFiles){
  if(!documents.has(file)){errors.push("missing document "+file);continue}
  if(noindex(documents.get(file))!==excluded.has(file))errors.push("indexing mismatch "+file);
 }
 return errors;
}
test("portal route registry, explicit artifact allowlist and indexing partition agree",async()=>{
 assert.equal(new Set(pageFiles).size,pageFiles.length);
 assert.equal(routes.size,pageFiles.length);
 assert.equal(storagePaths.size,pageFiles.length);
 assert.equal(new Set(portalAssets).size,portalAssets.length);
 for(const file of excluded)assert.ok(pageFiles.includes(file),file);
 for(const file of pageFiles){
  assert.ok(portalAssets.includes(file),file);
  assert.equal(storagePaths.get(routes.get("/"+file)),"/"+file);
 }
 const documents=new Map(await Promise.all(pageFiles.map(async file=>[file,await readFile(new URL("../"+file,import.meta.url),"utf8")])));
 const xml=await readFile(new URL("../sitemap.xml",import.meta.url),"utf8");
 assert.deepEqual(inspect(xml,documents),[]);
});
test("portal indexing audit detects missing, private, duplicate and mistakenly hidden pages",()=>{
 const docs=new Map(pageFiles.map(file=>[file,"<html><head>"+(excluded.has(file)&&file!=="dashboard.html"||file==="services.html"?'<meta content="noindex" name="robots">':"")+"</head></html>"]));
 const urls=pageFiles.filter(file=>!excluded.has(file)&&file!=="help.html").map(canonical).concat(["/orders","/not-real","/"]);
 const xml="<urlset>"+urls.map(path=>"<url><loc>https://veyrost.com"+path+"</loc></url>").join("")+"</urlset>";
 const findings=inspect(xml,docs);
 for(const expected of ["missing sitemap route /help","unexpected sitemap route /orders","unexpected sitemap route /not-real","duplicate sitemap route /","indexing mismatch dashboard.html","indexing mismatch services.html"])assert.ok(findings.includes(expected),expected);
});
