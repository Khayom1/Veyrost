import test from "node:test";
import assert from "node:assert/strict";
import {collectInventory,checkAdvisories} from "../scripts/dependency-advisories.mjs";
const lock="requests==2.34.2 --hash=sha256:"+"a".repeat(64);
const sources=[
 ["assets/client.mjs",'import "https://cdn.jsdelivr.net/npm/@example/sdk@1.2.3/+esm"'],
 ["index.html",'<script src="https://unpkg.com/three@0.180.0/build/main.js"></script>'],
 ["spatial.html",'<script src="https://cdn.jsdelivr.net/npm/three@0.187.0/build/main.js"></script>'],
 [".github/workflows/site-validation.yml","npm install --ignore-scripts playwright@1.56.1 axe-core@4.14.1"]
];
const inventory=()=>collectInventory(sources,lock);
test("direct dependency inventory covers scoped packages, parallel versions, CI tools and Python lock",()=>{
 const result=inventory();assert.equal(result.issues.length,0);assert.equal(result.packages.length,6);
 assert.ok(result.packages.some(x=>x.name==="@example/sdk"&&x.version==="1.2.3"));
 assert.deepEqual(result.packages.filter(x=>x.name==="three").map(x=>x.version),["0.180.0","0.187.0"]);
 assert.ok(result.packages.some(x=>x.name==="requests"&&x.ecosystem==="PyPI"));
});
test("incomplete inventory cannot be represented as clean",async()=>{
 const i=collectInventory([...sources,["bad.js",'import "https://unpkg.com/three/latest"']],"requests>=1");
 assert.ok(i.issues.length>=2);
 const r=await checkAdvisories(i,{fetcher:async()=>{throw Error("must not call");}});
 assert.equal(r.status,"INVENTORY_INCOMPLETE");assert.equal(r.checked,0);
});
test("OSV matching follows input order and sends package identities only",async()=>{
 const i=inventory();
 const r=await checkAdvisories(i,{fetcher:async(url,options)=>{
  assert.equal(url,"https://api.osv.dev/v1/querybatch");assert.equal(options.credentials,"omit");assert.equal(options.redirect,"error");
  const {queries}=JSON.parse(options.body);assert.deepEqual(queries,i.packages.map(({ecosystem,name,version})=>({package:{ecosystem,name},version})));
  return Response.json({results:queries.map((_,n)=>n===1?{vulns:[{id:"GHSA-fixture"},{id:"GHSA-fixture"}]}:{})});
 }});
 assert.equal(r.status,"ADVISORIES_FOUND");assert.equal(r.checked,6);assert.deepEqual(r.findings[0].ids,["GHSA-fixture"]);
});
test("no matches is distinct from unavailable, malformed or paginated evidence",async()=>{
 const i=inventory();
 const clean=await checkAdvisories(i,{fetcher:async()=>Response.json({results:i.packages.map(()=>({}))})});
 assert.equal(clean.status,"NO_MATCHING_ADVISORIES");assert.equal(clean.checked,6);
 for(const fetcher of [async()=>Response.json({results:[]}),async()=>Response.json({results:i.packages.map(()=>({next_page_token:"pending"}))}),async()=>new Response("provider failure",{status:503}),async()=>{throw Error("private fixture");}]){
  const result=await checkAdvisories(i,{fetcher});assert.equal(result.status,"UNVERIFIED");assert.equal(result.checked,0);
  assert.doesNotMatch(JSON.stringify(result),/private fixture|provider failure/);
 }
});
