// Isolated release verification using only the built artifact and the actual Worker.
import assert from "node:assert/strict";
import { readFile, realpath } from "node:fs/promises";
import { resolve, extname } from "node:path";
import worker from "../hosting/portal-worker.mjs";
import { routes } from "../hosting/portal-routes.mjs";
import { allowedPortalAsset } from "../hosting/portal-assets.mjs";
const root=await realpath(process.argv[2]);
const origin="https://veyrost.com";
const mime={".html":"text/html; charset=utf-8",".css":"text/css",".js":"application/javascript",".mjs":"application/javascript",".xml":"application/xml",".txt":"text/plain"};
const env={ASSETS:{async fetch(req){
 const path=new URL(req.url).pathname;
 assert.ok(allowedPortalAsset(path),"Worker attempted to read non-release file");
 const file=resolve(root,"."+path);
 assert.ok(file.startsWith(root+"/"),"Path outside artifact");
 try{const b=await readFile(file);return new Response(req.method==="HEAD"?null:b,{headers:{"content-type":mime[extname(file)]||"application/octet-stream"}});}catch(e){if(e.code!=="ENOENT")throw e;return new Response(null,{status:404});}
}}};
const request=(path,method="GET")=>worker.fetch(new Request(origin+path,{method}),env);
let checks=0;
for(const [file,route] of routes){
 const r=await request(route);assert.equal(r.status,200,route);
 assert.match(r.headers.get("content-type")||"",/text\/html/);
 assert.ok((await r.text()).length>0,route);checks++;
 if(file!=="/account.html"){const alias=await request(file+"?lang=tg");assert.equal(alias.status,308,file);assert.equal(alias.headers.get("location"),origin+route+"?lang=tg");checks++;}
}
for(const path of ["/account","/orders","/dashboard","/moderator"]){
 const r=await request(path);assert.match(r.headers.get("cache-control")||"",/no-store/);
 assert.match(r.headers.get("content-security-policy")||"",/script-src-attr 'none'/);
 assert.match(r.headers.get("x-robots-tag")||"",/noindex/);
 const h=await request(path,"HEAD");assert.equal(h.status,200);assert.equal(await h.text(),"");checks++;
}
// The local-only builder must not send customer inputs to any network endpoint.
for(const path of ["/brief","/brief-ru","/brief-tg"]){
 for(const method of ["GET","HEAD"]){
  const r=await request(path,method);assert.equal(r.status,200,path);
  const csp=r.headers.get("content-security-policy")||"";
  for(const directive of ["default-src 'none'","script-src 'self'","script-src-attr 'none'","connect-src 'none'","form-action 'none'","frame-src 'none'","object-src 'none'"])assert.ok(csp.split("; ").includes(directive),path+" "+directive);
  assert.equal(r.headers.get("referrer-policy"),"no-referrer");
  assert.match(r.headers.get("permissions-policy")||"",/camera=\(\)/);
  if(method==="HEAD")assert.equal(await r.text(),"");
  checks++;
 }
}
for(const path of ["/404.html","/hosting/PORTAL-MIGRATION.md","/supabase/config.toml","/scripts/portal-release.mjs","/.git/config","/missing-staging-page",
 "/spatial", "/spatial.html", "/spatial-world.mjs", "/3d", "/3d/", "/3d/index.html", "/3d/src/main.js",
 "/aura-lab", "/matter-lab", "/engineering-status", "/developer-tools", "/developer-tools.html", "/assets/developer-tools.mjs"]){
 const r=await request(path);assert.equal(r.status,404,path);
 assert.match(r.headers.get("cache-control")||"",/no-store/);
 assert.match(r.headers.get("x-robots-tag")||"",/noindex/);
 checks++;
}
assert.equal((await request("/","POST")).status,405);checks++;
console.log("PASS isolated release checks: "+checks+"; no network or production data used");
