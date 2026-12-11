import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const read=path=>readFile(new URL("../"+path,import.meta.url),"utf8");
const sourcePaths=[
 "hosting/portal-worker.mjs","studio/ide-worker.mjs","studio/public-github.mjs",
 "studio/supabase-integration.mjs","studio/marketplace-webhook.mjs",
 "supabase/functions/veyrost-auth/auth-core.ts","supabase/functions/veyrost-proxy/proxy-core.ts",
 "scripts/supabase-release-check.mjs"
];
test("environment inventory covers runtime names and exposes no configured secrets",async()=>{
 const template=await read(".env.example");
 const pairs=template.split("\n").filter(line=>line&&!line.startsWith("#")).map(line=>{
  const match=/^([A-Z][A-Z0-9_]*)=(.*)$/.exec(line);assert.ok(match,line);return [match[1],match[2]];
 });
 const values=new Map(pairs);
 assert.equal(values.size,pairs.length);
 const providerBindings=new Set(["ASSETS","STUDIO_MARKETPLACE_DB"]);
 for(const path of sourcePaths){
  const source=await read(path);
  for(const match of source.matchAll(/(?:\b(?:env|e)\??\.([A-Z][A-Z0-9_]+)|\.get\(["']([A-Z][A-Z0-9_]+)["']\)|process\.env\.([A-Z][A-Z0-9_]+))/g)){
   const name=match.slice(1).find(Boolean);
   if(providerBindings.has(name))assert.ok(template.includes("# "+name+" —"),name);
   else assert.ok(values.has(name),path+": "+name);
  }
 }
 assert.equal(values.get("VEYROST_ALLOWED_ORIGINS"),"https://veyrost.com");
 assert.equal(values.get("STUDIO_SB_SCOPED_ACCESS"),"disabled");
 for(const [name,value] of values){
  if(!["VEYROST_ALLOWED_ORIGINS","STUDIO_SB_SCOPED_ACCESS"].includes(name))assert.equal(value,"",name);
 }
 assert.ok(values.has("SUPABASE_ACCESS_TOKEN"));
 assert.equal(values.has("SUPABASE_SERVICE_ROLE_KEY"),false);
});
test("local Cloudflare and dotenv credentials remain excluded from Git and the portal artifact",async()=>{
 const ignore=await read(".gitignore"),inventory=await read("hosting/portal-assets.mjs");
 for(const line of [".env",".env.*","!.env.example",".dev.vars",".dev.vars.*"])assert.ok(ignore.split("\n").includes(line),line);
 assert.doesNotMatch(inventory,/["']\.(?:env|dev\.vars)/);
});
