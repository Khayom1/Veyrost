import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import records from "../assets/platform-index.mjs";
import {advancedSearch,publishedRouteMatch,matchLocalIntent,searchDetailed} from "../assets/platform-core.mjs";
import {validateProjectBrief,saveProjectBrief,createBriefRevision} from "../assets/project-brief.mjs";

test("every canonical sitemap URL resolves to exactly one local search record",()=>{
 const urls=[...readFileSync(new URL("../sitemap.xml",import.meta.url),"utf8").matchAll(/<loc>(.*?)<\/loc>/g)].map(m=>m[1]);
 assert.ok(urls.length>=47);
 for(const url of urls){const hit=searchDetailed(records,url);assert.equal(hit.mode,"route",url);assert.equal(hit.results.length,1,url)}
 assert.equal(publishedRouteMatch(records,"/project-skillguard.html")[0].path,"/projects/skillguard");
 assert.equal(publishedRouteMatch(records,"https://studio.veyrost.com/")[0].path,"https://studio.veyrost.com/");
 assert.equal(advancedSearch(records,"/account",{scope:"public"}).results.length,0);
 for(const input of ["https://example.invalid/help","https://veyrost.com:1234/help","https://user@veyrost.com/help","//veyrost.com/help","https://veyrost.com/a/../help","/help?x=1","/help#x","/%68elp","http://veyrost.com/help","/not-published"]){assert.deepEqual(publishedRouteMatch(records,input),[],input)}
});
test("curated intent mapping is bounded, multilingual and respects the eligible records",()=>{
 for(const [path,phrases] of [["/privacy",["digital footprint","цифровой след","изи рақамӣ"]],["/help",["file a complaint","подать жалобу","арз кардан"]],["orders.html",["request progress","ход заявки","пешрафти дархост"]],["/brief",["scope of work","техническое задание","супориши техникӣ"]],["/status",["is the site down","сайт не работает","сомона кор намекунад"]]])for(const phrase of phrases){assert.equal(matchLocalIntent(records,phrase)[0]?.path,path,phrase)}
 assert.equal(searchDetailed(records,"digital footprint").mode,"intent");
 assert.equal(advancedSearch(records,"digital footprint",{category:"projects"}).results.length,0);
 assert.deepEqual(matchLocalIntent(records,"unrelated arbitrary text"),[]);
});
test("brief handoff verifies persisted state, rejects control characters and invalidates asynchronous revisions",()=>{
 const draft={service:"website",title:"Example website",details:"A sufficiently detailed example project description."};
 assert.equal(saveProjectBrief({setItem(){},getItem(){return null}},draft),false);
 assert.equal(validateProjectBrief({...draft,title:"example\u0000title"}),null);
 assert.equal(validateProjectBrief({...draft,details:draft.details+"\u0000"}),null);
 assert.ok(validateProjectBrief({...draft,details:draft.details+"\nAnother line"}));
 const revision=createBriefRevision(),first=revision.snapshot();assert.ok(revision.current(first));revision.invalidate();assert.equal(revision.current(first),false);assert.ok(revision.current(revision.snapshot()));
});
