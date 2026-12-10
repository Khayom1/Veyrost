import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { search, localizeSearchPath, searchDisplayTitle, safePath } from "../assets/platform-core.mjs";
import records from "../assets/platform-index.mjs";
import { rankHelp } from "../assets/help-center.mjs";
import { storagePaths, routes } from "../hosting/portal-routes.mjs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("search ranks title matches and handles punctuation and Tajik spelling",()=>{
  const a={title:"Сиёсати махфият"},b={title:"Help",keywords:"махфият сиёсати"};
  assert.deepEqual(search([b,a],"Сиёсати, махфият!"),[a,b]);
  for(const [query,path] of [["таррохи аудит","/services"],["technical audit","/services"],["дизайн аудит","/services"],["маркази матбуот","/press"],["шартхои хизмат","/terms"],["намунахои кор","/portfolio"]]){
    assert.equal(search(records,query)[0]?.path,path,query);
  }
  assert.equal(search(records,"qzzxyznotfound").length,0);
});
test("localized search routes stay on the portal and preserve the selected locale",()=>{
  for(const path of ["/services","/brief","/help","/research","/person","/request-help"]){
    for(const [lang,suffix] of [["en",""],["ru","-ru"],["tg","-tg"],["tj","-tg"]]){
      assert.equal(localizeSearchPath(path,lang),path+suffix);
      assert.ok(storagePaths.has(path+suffix));
    }
  }
  for(const path of ["../secrets","//example.com","https://example.com","javascript:alert(1)"]) assert.equal(localizeSearchPath(path,"tg"),null);
  assert.equal(localizeSearchPath("research-ru.html","tg"),"research-ru.html");
  for(const record of records){
    assert.ok(safePath(record.path));
    const path=record.path.startsWith("/")?record.path:"/"+record.path;
    assert.ok(storagePaths.has(path)||routes.has(path),path);
  }
});
test("help answers reflect the catalog, privacy and anonymous brief workflow in all locales",()=>{
  for(const [suffix,queries] of [["",["technical audit","UI UX design"]],["-ru",["технический аудит","дизайн интерфейс"]],["-tg",["аудити техники","таррохи интерфейс"]]]){
    const h=read("help"+suffix+".html");
    const entries=[...h.matchAll(/<article id="([^"]+)"[^>]*data-keywords="([^"]*)"[^>]*>([\s\S]*?)<\/article>/g)];
    const cards=entries.map(m=>({id:m[1],dataset:{keywords:m[2]},textContent:m[3].replace(/<[^>]+>/g," "),querySelector:()=>({textContent:m[3].match(/<h3>([^<]+)<\/h3>/)[1]})}));
    for(const query of queries)assert.equal(rankHelp(cards,query)[0]?.id,"services",query);
    const faq=JSON.parse(h.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    const visible=entries.map(m=>[m[3].match(/<h3>([^<]+)<\/h3>/)[1],m[3].match(/<p>([^<]+)<\/p>/)[1]]);
    assert.deepEqual(faq.mainEntity.map(x=>[x.name,x.acceptedAnswer.text]),visible);
    const order=entries.find(m=>m[1]==="order")[3];
    assert.ok(order.includes('href="/brief'+suffix+'"'));
    assert.ok(order.includes('href="/orders#order-form"'));
  }
});

test("navigation inventory uses canonical unique routes and localized labels",()=>{
 const paths=records.map(x=>x.path);
 assert.equal(new Set(paths).size,paths.length);
 for(const path of paths)assert.ok(path.startsWith("/")&&storagePaths.has(path),path);
 for(const base of ["/research","/request-help","/person"]){assert.ok(paths.includes(base));assert.ok(!paths.includes(base+"-ru"));assert.ok(!paths.includes(base+"-tg"));}
 const service=records.find(x=>x.path==="/services");assert.equal(searchDisplayTitle(service,"en"),"Services");assert.equal(searchDisplayTitle(service,"ru"),"Услуги");assert.equal(searchDisplayTitle(service,"tj"),"Хизматрасониҳо");
 for(const article of records.filter(x=>x.path.startsWith("/posts/"))){assert.ok(["en","ru","tg"].includes(article.locale));assert.equal(searchDisplayTitle(article,"ru"),article.title);}
 assert.match(records.find(x=>x.path==="/studio").title,/Display preferences/);
});
