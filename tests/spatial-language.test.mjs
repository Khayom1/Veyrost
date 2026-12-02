import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { mountSpatialLanguageSelector, readSpatialLanguage } from "../spatial-language.mjs";
import { createSpatialPauseControl } from "../spatial-pause.mjs";
import { mountSpatialDiagnostics } from "../spatial-diagnostics.mjs";
import { bootstrapSpatialPage } from "../spatial-bootstrap.mjs";

class FakeElement {
  constructor(id="") { this.id=id; this.value=""; this.textContent=""; this.hidden=false; this.disabled=false; this.dataset={}; this.attributes=new Map(); this.listeners=new Map(); this.children=[]; }
  setAttribute(k,v) { this.attributes.set(k,String(v)); if(k.startsWith("data-")) this.dataset[k.slice(5).replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]=String(v); }
  getAttribute(k) { return this.attributes.get(k)??null; }
  removeAttribute(k) { this.attributes.delete(k); }
  addEventListener(k,fn) { const s=this.listeners.get(k)??new Set(); s.add(fn); this.listeners.set(k,s); }
  removeEventListener(k,fn) { this.listeners.get(k)?.delete(fn); }
  dispatch(k,e={}) { for(const fn of this.listeners.get(k)??[]) fn(e); }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.children=[...nodes]; }
  focus() { this.focused=true; }
  remove() { this.removed=true; }
}
class FakeCustomEvent { constructor(type,init={}) { this.type=type; this.detail=init.detail; } }

function createHarness({language="en",storageBlocked=false}={}) {
  const ids=["spatial-language","spatial-language-label","spatial-title","spatial-help","reset-layout","exit-3d","service-simulation","spatial-diagnostics-toggle","spatial-world","spatial-keyboard-nav","simulation-toggle","aura-toggle","spatial-nav-home","spatial-nav-projects","spatial-nav-ai-systems","spatial-nav-matter","spatial-nav-founder","spatial-nav-contact","spatial-diagnostics","spatial-diagnostics-title","spatial-diagnostics-intro","spatial-diagnostics-close","spatial-diagnostics-summary","spatial-diagnostics-results","spatial-diagnostics-refresh","spatial-status"];
  const nodes=new Map(ids.map(id=>["#"+id,new FakeElement(id)]));
  const actions=new FakeElement("actions");
  actions.append=(node)=>{actions.children.push(node);nodes.set("#"+node.id,node);};
  nodes.set(".actions",actions);
  const root={lang:language==="tj"?"tg":language,dataset:{language}};
  const documentRef={
    documentElement:root,title:"",
    querySelector:s=>nodes.get(s)??null,
    getElementById:id=>nodes.get("#"+id)??null,
    createElement(tag){const e=new FakeElement();e.tagName=tag;if(tag==="canvas")e.getContext=()=>null;return e;}
  };
  const values=new Map([["veyrost-language",language]]);
  const storageStats={writes:0};
  const localStorage={
    getItem(k){if(storageBlocked)throw Error("storage blocked");return values.get(k)??null;},
    setItem(k,v){if(storageBlocked)throw Error("storage blocked");storageStats.writes+=1;values.set(k,v);}
  };
  const listeners=new Map();
  const windowRef={
    localStorage,CustomEvent:FakeCustomEvent,isSecureContext:true,location:{hostname:"veyrost.is-a.dev",reload(){}},
    matchMedia:()=>({matches:false}),
    addEventListener(k,fn){const s=listeners.get(k)??new Set();s.add(fn);listeners.set(k,s);},
    removeEventListener(k,fn){listeners.get(k)?.delete(fn);},
    dispatchEvent(e){for(const fn of listeners.get(e.type)??[])fn(e);},
    dispatch(k,e={}){for(const fn of listeners.get(k)??[])fn(e);},
    listeners
  };
  nodes.get("#spatial-language").value=language;
  return {nodes,select:nodes.get("#spatial-language"),actions,documentRef,windowRef,values,listeners,storageStats};
}

