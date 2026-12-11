import test from "node:test";
import assert from "node:assert/strict";
import {searchDetailed,searchCategoryDetailed,search,searchDestination} from "../assets/platform-core.mjs";
import records from "../assets/platform-index.mjs";
const base=new URL("https://veyrost.com/");
test("questions across EN/RU/TG resolve to real portal routes without external inference",()=>{
 const cases=[
 ["how do i reset my password","account.html","en"],["как можно восстановить доступ","/help","ru"],["чӣ тавр барқарор парол","account.html","tg"],
 ["how can i write code","https://studio.veyrost.com/","en"],["как писать код","https://studio.veyrost.com/","ru"],["чӣ тавр навиштани код","https://studio.veyrost.com/","tg"],
 ["where can i track my order","orders.html","en"],["где статус заказа","orders.html","ru"],["куҷо ҳолати фармоиш","orders.html","tg"],
 ["how can i download personal data","/privacy","en"],["как экспорт данных","/privacy","ru"],["чӣ тавр содироти маълумот","/privacy","tg"],
 ["how do i create website","/services","en"],["как заказать сайт","/services","ru"],["чӣ тавр сохтани сомона","/services","tg"],
 ["what is service reachability","/status","en"],["где доступность сервисов","/status","ru"],["куҷо дастрасии хизматрасониҳо","/status","tg"]
 ];
 for(const [query,path,lang] of cases){
  const r=searchDetailed(records,query);
  assert.equal(r.results[0]?.path,path,query);
  assert.ok(["exact","normalized"].includes(r.mode),query);
  assert.ok(searchDestination(path,lang,base),query);
 }
});
test("literal match wins, corrections are disclosed, category and unknown input stay bounded",()=>{
 const sample=[{title:"Password recovery",keywords:"reset password",path:"account.html",category:"account"}];
 assert.equal(searchDetailed(sample,"password recovery").mode,"exact");
 assert.equal(searchDetailed(sample,"how do i reset my password").mode,"normalized");
 assert.equal(searchDetailed(sample,"passwrod recovery").mode,"typo");
 assert.equal(searchDetailed(sample,"passwrod recovrey").mode,"none");
 assert.equal(searchDetailed(sample,"not password").mode,"none");
 assert.equal(searchDetailed(sample,"?!").mode,"none");
 assert.equal(searchDetailed(sample,"").mode,"browse");
 assert.equal(searchDetailed(sample,"x".repeat(161)).mode,"none");
 assert.deepEqual(searchCategoryDetailed(sample,"password","projects"),{results:[],mode:"none"});
 assert.deepEqual(search(sample,"how do i reset password"),sample);
});