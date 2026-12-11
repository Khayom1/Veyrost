import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {DISPLAY_KEYS,normalizeTheme,normalizeText,readDisplay,writeDisplay,resetDisplay,applyDisplay,displayStatusMessage,isPreferenceStorageEvent,syncDisplayPreference,displayMedia,observeDisplayMedia} from "../assets/portal-display.mjs";
import {SHORTCUT_KEY,SHORTCUT_IDS,SHORTCUT_LIMIT,normalizeShortcuts,readShortcuts,updateShortcuts,persistShortcuts} from "../assets/portal-shortcuts.mjs";
import {FEEDBACK_TOPICS,FEEDBACK_MAX,createFeedbackDraft} from "../assets/portal-feedback.mjs";
import {allowedPortalAsset} from "../hosting/portal-assets.mjs";
function storage(entries=[]){
 const map=new Map(entries);return {map,getItem:key=>map.get(key)??null,setItem:(key,value)=>map.set(key,String(value)),removeItem:key=>map.delete(key)};
}
test("shared display preferences are explicit, validated and independent of session and other data",()=>{
 const s=storage([["session-fixture","keep"],["project-fixture","keep"]]);
 assert.deepEqual(readDisplay(s),{theme:"dark",text:"normal"});
 assert.equal(writeDisplay(s,"theme","light"),true);
 assert.equal(writeDisplay(s,"text","large"),true);
 assert.equal(writeDisplay(s,"session-fixture","x"),false);
 const root={dataset:{}};applyDisplay(root,readDisplay(s));assert.deepEqual(root.dataset,{platformTheme:"light",platformText:"large"});
 writeDisplay(s,"theme","system");applyDisplay(root,readDisplay(s),true);assert.equal(root.dataset.platformTheme,"light");applyDisplay(root,readDisplay(s),false);assert.equal(root.dataset.platformTheme,"dark");
 assert.equal(normalizeTheme("__proto__"),"dark");assert.equal(normalizeText("5000"),"normal");
 assert.equal(resetDisplay(s),true);assert.deepEqual([...s.map.entries()],[["session-fixture","keep"],["project-fixture","keep"]]);
 assert.deepEqual(readDisplay(null),{theme:"dark",text:"normal"});assert.equal(writeDisplay(null,"theme","light"),false);assert.equal(resetDisplay(null),false);
 assert.equal(DISPLAY_KEYS.length,2);
});
test("all nine standalone localized guides expose functional display settings and release-owned script",()=>{
 for(const root of ["help","brief","status"])for(const suffix of ["","-ru","-tg"]){
  const h=readFileSync(root+suffix+".html","utf8");
  for(const marker of ['data-public-display','data-display-theme disabled','data-display-size disabled','data-display-motion disabled','data-display-reset disabled','data-display-state role="status"','src="/assets/portal-display.mjs"'])assert.ok(h.includes(marker),root+suffix+":"+marker);
 }
 assert.ok(allowedPortalAsset("/assets/portal-display.mjs"));
});
test("opt-in shortcuts are bounded, reject arbitrary URLs, preserve order and clear only their own key",()=>{
 const s=storage([["session-fixture","keep"],[SHORTCUT_KEY,'["studio","studio","https://example.invalid","help","__proto__","services","orders","privacy","research"]']]);
 assert.deepEqual(readShortcuts(s),["studio","help","services","orders","privacy"]);
 assert.equal(SHORTCUT_LIMIT,5);assert.equal(SHORTCUT_IDS.length,9);
 assert.deepEqual(normalizeShortcuts("studio"),[]);assert.deepEqual(updateShortcuts(["studio"],"https://example.invalid","add"),["studio"]);
 assert.deepEqual(updateShortcuts(["studio"],"help","add"),["studio","help"]);assert.deepEqual(updateShortcuts(["studio","help"],"studio","remove"),["help"]);
 assert.deepEqual(updateShortcuts(readShortcuts(s),"research","add"),readShortcuts(s));
 assert.equal(persistShortcuts(s,["services","help"]),true);assert.deepEqual(readShortcuts(s),["services","help"]);
 assert.equal(persistShortcuts(s,[]),true);assert.equal(s.map.has(SHORTCUT_KEY),false);assert.equal(s.map.get("session-fixture"),"keep");
 assert.deepEqual(readShortcuts(null),[]);assert.equal(persistShortcuts(null,["studio"]),false);
 assert.ok(allowedPortalAsset("/assets/portal-shortcuts.mjs"));
});
test("feedback draft is local text only, validates fields and localized topics, and never claims delivery",()=>{
 assert.equal(FEEDBACK_TOPICS.length,5);
 for(const lang of ["en","ru","tg"]){
  const r=createFeedbackDraft({topic:"bug",title:"Synthetic fixture",details:"Expected A\nObserved B"},lang);
  assert.equal(r.ok,true);assert.ok(r.text.includes("Synthetic fixture"));assert.ok(r.text.includes("Expected A\nObserved B"));
 }
 for(const input of [{topic:"other",title:"",details:"x"},{topic:"invalid",title:"x",details:"y"},{topic:"bug",title:"a\nb",details:"y"},{topic:"bug",title:"x".repeat(FEEDBACK_MAX.title+1),details:"y"},{topic:"bug",title:"x",details:"y".repeat(FEEDBACK_MAX.details+1)}])assert.equal(createFeedbackDraft(input).ok,false);
 for(const suffix of ["","-ru","-tg"]){
  const html=readFileSync("help"+suffix+".html","utf8");
  const section=html.match(/<section id="feedback"[\s\S]*?<\/section>/)?.[0];assert.ok(section);
  assert.doesNotMatch(section,/<form\b|type="submit"/i);
  assert.match(section,/maxlength="100"/);assert.match(section,/maxlength="1000"/);
  assert.match(section,/data-feedback-output[^>]*readonly/);assert.match(section,/data-feedback-copy type="button" disabled/);
  assert.ok(html.includes('src="/assets/portal-feedback.mjs"'));
 }
 assert.ok(allowedPortalAsset("/assets/portal-feedback.mjs"));
});
 test("display status distinguishes persistence from temporary changes in three languages",()=>{
 for(const lang of ["en","ru","tg"]){const saved=displayStatusMessage(lang,"change",true),temporary=displayStatusMessage(lang,"change",false),reset=displayStatusMessage(lang,"reset",true),failed=displayStatusMessage(lang,"reset",false);assert.equal(new Set([saved,temporary,reset,failed]).size,4);assert.ok([saved,temporary,reset,failed].every(x=>typeof x==="string"&&x.length>10));}
 assert.equal(displayStatusMessage("tj","change",false),displayStatusMessage("tg","change",false));assert.equal(displayStatusMessage("unknown","reset",false),displayStatusMessage("en","reset",false));
 assert.match(displayStatusMessage("en","change",false),/page only/);assert.match(displayStatusMessage("en","reset",false),/could not/);
 const source=readFileSync("assets/platform-ui.mjs","utf8");assert.match(source,/themeLabel\.htmlFor=theme\.id/);assert.match(source,/sizeLabel\.htmlFor=size\.id/);assert.match(source,/displayStatus\.setAttribute\("role","status"\)/);assert.match(source,/syncDisplayControls\(\);displayStatus\.textContent=displayStatusMessage\(locale\(\),"reset",ok\)/);
 });