test("Spatial Lab selector persists EN/RU/TJ, updates document language and dispatches live changes",()=>{
  const h=createHarness(); assert.equal(readSpatialLanguage(h),"en");
  const control=mountSpatialLanguageSelector(h); let detail;
  h.windowRef.addEventListener("veyrost:languagechange",e=>detail=e.detail);
  const select=h.nodes.get("#spatial-language"); select.value="tj"; select.dispatch("change");
  assert.equal(control.language,"tj"); assert.equal(h.values.get("veyrost-language"),"tj");
  assert.equal(h.documentRef.documentElement.lang,"tg"); assert.equal(h.documentRef.documentElement.dataset.language,"tj");
  assert.equal(h.documentRef.title,"Лабораторияи фазоӣ · VEYROST");
  assert.equal(h.nodes.get("#spatial-nav-projects").textContent,"ЛОИҲАҲО");
  assert.deepEqual(detail,{language:"tj",persisted:true});
});

test("saved locale wins and storage denial still permits a current-page language change",()=>{
  const h=createHarness(); h.values.set("veyrost-language","ru"); assert.equal(readSpatialLanguage(h),"ru");
  const blocked=createHarness({storageBlocked:true}); const control=mountSpatialLanguageSelector(blocked);
  let detail;
  blocked.windowRef.addEventListener("veyrost:languagechange",event=>detail=event.detail);
  const result=control.setLanguage("tj");
  assert.equal(result.persisted,false); assert.equal(control.language,"tj");
  assert.equal(blocked.documentRef.documentElement.lang,"tg"); assert.equal(detail.persisted,false);
});

test("cross-tab locale updates are applied without writing back to storage",()=>{
  const h=createHarness(); const control=mountSpatialLanguageSelector(h);
  h.windowRef.dispatch("storage",{key:"veyrost-language",newValue:"ru"});
  assert.equal(control.language,"ru"); assert.equal(h.select.value,"ru");
  assert.equal(h.documentRef.documentElement.lang,"ru");
  assert.equal(h.storageStats.writes,0);
});

test("removing the saved locale in another tab restores the original document locale without writing back",()=>{
  const h=createHarness(); h.values.set("veyrost-language","ru");
  const control=mountSpatialLanguageSelector(h);
  assert.equal(control.language,"ru");
  h.values.delete("veyrost-language");
  h.windowRef.dispatch("storage",{key:"veyrost-language",oldValue:"ru",newValue:null});
  assert.equal(control.language,"en");
  assert.equal(h.select.value,"en");
  assert.equal(h.documentRef.documentElement.lang,"en");
  assert.equal(h.storageStats.writes,0);
});

test("clearing local storage in another tab restores the original document locale",()=>{
  const h=createHarness(); h.values.set("veyrost-language","tj");
  const control=mountSpatialLanguageSelector(h);
  h.values.clear();
  h.windowRef.dispatch("storage",{key:null,oldValue:null,newValue:null});
  assert.equal(control.language,"en");
  assert.equal(h.select.value,"en");
  assert.equal(h.documentRef.documentElement.lang,"en");
  assert.equal(h.storageStats.writes,0);
});

test("unsupported locales are rejected and destroy removes selector and storage listeners",()=>{
  const h=createHarness(); const control=mountSpatialLanguageSelector(h);
  h.select.value="fr"; assert.equal(control.setLanguage("fr"),false); assert.equal(h.select.value,"en");
  control.destroy(); h.select.value="ru"; h.select.dispatch("change");
  assert.equal(control.language,"en"); assert.equal(h.select.listeners.get("change").size,0);
  assert.equal(h.listeners.get("storage").size,0);
});

