import test from "node:test";
import assert from "node:assert/strict";
import { search, searchDestination } from "../assets/platform-core.mjs";
import records from "../assets/platform-index.mjs";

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
    assert.equal(searchDestination(record.path,"en",base),base.origin+"/"+path+".html");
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
