import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import guest from '../studio/ide-worker.mjs';
import {createStudioGuestEntry} from '../studio/team-guest-entry.mjs';
import {createStudioTeamRuntime,ownsStudioTeamPath} from '../studio/team-runtime.mjs';
const require=createRequire(import.meta.url),{chromium}=require('playwright');
const origin='https://studio.veyrost.com',cookie='synthetic-studio-workspace-entry-account';
const id={ownerId:randomUUID(),sessionId:randomUUID(),expiresAt:Date.now()+240000,mfaAt:Date.now(),aal:'aal2',anonymous:false,revoked:false};
let sessionReads=0,dbReads=0,assertions=0;
const ok=(a,b,msg)=>{assert.deepEqual(a,b,msg);assertions++;};
const team=createStudioTeamRuntime({enabled:true,
 // This journey intentionally stops at the real private onboarding choice. A
 // guest shell or an unauthenticated first visit must not open a database.
 pool:{options:{user:'studio_collab_runtime_backend',database:'veyrost_studio',max:2,connectionTimeoutMillis:3000,
  query_timeout:5000,ssl:{rejectUnauthorized:true,ca:'fixture-not-a-network-certificate'}},
  connect(){dbReads++;throw Error('Workspace entry must not query PostgreSQL');}},
 gateway:{
  revocation:{fixture:true},
  async verifyBrowserSession(header){sessionReads++;return header==='__Host-studio-session='+cookie?id:null;},
  async verifyLiveSession(){throw Error('Workspace entry fixture never authenticates on the database');},
  async auth(){return new Response(null,{status:503});}
 },admit:async()=>true
});
const off=createStudioGuestEntry({guest}),on=createStudioGuestEntry({guest,enabled:true,team,ownsTeamPath:ownsStudioTeamPath});
const browser=await chromium.launch({headless:true,executablePath:process.env.STUDIO_CHROMIUM_PATH||undefined,args:['--no-sandbox']});
async function site(worker,options){
 const ctx=await browser.newContext(options);
 await ctx.route('**/*',async route=>{
  const q=route.request(),u=new URL(q.url());
  if(u.origin!==origin)return route.abort();
  const body=q.postDataBuffer();
  const request=new Request(origin+u.pathname+u.search,{method:q.method(),headers:await q.allHeaders(),...(body?{body}:{})});
  const response=await worker.fetch(request);
  await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
 });
 return ctx;
}
const ready=page=>page.waitForFunction(()=>document.documentElement.dataset.studioReady==='true');
try{
 const phone={isMobile:true,hasTouch:true,viewport:{width:320,height:680},locale:'en-US'};
 const disabled=await site(off,phone);
 const publicPage=await disabled.newPage();await publicPage.goto(origin+'/');await ready(publicPage);
 ok(await publicPage.locator('#studio-private-entry').count(),0,'default public editor has no private CTA');
 ok((await publicPage.goto(origin+'/workspace-start')).status(),404,'default public editor does not route private paths');
 await disabled.close();

 const ctx=await site(on,phone),page=await ctx.newPage();
 await page.goto(origin+'/');await ready(page);
 const entry=page.locator('#studio-private-open');
 ok(await entry.getAttribute('href'),'/workspace-start#lang=tg','Tajik localized exact route');
 const box=await entry.boundingBox();
 ok(Boolean(box&&box.y>=0&&box.y+box.height<=680&&box.x>=0&&box.x+box.width<=320&&box.height>=44),true,'visible, fully inside first phone viewport and 44px tap height');
 ok(await page.locator('#new-project-options').isVisible(),true,'guest editor remains available');
 ok(sessionReads,0,'no account checks merely visiting guest shell');
 await page.keyboard.press('Tab');
 ok(await page.evaluate(()=>document.activeElement?.id),'studio-entry-skip','first keyboard stop is the jump link');
 await page.keyboard.press('Enter');
 ok(await page.evaluate(()=>document.activeElement?.id),'studio-private-entry','keyboard skip focuses private decision');
 const axe=await page.evaluate(require('axe-core').source+';axe.run("#studio-private-entry",{runOnly:{type:"tag",values:["wcag2a","wcag2aa","wcag21a","wcag21aa"]}})');
 ok(axe.violations.map(v=>v.id),[],'no automated A/AA failures in appended region');
 // No manual locale change: the public guest begins in Tajik, on an English
 // device. Simulate only the known fragment-less, same-tab Account return.
 await entry.click();
 await page.locator('#sign-in').waitFor();
 ok(await page.evaluate(()=>sessionStorage.getItem('studio.locale')),'tg','initial link locale remembered before account handoff');
 await ctx.addCookies([{name:'__Host-studio-session',value:cookie,url:origin,httpOnly:true,secure:true,sameSite:'Lax'}]);
 await page.goto(origin+'/workspace-start');
 await page.locator('button.choice').first().waitFor();
 ok(await page.locator('html').getAttribute('lang'),'tg','Tajik persists after fragment-less return on English device');
 await ctx.clearCookies();
 await page.goto(origin+'/');await ready(page);
 await page.locator('#language').selectOption('ru');
 await entry.filter({hasText:'Перейти в закрытую Studio'}).waitFor();
 ok(await entry.getAttribute('href'),'/workspace-start#lang=ru','switching language updates link without reload');
 await page.locator('#open-editor').click();
 await page.locator('#project-name').fill('Только локальный черновик');
 const backed=await page.evaluate(()=>Object.fromEntries(Object.entries(sessionStorage).filter(([,val])=>val.includes('Только локальный черновик'))));
 ok(Object.keys(backed).length>0,true,'actual guest editor persisted a synthetic draft on this device');
 await page.goto(origin+'/');await ready(page);
 const before=page.locator('#studio-private-open').filter({hasText:'Перейти в закрытую Studio'});await before.waitFor();
 const nav=page.waitForResponse(r=>r.url()===origin+'/workspace-start'&&r.request().resourceType()==='document');
 await before.click();ok((await nav).status(),401,'signed-out open reaches actual guarded Studio page');
 await page.locator('#sign-in').waitFor();
 ok(await page.locator('html').getAttribute('lang'),'ru','private entry receives guest language');
 ok(await page.locator('button.choice').count(),0,'signed-out view shows no private choices');
 await ctx.addCookies([{name:'__Host-studio-session',value:cookie,url:origin,httpOnly:true,secure:true,sameSite:'Lax'}]);
 await page.goto(origin+'/workspace-start');await page.locator('button.choice').first().waitFor();
 ok(await page.locator('button.choice').count(),2,'signed-in runtime immediately offers the two real purpose choices');
 ok(await page.locator('html').getAttribute('lang'),'ru','signed-in navigation retains Russian');
 await page.goto(origin+'/');await ready(page);
 const after=await page.evaluate(()=>Object.fromEntries(Object.entries(sessionStorage).filter(([,val])=>val.includes('Только локальный черновик'))));
 ok(after,backed,'private entry detour never rewrites, transfers or drops the guest draft');
 ok(dbReads,0,'no private database is required before selecting a work mode');
 await ctx.close();

 const desktop=await site(on,{viewport:{width:1280,height:800},locale:'en-US'});
 const en=await desktop.newPage();await en.goto(origin+'/');await ready(en);await en.locator('#language').selectOption('en');
 await en.getByRole('link',{name:'Continue to private Studio'}).waitFor();
 ok(await en.getByRole('link',{name:'Continue to private Studio'}).getAttribute('href'),'/workspace-start#lang=en','English CTA & link');
 await desktop.close();
 console.log('PASS unchanged public guest and opted-in Studio entry, 320px keyboard/reflow, real gated shell, three languages and guest draft: '+assertions+' browser checks');
}finally{team.stop();await browser.close();}