test("feedback validation identifies the exact invalid fields and handles unknown locales safely",()=>{
 assert.deepEqual(createFeedbackDraft({topic:"bug",title:" ",details:" "}).fields,["title","details"]);
 assert.deepEqual(createFeedbackDraft({topic:"invalid",title:"a\nb",details:"x".repeat(1001)}).fields,["topic","title","details"]);
 assert.deepEqual(createFeedbackDraft({topic:"bug",title:"ok",details:" "}).fields,["details"]);
 assert.equal(createFeedbackDraft({topic:"bug",title:"ok",details:"valid"},"__proto__").ok,true);
});

test("partial storage failures, foreign storage events and legacy media preserve independent display settings",()=>{
 const s=storage([[DISPLAY_KEYS[0],"light"],[DISPLAY_KEYS[1],"large"]]);
 const current={theme:"dark",text:"normal"};
 const partial={getItem(key){if(key===DISPLAY_KEYS[0])throw Error("blocked");return "large"}};
 assert.deepEqual(readDisplay(partial),{theme:"dark",text:"large"});
 assert.deepEqual(syncDisplayPreference(s,current,DISPLAY_KEYS[0]),{theme:"light",text:"normal"});
 assert.deepEqual(syncDisplayPreference(s,current,DISPLAY_KEYS[1]),{theme:"dark",text:"large"});
 assert.deepEqual(syncDisplayPreference(partial,current,DISPLAY_KEYS[0]),current);
 assert.deepEqual(syncDisplayPreference(s,current,null),{theme:"light",text:"large"});
 assert.equal(syncDisplayPreference(s,current,"unrelated"),current);
 assert.equal(isPreferenceStorageEvent({storageArea:{}},s),false);
 assert.equal(isPreferenceStorageEvent({storageArea:s},s),true);
 assert.equal(isPreferenceStorageEvent({},null),false);
 assert.equal(displayMedia({matchMedia(){throw Error("unavailable")}}),null);
 let observed=0;observeDisplayMedia({addListener(){observed++}},()=>{});assert.equal(observed,1);
 observeDisplayMedia(null,()=>{});
 assert.equal(displayStatusMessage("__proto__","change",true),displayStatusMessage("en","change",true));
});


 test("feedback rejects control characters and over-limit raw input while preserving ordinary multiline details",()=>{
 const base={topic:"bug",title:"A valid summary",details:"Line one\nLine two"};
 assert.equal(createFeedbackDraft(base).ok,true);
 assert.deepEqual(createFeedbackDraft({...base,title:"A\u0000B"}).fields,["title"]);
 assert.deepEqual(createFeedbackDraft({...base,details:"A\u0007B"}).fields,["details"]);
 assert.deepEqual(createFeedbackDraft({...base,title:"A"+" ".repeat(100)}).fields,["title"]);
 assert.deepEqual(createFeedbackDraft({...base,details:"A"+" ".repeat(1000)}).fields,["details"]);
 assert.equal(createFeedbackDraft({...base,details:"Line one\r\nLine two\tvalue"}).ok,true);
 });

test("pinned shortcuts can be reordered without adding destinations or crossing boundaries",()=>{
 const original=["studio","services","help"];assert.deepEqual(updateShortcuts(original,"help","earlier"),["studio","help","services"]);assert.deepEqual(updateShortcuts(original,"studio","later"),["services","studio","help"]);
 for(const [id,action] of [["studio","earlier"],["help","later"],["privacy","earlier"],["__proto__","later"],["studio","unknown"]])assert.deepEqual(updateShortcuts(original,id,action),original);
 assert.deepEqual(original,["studio","services","help"]);
});
