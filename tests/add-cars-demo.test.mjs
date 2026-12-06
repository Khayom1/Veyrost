import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
const html=readFileSync(new URL("../add-cars/index.html",import.meta.url),"utf8");
const js=html.match(/<script>([\s\S]*?)<\/script>/)[1];
test("Add Cars inline JavaScript compiles and IDs are unique",()=>{
 assert.doesNotThrow(()=>new vm.Script(js));
 const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(x=>x[1]);assert.equal(new Set(ids).size,ids.length);
 assert.match(html,/connect-src 'none'/);assert.match(html,/noindex,nofollow/);
});
test("catalog filters and sorting operate on real demo data",()=>{
 const fields=Object.fromEntries(["search","make","city","year","min","max","sort"].map(x=>[x,{value:""}]));
 const ctx=vm.createContext({document:{getElementById:id=>fields[id]},localStorage:{getItem:()=>null},Intl});
 const prefix=js.slice(0,js.indexOf('function showDetail('));
 new vm.Script(prefix).runInContext(ctx);
 assert.equal(vm.runInContext("filtered().length",ctx),6);
 fields.search.value="camry";assert.equal(vm.runInContext("filtered().length",ctx),1);
 fields.search.value="";fields.max.value="100000";assert.equal(vm.runInContext("filtered().length",ctx),1);
 fields.max.value="";fields.sort.value="low";assert.equal(vm.runInContext("filtered()[0].price",ctx),79000);
 fields.sort.value="high";assert.equal(vm.runInContext("filtered()[0].price",ctx),259000);
 fields.city.value="Душанбе";assert.equal(vm.runInContext("filtered().length",ctx),2);
});
