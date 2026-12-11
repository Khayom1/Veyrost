import test from "node:test";
import assert from "node:assert/strict";
import { search, searchDestination, searchTitle, searchDescription, safePath } from "../assets/platform-core.mjs";
import records from "../assets/platform-index.mjs";
import { storagePaths } from "../hosting/portal-routes.mjs";
import { readFileSync } from "node:fs";

const first = q => search(records,q)[0]?.path;
test("blank command list and punctuation-only queries differ",()=>{
  assert.equal(search(records," ").length,records.length);
  assert.deepEqual(search(records,"?! …"),[]);
});
test("exact results across languages and Tajik folded letters",()=>{
  assert.equal(first("studio"),"https://studio.veyrost.com/");
  assert.equal(first("услуги"),"/services");
  assert.equal(first("хизматрасонихо"),"/services");
  assert.equal(first("фармоишхо"),"orders.html");
});
test("one-edit fallback supports EN RU TG without displacing exact results",()=>{
  assert.equal(first("studoi"),"https://studio.veyrost.com/");
  assert.equal(first("услгуи"),"/services");
  assert.equal(first("хизматрасонхо"),"/services");
  assert.equal(first("studio"),"https://studio.veyrost.com/");
});
test("unrelated and short queries do not trigger broad fuzzy results",()=>{
  assert.deepEqual(search(records,"zzzzzzzzzz"),[]);
  assert.deepEqual(search([{title:"cat",path:"cat",keywords:""}],"bat"),[]);
});
test("search results preserve safe Studio and localized service routes",()=>{
  const base=new URL("https://veyrost.com/");
  assert.equal(searchDestination(first("studoi"),"tg",base),"https://studio.veyrost.com/");
  assert.equal(searchDestination(first("услгуи"),"ru",base),"https://veyrost.com/services-ru");
  assert.equal(searchDestination("https://example.com/","en",base),null);
});


test("multilingual privacy requests reach the policy explaining export and deletion limitations",()=>{
  for (const q of ["delete account","download personal data","retention consent","удалить аккаунт","экспорт данных","хранение данных","ҳазфи ҳисоб","содироти маълумот","нигоҳдории маълумот"]) {
    assert.equal(first(q),"/privacy",q);
  }
});
test("multilingual customer navigation resolves real first-party destinations",()=>{
  const cases=[["submit brief","/brief"],["оформить заказ","/brief"],["дархости нав","/brief"],["track order","orders.html"],["статус заказа","orders.html"],["ҳолати фармоиш","orders.html"],["reset password","account.html"],["сброс пароля","account.html"],["барқарор парол","account.html"],["write code","https://studio.veyrost.com/"],["писать код","https://studio.veyrost.com/"],["навиштани код","https://studio.veyrost.com/"]];
  for(const [q,path] of cases)assert.equal(first(q),path,q);
});
test("all index paths resolve only to the portal or exact Studio origin",()=>{
  const base=new URL("https://veyrost.com/");
  for(const r of records)for(const lang of ["en","ru","tg"]){
    const url=searchDestination(r.path,lang,base);
    assert.ok(url,r.path);
    assert.ok(["https://veyrost.com","https://studio.veyrost.com"].includes(new URL(url).origin),url);
  }
});

test("research, open-source help and founder navigate to the active language",()=>{
  const base=new URL("https://veyrost.com/");
  for(const [query,path] of [
    ["research","research"],["исследования","research"],["таҳқиқот","research"],
    ["open-source help","request-help"],["запросить помощь","request-help"],["дархости кӯмак","request-help"],
    ["founder","person"],["основатель","person"],["муассис","person"]
  ]){
    const record=search(records,query).find(r=>r.path===path+".html");
    assert.ok(record,query);
    assert.equal(searchDestination(record.path,"ru",base),base.origin+"/"+path+"-ru");
    assert.equal(searchDestination(record.path,"tg",base),base.origin+"/"+path+"-tg");
    assert.equal(searchDestination(record.path,"tj",base),base.origin+"/"+path+"-tg");
    assert.equal(searchDestination(record.path,"en",base),base.origin+"/"+path);
  }
});
test("localized portal families have one index record and no duplicate destinations",()=>{
  const base=new URL("https://veyrost.com/");
  for(const path of ["research","request-help","person"]){
    assert.equal(records.filter(r=>[path+".html",path+"-ru.html",path+"-tg.html"].includes(r.path)).length,1,path);
  }
  for(const lang of ["en","ru","tg","tj"]){
    const urls=records.map(r=>searchDestination(r.path,lang,base));
    assert.equal(new Set(urls).size,urls.length,lang);
  }
});

