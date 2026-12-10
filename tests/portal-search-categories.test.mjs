import test from "node:test";
import assert from "node:assert/strict";
import {SEARCH_CATEGORIES,search,searchInCategory,searchSuggestions,searchTitle,searchDestination} from "../assets/platform-core.mjs";
import records from "../assets/platform-index.mjs";
import {storagePaths} from "../hosting/portal-routes.mjs";

test("every index record belongs to exactly one explicit category, with no missing or duplicate results",()=>{
 assert.deepEqual(SEARCH_CATEGORIES,["all","services","projects","account","company","research"]);
 const all=SEARCH_CATEGORIES.slice(1).flatMap(c=>searchInCategory(records,"",c));
 assert.equal(all.length,records.length);
 assert.equal(new Set(all.map(r=>r.path)).size,records.length);
 for(const category of SEARCH_CATEGORIES.slice(1)){
  const group=searchInCategory(records,"",category);
  assert.ok(group.length,category);assert.ok(group.every(r=>r.category===category));
 }
 assert.deepEqual(searchInCategory(records,"","__proto__"),[]);
 assert.deepEqual(searchInCategory(records,"","invalid"),[]);
 assert.deepEqual(searchInCategory(records,"",null),[]);
});

test("category filtering preserves exact and bounded fuzzy relevance in three languages",()=>{
 const cases=[["services","services","/services"],["services","услгуи","/services"],["services","хизматрасонхо","/services"],
 ["projects","skillguard","/projects/skillguard"],["projects","список покупок","/projects/shahrvand"],["projects","рӯйхати харид","/projects/shahrvand"],
 ["account","reset password","account.html"],["account","сброс пароля","account.html"],["account","барқарор парол","account.html"],
 ["company","founder","person.html"],["research","three phase verification","posts/three-phase-verification-prompt-en.html"]];
 for(const [category,q,path] of cases)assert.equal(searchInCategory(records,q,category)[0]?.path,path,category+": "+q);
 for(const q of ["services","услгуи","хизматрасонхо"])assert.deepEqual(searchInCategory(records,q,"projects"),[],q);
 const sample=[{path:"fixture",title:"password recovery",keywords:"",category:"account"}];
 assert.equal(search(sample,"passwrod recovery").length,1);assert.deepEqual(search(sample,"passwrod recovrey"),[]);
});

test("suggestions only complete published titles in the selected language, never arbitrary input",()=>{
 const cases=[["serv","en","Services"],["услу","ru","Услуги"],["хизмат","tg","Хизматрасониҳо"],["хизмат","tj","Хизматрасониҳо"]];
 for(const [q,lang,title] of cases){
  const matches=searchSuggestions(records,q,lang,"services");
  assert.ok(matches.includes(title),q);assert.ok(matches.length<=4);
  assert.ok(matches.every(t=>records.some(r=>r.category==="services"&&searchTitle(r,lang)===t)));
 }
 assert.deepEqual(searchSuggestions(records,"services","en","projects"),[]);
 for(const q of ["","a","?!","x".repeat(161),"<script>alert(1)</script>","veyrost-unknown-private-marker-9qq"])assert.deepEqual(searchSuggestions(records,q,"en"),[],q);
 assert.ok(!searchSuggestions(records,"Services","en").includes("Services"));
});

test("nested index route canonicalizes without redirect and all category records stay on allowed routes",()=>{
 const base=new URL("https://veyrost.com/");
 assert.equal(searchDestination("add-cars/index.html","en",base),"https://veyrost.com/add-cars/");
 assert.ok(storagePaths.has("/add-cars/"));
 for(const category of SEARCH_CATEGORIES.slice(1))for(const r of searchInCategory(records,"",category)){
  const url=new URL(searchDestination(r.path,"tg",base));
  assert.ok(url.origin==="https://studio.veyrost.com"||url.origin===base.origin&&storagePaths.has(url.pathname),r.path);
 }
});
