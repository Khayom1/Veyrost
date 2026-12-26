import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { storagePaths, routeClassification, privateRoutes, demoRoutes, indexableRoutes, localeGroups } from "../hosting/portal-routes.mjs";
import { auditPortalArchitecture } from "../scripts/portal-architecture.mjs";
test("portal inventory matches production sitemap and indexing intent",async()=>{
 const result=await auditPortalArchitecture(process.cwd());
 assert.deepEqual(result.findings,[]);
 assert.equal(result.published,result.indexable+result.private+result.demo);
 assert.equal(result.private,5);assert.equal(result.demo,2);
 assert.equal(result.localeGroups,10);
 for(const group of localeGroups)assert.deepEqual(Object.keys(group).sort(),["en","ru","tg"]);
});
test("canonical and compatibility aliases share classifications without admitting unknown routes",()=>{
 for(const [path,file] of storagePaths)assert.equal(routeClassification(path),routeClassification(file));
 for(const path of privateRoutes)assert.equal(routeClassification(path),"private");
 for(const path of demoRoutes)assert.equal(routeClassification(path),"demo");
 assert.equal(routeClassification("/brief-tg"),"public");
 for(const path of ["/unknown","/.git/config","/assets/dashboard.mjs","/hosting/portal-worker.mjs"])assert.equal(routeClassification(path),null);
});
test("audit rejects missing public routes, private indexing and accidentally hidden public content",async t=>{
 const root=await mkdtemp(join(tmpdir(),"veyrost-architecture-"));t.after(()=>rm(root,{recursive:true,force:true}));
 for(const [path,file] of storagePaths){
  const dest=join(root,file.slice(1));await mkdir(dirname(dest),{recursive:true});
  const shouldNoindex=routeClassification(path)!=="public";
  await writeFile(dest,'<html><head>'+((shouldNoindex&&path!=="/dashboard")||path==="/services"?'<meta name="robots" content="noindex">':'')+'</head></html>');
 }
 const entries=[...indexableRoutes.filter(p=>p!=="/help"),"/orders","/not-real"];
 await writeFile(join(root,"sitemap.xml"),"<urlset>"+entries.map(p=>"<url><loc>https://veyrost.com"+p+"</loc></url>").join("")+"</urlset>");
 const {findings}=await auditPortalArchitecture(root);
 for(const [code,path] of [["missing_public_route","/help"],["unexpected_sitemap_route","/orders"],["unexpected_sitemap_route","/not-real"],["public_route_noindex","/services"],["nonpublic_route_missing_noindex","/dashboard"]])assert.ok(findings.some(f=>f.code===code&&f.path===path),code+":"+path);
});
