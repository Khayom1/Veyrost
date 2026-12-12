import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { search, localizeSearchPath, safePath, searchDestination } from "../assets/platform-core.mjs";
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
    if(record.path==="https://studio.veyrost.com/"){assert.equal(searchDestination(record.path,"tg","https://veyrost.com/"),record.path);assert.equal(safePath(record.path),false);continue;}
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
    assert.ok(!order.includes('href="/orders#order-form"'));
    assert.ok(h.includes('href="/orders#my-orders"'));
  }
});

test("corporate directory and search use distinct canonical destinations",()=>{
  const paths = records.map(record=>record.path);
  assert.equal(new Set(paths).size,paths.length);
  for(const path of paths){
    if(path==="https://studio.veyrost.com/")continue;
    assert.ok(storagePaths.has(path),path);
    assert.doesNotMatch(path,/^\/(services|person|brief|help|research|request-help)-(ru|tg)$/);
  }
  const html=read("products.html");
  const page=JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]+?)<\/script>/)[1]);
  assert.equal(page.url,"https://veyrost.com/products");
  assert.equal(page["@type"],"CollectionPage");
  for(const item of page.mainEntity.itemListElement){
    const url=item.url.replace("https://veyrost.com/","/");
    assert.ok(paths.includes(url),url);
    assert.ok(html.includes('href="'+url+'"'),url);
    assert.ok(html.includes(">"+item.name+"<"));
  }
  for(const term of ["products","продукты","маҳсулот"]) assert.equal(search(records,term)[0].path,"/products");
});
