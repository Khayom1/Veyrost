// Offline browser acceptance for the presentation layer only; no private host or database.
import {createRequire} from 'node:module';import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {createCollaborationApp} from '../studio/collaboration-app.mjs';
import {createProjectApp} from '../studio/project-app.mjs';import {createDiscussionApp} from '../studio/discussion-app.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const base='https://studio.veyrost.com',calls=[],errors=[];
const subject='11111111-1111-4111-8111-111111111111',identity={ownerId:subject,sessionId:'22222222-2222-4222-8222-222222222222',aal:'aal2',mfaAt:Date.now(),expiresAt:Date.now()+240000,anonymous:false,revoked:false};
const store={run:async(_user,v)=>{assert.ok(['list','organizations','inbox'].includes(v.action));return {subjectId:subject,organizations:[],invitations:[]}}};
const options={enabled:true,store,organizations:store,verifyBrowserSession:async()=>identity,admit:async()=>true};
const org=createCollaborationApp(options),projects=createProjectApp(options),chat=createDiscussionApp(options);
const dir=await mkdtemp(join(tmpdir(),'studio-team-locale-'));
let browser;
try{
 browser=await chromium.launch({headless:true,executablePath:process.env.STUDIO_CHROMIUM_PATH||'/usr/bin/chromium',env:{...process.env,XDG_CONFIG_HOME:dir,XDG_CACHE_HOME:dir},args:['--no-sandbox','--disable-dev-shm-usage']});
 const context=await browser.newContext({locale:'en-US',viewport:{width:360,height:800}});
 await context.route('**/*',async route=>{
  const request=route.request(),url=new URL(request.url());calls.push(url.href);
  assert.equal(url.origin,base);assert.equal(url.search,'');assert.equal(url.hash,'');
  const handler=({organizations:org,projects,discussions:chat})[url.pathname.slice(1)]||
   (url.pathname.includes('discussion')?chat:url.pathname.includes('project')?projects:org);
  const body=request.postData();const result=await handler(new Request(url,{method:request.method(),headers:await request.allHeaders(),...(body?{body}:{})}));
  await route.fulfill({status:result.status,headers:Object.fromEntries(result.headers),body:Buffer.from(await result.arrayBuffer())});
 });
 const page=await context.newPage();page.on('pageerror',e=>errors.push(String(e)));
 for(const path of ['/organizations','/projects','/discussions']){
  await page.goto(base+path+'#lang=tg');await page.waitForFunction(()=>document.documentElement.lang==='tg'&&document.querySelector('#language')?.value==='tg');
  assert.equal(await page.locator('#language').getAttribute('aria-label'),'Забон');assert.equal(await page.locator('[data-studio-language-label]').textContent(),'Забон');
  await page.locator('#language').selectOption('ru');await page.waitForFunction(()=>document.documentElement.lang==='ru');assert.equal(new URL(page.url()).hash,'#lang=ru');
  assert.equal(await page.locator('header a').getAttribute('href'),(path==='/organizations'?'/workspace':'/organizations')+'#lang=ru');
  if(path!=='/organizations'){await page.locator('header a').click();await page.waitForFunction(()=>document.documentElement.lang==='ru');assert.equal(new URL(page.url()).pathname,'/organizations')}
 }
 await page.goto('about:blank');await page.goto(base+'/organizations#lang=tg&org=not-an-id');await page.waitForFunction(()=>document.getElementById('status').textContent==='Up to date.');assert.equal(await page.locator('html').getAttribute('lang'),'en');
 assert.equal(await page.locator('header a').getAttribute('href'),'/');
 assert.equal(await page.evaluate(()=>sessionStorage.length+localStorage.length),0);assert.ok(calls.length>20);assert.deepEqual(errors,[]);
 console.log('PASS actual team module pages in Chromium: English browser → Tajik all 3 → Russian switch and in-product return; invalid fragment ignored, no identifier, API URL parameter, storage, or outbound request.');
}finally{await browser?.close();await rm(dir,{recursive:true,force:true})}