test("five verified project profiles are directly discoverable",()=>{
  const queries=[
    ["/projects/shahrvand",["SHAHRVAND","Шахрванд","шаҳрванд"]],
    ["/projects/bozorcha",["Bozorcha","маркетплейс","бозори онлайн"]],
    ["/projects/aura",["AURA","компьютерное зрение","ҳаракат даст"]],
    ["/projects/skillguard",["SkillGuard","статический анализ навыков","таҳлили статикӣ"]],
    ["/projects/veyrost-devkit",["VEYROST-DEVKIT","качество репозиторий","сифат репозиторий"]]
  ];
  for(const [path,terms] of queries)for(const query of terms){
    const match=search(records,query).find(r=>r.path===path);
    assert.ok(match,query);
    for(const lang of ["en","ru","tg","tj"])assert.equal(searchDestination(match.path,lang,new URL("https://veyrost.com/")),"https://veyrost.com"+path);
  }
});
test("four research families display published titles in the selected language",()=>{
  const families=[
    ["chain-of-contradiction-prompt-technique-en","cepochka-protivorechiy-prompt-tehnika-ru","chain-of-contradiction-prompt-technique-tg",["chain of contradiction","цепочка противоречий","занҷири зиддият"]],
    ["counterfactual-adversarial-self-critique-prompt-en","kontrfakticheskaya-sostyazatelnaya-samokritika-pro-ru","counterfactual-adversarial-self-critique-prompt-tg",["counterfactual adversarial","контрфактическая состязательная","худтанқиди рақобатии"]],
    ["devils-advocate-prompt-ai-self-critique-en","prompt-advokat-dyavola-samokritika-ii-ru","devils-advocate-prompt-ai-self-critique-tg",["advocate prompt","адвокат дьявола","адвокати шайтон"]],
    ["three-phase-verification-prompt-en","trehfaznaya-verifikaciya-prompt-ru","three-phase-verification-prompt-tg",["three phase verification","трёхфазная верификация","санҷиши се марҳила"]]
  ];
  assert.equal(records.filter(r=>r.path.startsWith("posts/")).length,4);
  for(const [en,ru,tg,queries] of families){
    const record=records.find(r=>r.path==="posts/"+en+".html");
    assert.ok(record,en);
    for(const [i,lang] of ["en","ru","tg"].entries()){
      assert.ok(search(records,queries[i]).includes(record),queries[i]);
      assert.equal(searchDestination(record.path,lang,new URL("https://veyrost.com/")),"https://veyrost.com/posts/"+[en,ru,tg][i]);
      assert.ok(searchTitle(record,lang).includes(" "),lang);
    }
  }
});
test("every sitemap URL is reachable from the local index in at least one language",()=>{
  const origin="https://veyrost.com";
  const sitemap=readFileSync(new URL("../sitemap.xml",import.meta.url),"utf8");
  const urls=[...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(m=>m[1]);
  assert.ok(urls.length>=40);
  const reachable=new Set(records.flatMap(r=>["en","ru","tg"].map(lang=>searchDestination(r.path,lang,new URL(origin)))));
  for(const url of urls)assert.ok(reachable.has(url),"Missing sitemap URL: "+url);
  for(const url of reachable){
    const parsed=new URL(url);
    if(parsed.origin==="https://studio.veyrost.com"){assert.equal(parsed.pathname,"/");continue;}
    assert.equal(parsed.origin,origin);
    assert.ok(storagePaths.has(parsed.pathname),"Unknown Worker route: "+parsed.pathname);
    assert.ok(!parsed.pathname.endsWith(".html"),"Noncanonical: "+parsed.pathname);
    assert.notEqual(parsed.pathname,"/moderator");
  }
});
test("search engine bounds input and rejects malformed routes and base URLs",()=>{
  assert.deepEqual(search(records,"a".repeat(161)),[]);
  assert.deepEqual(search(records," ".repeat(161)),[]);
  assert.ok(search(records,"studio").length);
  for(const path of ["foo\n"," foo","//example.com","../account","/a?x=1","/a#x","/a%2fb","javascript:alert(1)"])assert.equal(safePath(path),false,path);
  for(const base of ["file:///tmp/site/","https://user:pass@example.com/","invalid"])assert.equal(searchDestination("index.html","en",base),null,base);
  assert.equal(searchDestination("index.html","en",new URL("https://veyrost.com/assets/")),"https://veyrost.com/");
  assert.equal(searchDestination("orders.html","en",new URL("https://veyrost.com/")),"https://veyrost.com/orders");
});

test("every published search destination has a bounded localized editorial description",()=>{for(const row of records){const values=["en","ru","tg"].map(lang=>searchDescription(row,lang));assert.ok(values.every(v=>v.length>=10&&v.length<=180),row.path);assert.equal(new Set(values).size,3,row.path);assert.equal(searchDescription(row,"tj"),values[2]);assert.equal(searchDescription(row,"__proto__"),values[0]);assert.doesNotMatch(values.join(" "),/[<>]/);}assert.equal(searchDescription({description:"bad"},"en"),"");assert.equal(searchDescription(null,"en"),"");});
