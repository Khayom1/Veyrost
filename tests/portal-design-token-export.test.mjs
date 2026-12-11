import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {exportColors} from "../scripts/export-portal-design-tokens.mjs";
const css=readFileSync(new URL("../assets/veyrost-portal-ui.css",import.meta.url),"utf8");
const result=exportColors(css);
for(const theme of ["dark","light"]){
 test(theme+" token export has 16 sRGB roles",()=>{
  assert.equal(result[theme].$type,"color");
  assert.equal(Object.keys(result[theme]).length,17);
  for(const [key,token] of Object.entries(result[theme])){
   if(key==="$type")continue;
   const v=token.$value;
   assert.equal(v.colorSpace,"srgb");assert.equal(v.components.length,3);
   assert.ok(v.components.every(n=>Number.isFinite(n)&&n>=0&&n<=1));
   assert.equal(v.alpha,1);assert.equal("#"+v.components.map(n=>Math.round(n*255).toString(16).padStart(2,"0")).join(""),v.hex);
  }
 });
}
test("missing or duplicate token is rejected",()=>{
 assert.throws(()=>exportColors(css.replace("--vds-error:#ffb4bc;","")),/Incomplete/);
 assert.throws(()=>exportColors(css.replace("--vds-error:#ffb4bc;","--vds-error:#ffb4bc;--vds-error:#ffb4bc;")),/Duplicate/);
});
test("export is deterministic",()=>assert.deepEqual(exportColors(css),result));
