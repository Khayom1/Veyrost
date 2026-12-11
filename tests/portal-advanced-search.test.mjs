import test from "node:test";
import assert from "node:assert/strict";
import {prepareSearchRecords,advancedSearch,correctedTitle,searchDetailed,searchSuggestions,searchPresentation,ACCOUNT_TOOL_PATHS} from "../assets/platform-core.mjs";
import records from "../assets/platform-index.mjs";

test("phrase matching distinguishes contiguous words from independent terms and respects languages",()=>{
 const fixture=[
 {path:"/first",category:"services",title:"Password recovery · Восстановление пароля · Барқарор парол",keywords:"reset account"},
 {path:"/second",category:"services",title:"Password and recovery · Пароль и восстановление · Парол ва барқарор",keywords:"reset personal account"},
 {path:"/third",category:"company",title:"Account guide",keywords:"password recovery"}];
 for(const q of ["password recovery","восстановление пароля","барқарор парол"]){
  const r=advancedSearch(fixture,q,{mode:"phrase",category:"services"});
  assert.equal(r.mode,"phrase",q);assert.deepEqual(r.results.map(x=>x.path),["/first"],q);
 }
 assert.deepEqual(advancedSearch(fixture,"reset account",{mode:"phrase"}).results.map(x=>x.path),["/first"]);
 assert.equal(advancedSearch(fixture,"passwrod recovery",{mode:"phrase"}).mode,"none");
 assert.equal(advancedSearch(fixture,"password recovery",{mode:"all-words"}).results.length,3);
});
test("public scope excludes account tools but preserves policies and category intersection",()=>{
 const all=advancedSearch(records,"").results;
 const publicOnly=advancedSearch(records,"",{scope:"public"}).results;
 assert.deepEqual(publicOnly,all.filter(r=>!ACCOUNT_TOOL_PATHS.includes(r.path)));
 assert.ok(publicOnly.some(r=>r.path==="/privacy"));
 assert.ok(publicOnly.some(r=>r.path==="/terms"));
 assert.ok(publicOnly.some(r=>r.path==="https://studio.veyrost.com/"));
 const scoped=advancedSearch(records,"",{scope:"public",category:"account"});
 assert.ok(scoped.results.length);assert.ok(scoped.results.every(r=>r.category==="account"&&!ACCOUNT_TOOL_PATHS.includes(r.path)));
 for(const opts of [{mode:"__proto__"},{scope:"invalid"},{category:"invalid"}])assert.deepEqual(advancedSearch(records,"",opts),{results:[],mode:"none"});
 assert.deepEqual(advancedSearch(records,"?".repeat(161),{mode:"phrase"}),{results:[],mode:"none"});
});
test("a literal title phrase breaks ties without bypassing literal-first ranking",()=>{
 const fixture=[{path:"/a",title:"Recovery password",keywords:"",category:"account"},{path:"/b",title:"Password recovery",keywords:"",category:"account"}];
 assert.equal(searchDetailed(fixture,"password recovery").results[0].path,"/b");
 assert.equal(searchDetailed(fixture,"recovery password").results[0].path,"/a");
});
test("one-edit correction offers only a unique localized published title",()=>{
 const f=[{path:"/a",title:"Services · Услуги · Хизматрасониҳо",keywords:"",category:"services"},{path:"/b",title:"Other",keywords:"services",category:"services"}];
 for(const [q,lang,t] of [["servcies","en","Services"],["услгуи","ru","Услуги"],["хизматрасонхо","tg","Хизматрасониҳо"]])assert.equal(correctedTitle(f,q,lang),t,q);
 assert.equal(correctedTitle(f,"services","en"),null);
 assert.equal(correctedTitle(f,"servcies","en",{mode:"phrase"}),null);
 assert.equal(correctedTitle(f,"servcies","en",{category:"projects"}),null);
 assert.equal(correctedTitle(f,"private-token-123456","en"),null);
 const ambiguous=[{path:"/a",title:"Test",keywords:"",category:"services"},{path:"/b",title:"Text",keywords:"",category:"services"}];
 assert.equal(correctedTitle(ambiguous,"tezt","en"),null);
});