test("pause labels update immediately without changing the pause state",()=>{
  const world={paused:false,setPaused(v){this.paused=Boolean(v);}};
  const button=new FakeElement(); button.setAttribute("aria-pressed","false");
  const control=createSpatialPauseControl({world,button});
  control.setLanguage("ru",{pause:"ПАУЗА",resume:"ПРОДОЛЖИТЬ",pauseLabel:"Приостановить или продолжить 3D-сцену"});
  assert.equal(button.textContent,"ПАУЗА"); assert.equal(button.getAttribute("aria-label"),"Приостановить или продолжить 3D-сцену");
  button.dispatch("click"); assert.equal(button.textContent,"ПРОДОЛЖИТЬ"); assert.equal(control.setLanguage("xx"),false);
});

test("device diagnostics respond to live locale changes and remove their listener",()=>{
  const h=createHarness(); const diagnostics=mountSpatialDiagnostics(h);
  h.windowRef.dispatch("veyrost:languagechange",{detail:{language:"ru"}});
  assert.equal(h.nodes.get("#spatial-diagnostics-title").textContent,"ГОТОВНОСТЬ УСТРОЙСТВА");
  assert.equal(h.nodes.get("#spatial-diagnostics-toggle").textContent,"ПРОВЕРКА");
  assert.equal(h.nodes.get("#spatial-diagnostics-refresh").textContent,"ПОВТОРИТЬ ПРОВЕРКУ");
  assert.equal(h.nodes.get("#spatial-diagnostics-close").textContent,"ЗАКРЫТЬ");
  h.nodes.get("#spatial-diagnostics-toggle").dispatch("click");
  h.nodes.get("#spatial-diagnostics-close").dispatch("click");
  assert.equal(h.nodes.get("#spatial-diagnostics").hidden,true);
  assert.equal(h.nodes.get("#spatial-diagnostics-toggle").focused,true);
  diagnostics.destroy(); assert.equal(h.listeners.get("veyrost:languagechange").size,0);
});

test("startup fallback and retry controls relocalize after optional engine import fails",async()=>{
  const h=createHarness();
  const loaded=await bootstrapSpatialPage({...h,loadPage:async()=>{throw Error("CDN unavailable");},logger:{error(){},warn(){}},setTimeoutRef:()=>1,clearTimeoutRef(){}});
  assert.equal(loaded,false); assert.match(h.nodes.get("#spatial-status").textContent,/3D ENGINE UNAVAILABLE/);
  const select=h.nodes.get("#spatial-language"); select.value="ru"; select.dispatch("change");
  assert.equal(h.documentRef.documentElement.lang,"ru");
  assert.match(h.nodes.get("#spatial-status").textContent,/3D-ДВИЖОК НЕДОСТУПЕН/);
  assert.equal(h.nodes.get("#spatial-retry").textContent,"ПОВТОРИТЬ 3D");
  assert.equal(h.nodes.get("#spatial-diagnostics-title").textContent,"ГОТОВНОСТЬ УСТРОЙСТВА");
});

test("route exposes locale controls and keeps 44px touch targets at short mobile breakpoints",async()=>{
  const html=await readFile(new URL("../spatial.html",import.meta.url),"utf8");
  const bootstrap=await readFile(new URL("../spatial-bootstrap.mjs",import.meta.url),"utf8");
  const page=await readFile(new URL("../spatial-page.mjs",import.meta.url),"utf8");
  assert.match(html,/<select id="spatial-language" aria-label="Language">/);
  for(const locale of ["en","ru","tj"]) assert.match(html,new RegExp('<option value="'+locale+'">'));
  assert.match(html,/button,a,select\{[^}]*min-height:44px/);
  assert.match(html,/@media\(max-width:600px\)[\s\S]*button,a,select\{[^}]*min-height:44px/);
  assert.match(html,/@media\(max-width:600px\) and \(max-height:420px\)[\s\S]*button,a,select\{[^}]*min-height:44px/);
  assert.ok(bootstrap.indexOf("mountSpatialLanguageSelector")<bootstrap.indexOf("const pagePromise"));
  assert.match(page,/veyrost:languagechange/);
});
