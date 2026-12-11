import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import worker from "../hosting/portal-worker.mjs";
import { routes } from "../hosting/portal-routes.mjs";
import { publishedPaths, transformPublicFile } from "../scripts/portal-release.mjs";

const base = "https://veyrost.com";
const files = new Set(publishedPaths());
const env = { ASSETS: { fetch(request) {
  const url = new URL(request.url);
  // Model the actual static provider: HTML assets declare their media type.
  const headers = url.pathname.endsWith(".html") ? { "Content-Type": "text/html; charset=utf-8" } : {};
  return new Response(url.pathname + url.search, { status: files.has(url.pathname.slice(1)) ? 200 : 404, headers });
} } };
const get = (url, method = "GET") => worker.fetch(new Request(url, { method }), env);

test("every published route serves its own file and preserves its query on redirects", async () => {
  for (const [file, route] of routes) {
    const response = await get(base + route);
    assert.equal(response.status, 200);
    assert.equal(await response.text(), file);
    const old = await get(base + file + "?lang=tg");
    if (file === "/account.html") assert.equal(old.status, 200);
    else {
      assert.equal(old.status, 308);
      assert.equal(old.headers.get("location"), base + route + "?lang=tg");
    }
  }
});

test("callback compatibility, cache policy, apex, previews and genuine 404", async () => {
  for (const path of ["/account", "/account.html?code=fixture", "/orders", "/dashboard", "/moderator"]) {
    const response = await get(base + path);
    assert.equal(response.status, 200);
    assert.match(response.headers.get("cache-control"), /no-store/);
    assert.match(response.headers.get("x-robots-tag"), /noindex/);
  }
  const www = await get("https://www.veyrost.com/project-shahrvand.html?q=1");
  assert.equal(www.headers.get("location"), base + "/projects/shahrvand?q=1");
  for (const path of ["/new-page", "/404.html"]) {
    const response = await get(base + path);
    assert.equal(response.status, 404);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.match(response.headers.get("x-robots-tag"), /noindex/);
  }
  assert.equal((await get(base + "/unknown.html")).status, 404);
  assert.equal((await get(base + "/services")).headers.get("x-robots-tag"), null);
  assert.match((await get("https://preview.workers.dev/services")).headers.get("x-robots-tag"), /noindex/);
  assert.equal((await get(base, "POST")).status, 405);
});

test("published links and structured data migrate without rewriting external files", () => {
  const input = '<a href="account.html?next=%2Forders.html#form"><img src="assets/logo.png"><a href="https://example.org/account.html"><link href="https://veyrost.is-a.dev/project-shahrvand.html">';
  const output = transformPublicFile("project-aura.html", Buffer.from(input)).toString();
  assert.equal(output, '<a href="/account?next=%2Forders#form"><img src="/assets/logo.png"><a href="https://example.org/account.html"><link href="https://veyrost.com/projects/shahrvand">');
  assert(![...files].some(file => /^(?:CNAME$|\.|supabase\/|scripts\/|tests\/|hosting\/)/.test(file)));
  assert.equal(files.size, publishedPaths().length);
});

test("release preserves explicit runtime auth alias handling",()=>{
 const source=Buffer.from('const fallback = "/index.html"; const old = "https://veyrost.is-a.dev";');
 assert.deepEqual(transformPublicFile("assets/veyrost-account-flow.mjs",source),source);
});

test("the canonical release omits legacy-host redirects and keeps other scripts", () => {
  for (const path of ["account.html", "add-cars/index.html", "services.html"]) {
    const source = '<title>VEYROST</title><script id="veyrost-legacy-migration">legacy()</script>' +
      '<script id="addcars-domain-migration">legacyCatalog()</script><script id="account-init">init()</script>';
    assert.equal(
      transformPublicFile(path, Buffer.from(source)).toString(),
      '<title>VEYROST</title><script id="account-init">init()</script>'
    );
  }
});

