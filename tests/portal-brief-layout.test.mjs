import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
test("all three brief documents reserve form geometry and keep controls disabled until initialization",()=>{
 for(const suffix of ["","-ru","-tg"]){
  const html=readFileSync("brief"+suffix+".html","utf8");
  const form=html.match(/<form id="brief-form"[^>]*>[\s\S]*?<\/form>/)?.[0];assert.ok(form);
  assert.doesNotMatch(form.match(/^<form[^>]+>/)[0],/\bhidden\b/);
  const controls=[...form.matchAll(/<(?:input|select|textarea|button)\b[^>]*>/g)].map(m=>m[0]);assert.ok(controls.length>=10);
  for(const tag of controls){assert.match(tag,/\bdisabled\b/);assert.match(tag,/\bdata-brief-pending\b/)}
  for(const id of ["service","scope"]){
   const hint=form.match(new RegExp('<select[^>]*id="brief-'+id+'"[^>]*>\\s*<option[^>]*data-hint="([^"]+)"'))?.[1];
   assert.ok(hint);assert.ok(form.includes('<small id="brief-'+id+'-hint">'+hint+'</small>'));
  }
  assert.match(html,/<noscript>/);
 }
 const script=readFileSync("assets/project-brief-page.mjs","utf8");
 assert.match(script,/updatePreview\(\);\s*\/\/ Reserve the complete form layout[^\n]*\nfor \(const control of form.querySelectorAll\("\[data-brief-pending\]"\)\) control.disabled = false;/);
 assert.ok(script.indexOf('form.addEventListener("submit"')<script.lastIndexOf("control.disabled = false"));
});
