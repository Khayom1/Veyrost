import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const direct='href="https://studio.veyrost.com/"';
test("home exposes the coding Studio in quick links and primary content",()=>{
 const html=read("index.html");
 const nav=html.match(/<nav class="home-quick-links"[^>]*>[\s\S]*?<\/nav>/)?.[0]||"";
 assert.ok(nav.includes(direct));
 assert.match(html,/<a[^>]*href="https:\/\/studio\.veyrost\.com\/"[^>]*>Open VEYROST Studio<\/a>/);
});
test("legacy Workspace preserves preferences and provides direct Studio access",()=>{
 const html=read("studio.html");
 const hero=html.match(/<section class="page-hero"[^>]*>[\s\S]*?<\/section>/)?.[0]||"";
 assert.ok(hero.includes(direct));
 assert.ok(html.includes('id="workspace-settings"'));
});
test("main customer routes link directly to Studio",()=>{
 for(const path of ["company.html","projects.html","orders.html","account.html"]){
  const html=read(path);
  assert.ok(html.includes(direct),path);
  assert.doesNotMatch(html,/<a href="studio\.html" data-close-menu data-label="studio"\s*>Workspace<\/a>/,path);
 }
});
