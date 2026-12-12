import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { briefImportDecision, canApplyServiceSelection, canChangeServiceSelection, clearStoredBrief } from "../assets/order-intake-brief.mjs";
import { formatPortableBrief } from "../assets/project-brief-export.mjs";
const services=["website","web_app","mobile_app","telegram_bot","automation_ai","design","audit","other"];
const draft={service:"design", title:"A design", details:"Review existing screens and navigation."};
const empty={service:"",title:"",details:""};
test("prepared brief import accepts empty or matching service but never overwrites customer input",()=>{
  assert.equal(briefImportDecision(draft,empty,services),"ready");
  assert.equal(briefImportDecision(draft,{...empty,service:"design"},services),"ready");
  for(const fields of [{...empty,service:"website"},{...empty,title:"Existing title"},{...empty,details:"Existing description"},{...empty,details:" "}]) assert.equal(briefImportDecision(draft,fields,services),"existing");
  assert.equal(briefImportDecision(null,empty,services),"expired");
  assert.equal(briefImportDecision({...draft,service:"invalid"},empty,services),"unavailable");
});
test("stored selection can only initialize empty fields; deliberate category changes require no written draft",()=>{
  for(const service of services) assert.equal(canApplyServiceSelection(service,empty,services),true);
  for(const invalid of [null,"","invalid","<script>"]) assert.equal(canApplyServiceSelection(invalid,empty,services),false);
  for(const fields of [{...empty,service:"website"},{...empty,title:"A"},{...empty,details:"B"}]) assert.equal(canApplyServiceSelection("design",fields,services),false);
  assert.equal(canChangeServiceSelection("design",{...empty,service:"website"},services),true);
  assert.equal(canChangeServiceSelection("design",{...empty,details:"Existing"},services),false);
  assert.equal(canChangeServiceSelection("unknown",empty,services),false);
});
test("storage failures do not throw or report successful discard",()=>{
  assert.equal(clearStoredBrief(()=>{throw new Error("blocked")},()=>true),false);
  assert.equal(clearStoredBrief(()=>({}),()=>{throw new Error("blocked")}),false);
  assert.equal(clearStoredBrief(()=>({}),()=>false),false);
  assert.equal(clearStoredBrief(()=>({}),()=>true),true);
});
test("partial text backups preserve localized title, service and literal user text",()=>{
  const labels={title:"Номи лоиҳа",service:"Хизмат"};
  assert.equal(formatPortableBrief({title:"  ",service:"Сомона",details:"Scope: small",fields:[""," "]},labels),null);
  assert.equal(formatPortableBrief({title:"  Лоиҳа ",service:" Сомона ",details:"<example>\nМатн",fields:[]},labels),"Номи лоиҳа: Лоиҳа\n\nХизмат: Сомона\n\n<example>\nМатн");
  assert.equal(formatPortableBrief({title:"",service:"Сомона",details:"Матн",fields:["Матн"]},labels),"Хизмат: Сомона\n\nМатн");
});
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("three brief locales expose keyboard skip, local backup and no order handoff",()=>{
  for(const suffix of ["","-ru","-tg"]){
    const h=read("brief"+suffix+".html");
    assert.match(h,/class="vr-skip-link" href="#main-content"/);
    assert.match(h,/id="main-content" class="page brief-page" tabindex="-1"/);
    assert.match(h,/type="button" id="brief-download"/);
    assert.match(h,/data-empty="[^"]+" data-download="[^"]+"/);
    assert.match(h,/<noscript>[\s\S]*?href="\/help(?:-ru|-tg)?#[^"]+"[\s\S]*?<\/noscript>/);
    assert.doesNotMatch(h,/href="\/orders#order-form"/);
    assert.match(h,/data-ready="[^"]+"/);
  }
  const page=read("assets/project-brief-page.mjs");
  assert.match(page,/new Blob\(\[text\], \{type: "text\/plain;charset=utf-8"\}\)/);
  assert.match(page,/link\.download = "veyrost-project-brief\.txt"/);
  assert.match(page,/URL\.revokeObjectURL\(url\)/);
  assert.match(page,/const draft = getBrief\(\);/);
  assert.doesNotMatch(page,/saveProjectBrief|sessionStorage|localStorage/);
  const submit=page.match(/form\.addEventListener\("submit", event => \{([\s\S]*?)\n\}\);/)?.[1];
  assert.ok(submit);
  assert.match(submit,/event\.preventDefault\(\)/);
  assert.match(submit,/notice\.dataset\.ready/);
  assert.doesNotMatch(submit,/location\b|fetch\b|\.submit\(|\.requestSubmit\(/);
  // Locale changes are still legitimate navigation; the draft itself stays local.
  assert.match(page,/location\.assign\(url\.href\)/);
});
test("order import and discard retain authorization guard and explicit customer action",()=>{
  const h=read("orders.html");
  assert.match(h,/type="button" id="brief-discard-button"/);
  assert.match(h,/briefImportDecision\(draft,intakeFields\(\),intakeServiceOptions\(\)\)/);
  assert.match(h,/if\(\$\("#order"\)\.hidden\|\|customerSession\.pending\(\)\|\|!window\.confirm\(c\.confirm\)\)return/);
  assert.match(h,/if\(!clearPreparedBrief\(\)\)\{notice\.textContent=c\.unavailable;return;\}/);
  assert.match(h,/sessionStorage\.removeItem\("veyrost-order-service"\);if\(canApplyServiceSelection/);
  assert.match(h,/if\(!user\)\{try\{sessionStorage\.setItem\("veyrost-order-service",v\)/);
});
