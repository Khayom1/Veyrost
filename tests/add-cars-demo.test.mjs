import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
const html=readFileSync(new URL("../add-cars/demo.html",import.meta.url),"utf8");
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

test("shared catalog frontend and permissions",()=>{
 const page=readFileSync(new URL("../add-cars/index.html",import.meta.url),"utf8");
 const sql=readFileSync(new URL("../supabase/migrations/20261206055304_add_cars_shared_catalog.sql",import.meta.url),"utf8");
 assert.match(page,/supabase\.from\("add_cars_listings"\)/);
 assert.match(page,/\.eq\("status","approved"\)/);
 assert.match(page,/supabase\.rpc\("add_cars_moderation_decide"/);
 assert.match(page,/function preparePhoto/);
 assert.match(sql,/enable row level security/);
 assert.match(sql,/status='approved' and not sold/);
 assert.match(sql,/seller_id=\(select auth\.uid\(\)\)/);
 assert.match(sql,/new\.status:='pending'/);
});

test("personal listing lookup does not expose seller IDs",()=>{const page=readFileSync(new URL("../add-cars/index.html",import.meta.url),"utf8");assert.match(page,/rpc\("add_cars_my_listings"\)/);assert.doesNotMatch(page,/\.eq\("seller_id"/);});

test("legacy ADDCARS navigates to the fixed new origin before loading the app",()=>{
 const page=readFileSync(new URL("../add-cars/index.html",import.meta.url),"utf8");
 const script=page.match(/<script id="addcars-domain-migration">([\s\S]*?)<\/script>/)[1];
 const run=(hostname,search="",hash="")=>{const calls=[];new vm.Script(script).runInNewContext({URL,URLSearchParams,location:{hostname,search,hash,replace:url=>calls.push(url)}});return calls;};
 assert.deepEqual(run("veyrost.is-a.dev","?lang=tg","#catalog"),["https://veyrost.com/add-cars/?lang=tg#catalog"]);
 assert.deepEqual(run("veyrost.is-a.dev","?next=https://example.invalid&code=fixture","#access_token=fixture"),["https://veyrost.com/add-cars/"]);
 assert.deepEqual(run("veyrost.com"),[]);
 assert.deepEqual(run("preview.workers.dev"),[]);
});