test("runtime excludes non-published files even if the asset provider has them",async()=>{
 let accesses=[];
 const any={ASSETS:{fetch(request){accesses.push(new URL(request.url).pathname);return new Response("fixture",{headers:{"content-type":"text/html"}})}}};
 const r=await worker.fetch(new Request(base+"/assets/veyrost-social-preview.html"),any);
 assert.equal(r.status,404);assert.deepEqual(accesses,["/404.html"]);
 assert.equal(r.headers.get("x-frame-options"),"SAMEORIGIN");
 assert.match(r.headers.get("content-security-policy"),/frame-ancestors 'self'/);
 assert.match(r.headers.get("cache-control"),/no-store/);
 assert.ok(!publishedPaths().includes("assets/veyrost-social-preview.html"));
 const h=await worker.fetch(new Request(base+"/account"),any);
 assert.match(h.headers.get("content-security-policy"),/object-src 'none'/);
 assert.equal(h.headers.get("referrer-policy"),"no-referrer");
});

test("sensitive documents authorize only release-owned inline scripts and approved origins",async()=>{
 const html='<script>window.fixture = true;</script><script src="/assets/dashboard.mjs"></script>';
 const any={ASSETS:{fetch(){return new Response(html,{headers:{"content-type":"text/html"}})}}};
 for(const path of ["/account","/account.html","/orders","/dashboard","/moderator"]){
  const response=await worker.fetch(new Request(base+path),any);
  const csp=response.headers.get("content-security-policy");
  const hash=btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode("window.fixture = true;")))));
  assert.ok(csp.includes("'sha256-"+hash+"'"));
  const script=csp.split(";").find(s=>s.trim().startsWith("script-src "));
  assert.ok(!script.includes("'unsafe-inline'")&&!script.includes("'unsafe-eval'"));
  assert.ok(csp.includes("script-src-attr 'none'"));
  assert.ok(csp.includes("form-action 'self'"));
  assert.match(response.headers.get("permissions-policy"),/camera=\(\)/);
  assert.match(response.headers.get("cache-control"),/no-store/);
  assert.equal(await response.text(),html);
 }
 const publicPage=await worker.fetch(new Request(base+"/"),any);
 assert.doesNotMatch(publicPage.headers.get("content-security-policy"),/default-src 'none'/);
});

test("downloadable press kit points journalists to canonical founder, logo and contact pages", async () => {
  assert.ok(files.has("press-kit.md"), "press download must be included in the release");
  const source = await readFile(new URL("../press-kit.md", import.meta.url));
  const kit = transformPublicFile("press-kit.md", source).toString("utf8");
  const entries = [...kit.matchAll(/^- (Founder|Logo|Contact): (\S+)$/gm)].map(([, label, url]) => [label, url]);
  assert.deepEqual(Object.fromEntries(entries), {
    Founder: base + "/person",
    Logo: base + "/assets/veyrost-emblem.svg",
    Contact: base + "/contact",
  });
});

