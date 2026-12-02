import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PROJECT_COMPARE_LIMIT,normalizeComparisonIds,toggleComparisonId,resolveComparisonProjects } from "../assets/project-compare.mjs";
const projects=[
{id:"alpha",name:"Alpha",group:"Core platform",type:"Web platform",language:"JavaScript",status:"Active build",description:"A platform",url:"https://github.com/Khayom1/alpha"},
{id:"beta",name:"Beta",group:"AI & interaction",type:"Assistant",language:"Kotlin",status:"Prototype",description:"An assistant",url:"https://github.com/Khayom1/beta"},
{id:"gamma",name:"Gamma",group:"Developer tools",type:"CLI",language:"Python",status:"Published",description:"A tool",url:"https://github.com/Khayom1/gamma"},
{id:"delta",name:"Delta",group:"Research",type:"Experiment",language:"Rust",status:"Prototype",description:"An experiment",url:"https://github.com/Khayom1/delta"},
{id:"private-record",name:"Private record",visibility:"private",url:null},
{id:"foreign-owner",name:"Foreign owner",url:"https://github.com/another-owner/project"},
{id:"unsafe-link",name:"Unsafe link",url:"javascript:alert(1)"}
];
test("normalizes public selections, preserving order and removing duplicates",()=>assert.deepEqual(normalizeComparisonIds(["beta","beta","private-record","missing","alpha","foreign-owner","gamma"],projects),["beta","alpha","gamma"]));
test("caps the comparison at three projects",()=>{assert.equal(PROJECT_COMPARE_LIMIT,3);assert.deepEqual(normalizeComparisonIds(["alpha","beta","gamma","delta"],projects,10),["alpha","beta","gamma"]);});
test("adds/removes without mutating the original selection",()=>{const initial=["alpha"];const added=toggleComparisonId(initial,"beta",projects);assert.deepEqual(added,{ids:["alpha","beta"],action:"added"});assert.deepEqual(initial,["alpha"]);assert.deepEqual(toggleComparisonId(added.ids,"alpha",projects),{ids:["beta"],action:"removed"});});
test("rejects a fourth project without changing the selection",()=>{const selected=["alpha","beta","gamma"];assert.deepEqual(toggleComparisonId(selected,"delta",projects),{ids:selected,action:"limit"});});
test("private, missing, foreign and unsafe records cannot be selected",()=>{for(const id of ["private-record","missing","foreign-owner","unsafe-link"])assert.deepEqual(toggleComparisonId(["alpha"],id,projects),{ids:["alpha"],action:"invalid"});});
test("resolves selected records in order and never returns private records",()=>{const selected=resolveComparisonProjects(["gamma","private-record","alpha"],projects);assert.deepEqual(selected.map(p=>p.id),["gamma","alpha"]);assert.equal(selected.some(p=>p.visibility==="private"),false);});
test("comparison UI has accessible responsive markup and all three locale dictionaries",async()=>{
 const [html,site,css]=await Promise.all([readFile(new URL("../projects.html",import.meta.url),"utf8"),readFile(new URL("../assets/veyrost-site.js",import.meta.url),"utf8"),readFile(new URL("../assets/veyrost-corporate.css",import.meta.url),"utf8")]);
 assert.match(html,/id="project-compare-bar"/);assert.match(html,/<dialog id="project-compare-dialog"[^>]*aria-labelledby="project-compare-title"/);assert.match(html,/id="project-compare-content"/);
 assert.match(site,/data-project-compare/);assert.match(site,/showModal\(\)/);assert.match(site,/localStorage\.setItem\(storageKey/);assert.match(site,/Object\.assign\(translations\.ru/);assert.match(site,/Object\.assign\(translations\.tj/);assert.match(site,/compareUnsupported/);
 assert.match(css,/\.project-compare-dialog::backdrop/);assert.match(css,/@media\(max-width:760px\)[\s\S]*\.project-compare-columns/);
});