test("exact route lookup recognizes first-party nested index aliases without changing destinations",()=>{
 const fixture=[{path:"add-cars/index.html",title:"Catalog",keywords:"",category:"projects"},...records];
 for(const query of ["/add-cars","/add-cars/","/add-cars/index.html","https://www.veyrost.com/add-cars/"]){
  const result=searchDetailed(fixture,query);
  assert.equal(result.mode,"route",query);
  assert.deepEqual(result.results.map(x=>x.path),["add-cars/index.html"],query);
 }
 for(const query of ["/","/index.html","https://veyrost.com/","https://studio.veyrost.com/","/help-tg/"]){
  assert.equal(searchDetailed(fixture,query).mode,"route",query);
 }
 for(const query of ["//veyrost.com/add-cars/","https://example.invalid/add-cars/","/add-cars/?q=x","/add-cars/#x","/add-cars/../"]){
  assert.equal(searchDetailed(fixture,query).mode,"none",query);
 }
});

test("public search scope excludes all local account-tool aliases, including moderator, but keeps public Studio",()=>{
 const hidden=["/account","/account.html","/orders/","dashboard","/moderator.html","moderator.html","/studio","/STUDIO.html"];
 const fixture=[...hidden.map(path=>({path,title:"Private tools",keywords:"fixture",category:"account"})),...records];
 const result=advancedSearch(fixture,"",{scope:"public"}).results;
 for(const path of hidden)assert.ok(!result.some(x=>x.path===path),path);
 assert.ok(result.some(x=>x.path==="https://studio.veyrost.com/"));
 assert.ok(result.some(x=>x.path==="/privacy"));
 assert.deepEqual(advancedSearch(fixture,"/moderator.html",{scope:"public"}).results,[]);
});

test("one ranked presentation preserves scoped results, localized suggestions and correction",()=>{
 for(const language of ["en","ru","tg","tj"])for(const query of ["","?!","serv","servcies","услу","услгуи","хизмат","хизматрасонхо","/help-tg","https://example.invalid/","x".repeat(161)])for(const options of [{},{category:"services"},{scope:"public"},{mode:"phrase"},{category:"invalid"}]){
  const actual=searchPresentation(records,query,language,options),expected=advancedSearch(records,query,options);assert.deepEqual(actual.results,expected.results);assert.equal(actual.mode,expected.mode);assert.equal(actual.correction,correctedTitle(records,query,language,options));
  const eligible=advancedSearch(records,"",options).results;const suggestions=options.mode==="phrase"?[]:searchSuggestions(eligible,query,language,options.category??"all");if(actual.correction&&!suggestions.includes(actual.correction))suggestions.unshift(actual.correction);assert.deepEqual(actual.suggestions,suggestions,JSON.stringify({language,query,options}));
 }
});

test("prepared search index preserves full ranking and isolates mutable source metadata",()=>{
 const prepared=prepareSearchRecords(records);
 assert.ok(Object.isFrozen(prepared));assert.ok(prepared.every(Object.isFrozen));
 for(const q of ["","?","services","order","ordr","закащ","фармош","новый заказ","хизматрасонӣ","privacy","how do i reset my password","not password","/help","unknown-9876"])for(const mode of ["all-words","phrase"])for(const scope of ["all","public"])for(const category of ["all","services","account"]){
  const options={mode,scope,category};
  assert.deepEqual(advancedSearch(prepared,q,options),advancedSearch(records,q,options));
 }
 const source=[{path:"/first",title:"Order",titleAliases:["request"],keywords:"service",category:"services"}];
 const snapshot=prepareSearchRecords(source);
 source[0].titleAliases[0]="mutated";source[0].title="Different";
 assert.ok(Object.isFrozen(snapshot[0].titleAliases));
 assert.equal(searchDetailed(snapshot,"request").results[0]?.path,"/first");
 assert.equal(searchDetailed(snapshot,"mutated").results.length,0);
 assert.equal(searchDetailed(source,"mutated").results[0]?.path,"/first");
});
test("editorial aliases offer only an unambiguous published localized correction",()=>{
 for(const [query,lang,title] of [["ordr","en","Orders"],["закащ","ru","Заказы"],["фармош","tg","Фармоишҳо"]])assert.equal(correctedTitle(records,query,lang),title);
 const fixture=[{path:"/one",title:"One",titleAliases:["test"],category:"services"},{path:"/two",title:"Two",titleAliases:["text"],category:"services"}];
 assert.equal(correctedTitle(fixture,"tezt","en"),null);
});