test("public release never depends on the VEYROST source repository or legacy domain", async () => {
  for (const path of publishedPaths().filter((path) => /\.(?:html|xml|m?js|txt|md)$/i.test(path))) {
    const published = transformPublicFile(path, await readFile(new URL("../" + path, import.meta.url))).toString("utf8");
    assert.doesNotMatch(published, /https?:\/\/(?:api\.)?github\.com\/(?:repos\/)?khayom1\/veyrost(?=$|[/?#"'\s<])/i, path);
    assert.doesNotMatch(published, /https?:\/\/veyrost\.is-a\.dev(?=$|[/?#"'\s<])/i, path);
  }
});


test("known trailing-slash aliases resolve once without altering OAuth or unknown paths", async () => {
  for (const route of routes.values()) {
    if (route === "/" || route.endsWith("/")) continue;
    const response = await get(base + route + "/?lang=tg");
    assert.equal(response.status, 308, route);
    assert.equal(response.headers.get("location"), base + route + "?lang=tg");
    assert.equal((await get(response.headers.get("location"))).status, 200, route);
  }
  const catalog = await get(base + "/add-cars?lang=tg");
  assert.equal(catalog.headers.get("location"), base + "/add-cars/?lang=tg");
  assert.equal((await get(catalog.headers.get("location"))).status, 200);
  assert.equal((await get(base + "/account.html?code=fixture")).status, 200);
  assert.equal((await get(base + "/unknown/nested/")).status, 404);
});

test("404 document assets use root-relative paths at every missing URL", async () => {
  const html = await readFile(new URL("../404.html", import.meta.url), "utf8");
  assert.doesNotMatch(html, /\b(?:href|src)=["']assets\//i);
  assert.match(html, /href="\/assets\/veyrost-emblem\.png"/);
});

test("public Help is indexable and cannot send search data through network APIs or form submission",async()=>{
 for(const path of ["/help","/help-ru","/help-tg"]){
  for(const method of ["GET","HEAD"]){
   const response=await get(base+path,method);assert.equal(response.status,200);
   const csp=response.headers.get("content-security-policy");
   for(const directive of ["default-src 'none'","script-src 'self'","connect-src 'none'","form-action 'none'","frame-src 'none'","worker-src 'none'"])assert.ok(csp.includes(directive),path+" "+directive);
   assert.equal(response.headers.get("referrer-policy"),"no-referrer");assert.match(response.headers.get("permissions-policy"),/camera=\(\)/);assert.equal(response.headers.get("x-robots-tag"),null);
   if(method==="HEAD")assert.equal(await response.text(),"");
  }
  const alias=await get(base+path+".html");assert.equal(alias.status,308);assert.equal(alias.headers.get("location"),base+path);
 }
 const preview=await get("https://preview.workers.dev/help");assert.match(preview.headers.get("x-robots-tag"),/noindex/);
 const home=await get(base+"/");assert.doesNotMatch(home.headers.get("content-security-policy"),/connect-src 'none'/);
});

test("status routes are public, indexable and constrained to same-origin read checks",async()=>{
 for(const path of ["/status","/status-ru","/status-tg"]){
  for(const method of ["GET","HEAD"]){
   const response=await get(base+path,method);assert.equal(response.status,200);
   const directives=response.headers.get("content-security-policy").split("; ");
   for(const directive of ["default-src 'none'","script-src 'self'","script-src-attr 'none'","connect-src 'self'","form-action 'none'","frame-src 'none'","worker-src 'none'"])assert.ok(directives.includes(directive),path+" "+directive);
   assert.equal(response.headers.get("referrer-policy"),"no-referrer");assert.match(response.headers.get("permissions-policy"),/camera=\(\)/);assert.equal(response.headers.get("x-robots-tag"),null);
   if(method==="HEAD")assert.equal(await response.text(),"");
  }
  const alias=await get(base+path+".html");assert.equal(alias.status,308);assert.equal(alias.headers.get("location"),base+path);
 }
 assert.match((await get("https://preview.workers.dev/status")).headers.get("x-robots-tag"),/noindex/);
});

test("privacy controls use an indexable local-only document policy",async()=>{
 for(const method of ["GET","HEAD"]){
  const response=await get(base+"/privacy",method);
  assert.equal(response.status,200);
  const csp=response.headers.get("content-security-policy");
  for(const directive of ["default-src 'none'","script-src 'self'","style-src 'self'","connect-src 'none'","form-action 'none'","frame-src 'none'","worker-src 'none'"])assert.ok(csp.includes(directive),directive);
  assert.equal(response.headers.get("referrer-policy"),"no-referrer");
  assert.equal(response.headers.get("x-robots-tag"),null);
  assert.match(response.headers.get("permissions-policy"),/camera=\(\)/);
  if(method==="HEAD")assert.equal(await response.text(),"");
 }
 const alias=await get(base+"/privacy.html");assert.equal(alias.status,308);assert.equal(alias.headers.get("location"),base+"/privacy");
});
