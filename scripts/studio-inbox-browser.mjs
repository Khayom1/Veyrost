import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {mkdtemp,mkdir,rm} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import assert from 'node:assert/strict';
import {createInboxApp} from '../studio/inbox-app.mjs';
const require=createRequire(import.meta.url),{chromium}=require('playwright');
export async function inboxBrowserAcceptance({store,discussions,users,active,alpha,beta,team,general,privateChannel,projectId,browserPost,orgEdit,post}){
 const sessions=new Map(users.map(user=>[randomBytes(32).toString('base64url'),user]));
 const [aUser,bUser,cUser]=users,tokens=[...sessions.keys()];
 let admitted=true,external=0,lastFailure=null,holdList=false,held,releaseHeld,announceHeld;
 const captured=[];
 const app=createInboxApp({enabled:true,store,admit:async()=>admitted,verifyBrowserSession:async cookie=>{
  const match=/^__Host-studio-session=([A-Za-z0-9_-]{43})$/.exec(cookie||'');return match?sessions.get(match[1])||null:null;
 }});
 const scratch=await mkdtemp('/tmp/studio-inbox-browser-');await mkdir(scratch+'/config',{mode:0o700});await mkdir(scratch+'/cache',{mode:0o700});
 const contexts=[];let browser;
 try{
  browser=await chromium.launch({headless:true,executablePath:process.env.STUDIO_CHROMIUM_PATH||'/usr/bin/chromium',
   env:{...process.env,XDG_CONFIG_HOME:scratch+'/config',XDG_CACHE_HOME:scratch+'/cache'},args:['--no-sandbox','--disable-dev-shm-usage']});
  const axe=readFileSync(require.resolve('axe-core/axe.min.js'),'utf8'),pages=[];
  for(const token of tokens){
   const context=await browser.newContext({viewport:{width:390,height:850},locale:'en-US'});contexts.push(context);
   await context.addInitScript({content:axe});
   await context.addCookies([{name:'__Host-studio-session',value:token,url:'https://studio.veyrost.com',secure:true,httpOnly:true,sameSite:'Lax'}]);
   await context.route('**/*',async route=>{
    const request=route.request();if(new URL(request.url()).origin!=='https://studio.veyrost.com'){external++;await route.abort();return}
    const postData=request.postData(),value=postData?JSON.parse(postData):null;
    const response=await app(new Request(request.url(),{method:request.method(),headers:await request.allHeaders(),
     ...(postData!==null?{body:postData}:{}),redirect:'manual'}));
    const bytes=Buffer.from(await response.arrayBuffer());
    if(value)captured.push({value,response:bytes.toString('utf8')});
    if(response.status>=400)lastFailure={action:value?.action,status:response.status,error:bytes.toString('utf8')};
    if(holdList&&value?.action==='list'){holdList=false;announceHeld?.();await held}
    try{await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:bytes})}catch{}
   });
   const page=await context.newPage();await page.goto('https://studio.veyrost.com/inbox');
   await page.getByText('Up to date.',{exact:true}).waitFor();pages.push(page);
  }
  const [a,b,c]=pages;
  const settle=async(page,ready='Up to date.')=>{
   await page.waitForFunction(()=>!document.getElementById('refresh').disabled);
   assert.equal(await page.locator('#status').textContent(),ready,JSON.stringify(lastFailure));
  };
  const selectAlpha=async(page,ready='Up to date.')=>{await page.getByRole('button',{name:'Alpha',exact:true}).click();await settle(page,ready)};
  const filter=async(page,{kind='all',query='',unread=false}={})=>{
   const form=page.getByRole('group',{name:'Filter activity',exact:true});
   await form.getByLabel('Activity type',{exact:true}).selectOption(kind);
   await form.getByLabel('Search current titles and channel names',{exact:true}).fill(query);
   await form.getByLabel('Unread only',{exact:true}).selectOption(String(unread));
   await form.getByRole('button',{name:'Apply filters',exact:true}).click();await settle(page);
  };
  const api=(page,value,extra={})=>page.evaluate(async({value,extra})=>{
   const response=await fetch('/api/inbox',{method:'POST',headers:{'Content-Type':'application/json',...extra},body:JSON.stringify(value)});
   return {status:response.status,data:await response.json()};
  },{value,extra});
  for(const page of pages)await selectAlpha(page);
  assert.equal(await a.getByRole('button',{name:'Beta',exact:true}).count(),0);
  const unauthorized={action:'list',orgId:beta,kind:'all',query:'',unreadOnly:false,cursor:null};
  assert.equal((await api(a,unauthorized)).status,403);
  await filter(b,{kind:'discussion',query:'Private team metadata'});
  assert.equal(await b.locator('#items article').count(),1);
  await filter(c,{kind:'discussion',query:'Private team metadata'});
  assert.equal(await c.locator('#items article').count(),0);
  await filter(a,{kind:'project'});
  assert.ok(await a.locator('#items article').count()>=2);
  assert.equal(await a.locator('#items img,#items svg').count(),0);assert.equal(await a.evaluate(()=>window.inboxXss),undefined);
  await a.locator('#items article').first().getByRole('button',{name:'Mark this and earlier source activity read',exact:true}).click();await settle(a);
  const ownerProject=await store.run(aUser,{action:'list',orgId:alpha,kind:'project',query:'',unreadOnly:true,cursor:null});
  assert.equal(ownerProject.items.length,0);
  const otherProject=await store.run(bUser,{action:'list',orgId:alpha,kind:'project',query:'',unreadOnly:true,cursor:null});
  assert.ok(otherProject.items.length>0);
  assert.ok(captured.filter(x=>x.value.action==='list').every(x=>!x.response.includes('BODY NOT INCLUDED')&&!x.response.includes('Browser body')&&!x.response.includes('Ordered project body')));
  console.log('PASS actual browser shared-source lookup, two organizations, team isolation, metadata-only responses and private persisted read watermarks');

  // The form stays from A, while the HttpOnly session cookie changes to B.
  // Only expectedSubject comparison can reject before mutating B's read state.
  await filter(a,{kind:'discussion',query:'General',unread:true});
  assert.equal(await a.locator('#items article').count(),1);
  const beforeB=await store.run(bUser,{action:'list',orgId:alpha,kind:'discussion',query:'General',unreadOnly:true,cursor:null});
  await contexts[0].addCookies([{name:'__Host-studio-session',value:tokens[1],url:'https://studio.veyrost.com',secure:true,httpOnly:true,sameSite:'Lax'}]);
  await a.locator('#items article').getByRole('button',{name:'Mark this and earlier source activity read',exact:true}).click();
  await a.getByText('The signed-in account changed. Refresh before marking activity read.',{exact:true}).waitFor();
  assert.equal(await a.locator('#items article').count(),0);
  const afterB=await store.run(bUser,{action:'list',orgId:alpha,kind:'discussion',query:'General',unreadOnly:true,cursor:null});
  assert.deepEqual(afterB,beforeB);
  await contexts[0].addCookies([{name:'__Host-studio-session',value:tokens[0],url:'https://studio.veyrost.com',secure:true,httpOnly:true,sameSite:'Lax'}]);
  await a.getByRole('button',{name:'Refresh',exact:true}).click();await settle(a);await selectAlpha(a);
  await filter(a,{kind:'discussion',query:'General',unread:true});
  await orgEdit(aUser,alpha,'remove_team_member',{teamId:team,subjectId:bUser.ownerId});
  await b.getByRole('button',{name:'Refresh',exact:true}).click();await settle(b);
  assert.equal(await b.locator('#items article').count(),0);
  assert.equal((await api(b,{action:'mark',orgId:alpha,kind:'discussion',sourceId:privateChannel,position:2,expectedSubject:bUser.ownerId})).status,403);
  await orgEdit(aUser,alpha,'team_member',{teamId:team,subjectId:bUser.ownerId,role:'developer'});
  await discussions.run(aUser,{action:'block',orgId:alpha,subjectId:cUser.ownerId});
  await a.getByRole('button',{name:'Refresh',exact:true}).click();await settle(a);
  assert.equal(await a.locator('#items article').count(),0);assert.ok((await a.locator('#summary').textContent()).endsWith(': 0'));
  await discussions.run(aUser,{action:'unblock',orgId:alpha,subjectId:cUser.ownerId});
  console.log('PASS browser stale-account cookie switch denies marking another identity; team revocation and author hiding remove rows and unread counts');

  // Hide the page while a successful list response is held at the transport.
  // Its eventual delivery must never restore old rows or filter text.
  await post(cUser,general,'Late response body remains in the source only',browserPost.messageId);
  const started=new Promise(resolve=>{announceHeld=resolve});held=new Promise(resolve=>{releaseHeld=resolve});holdList=true;
  await a.getByRole('button',{name:'Refresh',exact:true}).click();await started;
  await a.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide')));
  assert.equal(await a.locator('#items').textContent(),'');assert.equal(await a.locator('#summary').textContent(),'');
  releaseHeld();await a.waitForTimeout(80);
  assert.equal(await a.locator('#items').textContent(),'');assert.equal(await a.locator('#organizations').textContent(),'');
  await a.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
  await settle(a);assert.equal(await a.locator('#items').textContent(),'');await selectAlpha(a);
  assert.equal(await a.getByRole('group',{name:'Filter activity',exact:true}).getByLabel('Search current titles and channel names',{exact:true}).inputValue(),'');
  assert.equal(await a.evaluate(()=>localStorage.length+sessionStorage.length),0);
  console.log('PASS held successful response across pagehide cannot refill private rows; BFCache restoration requires fresh identity and organization selection');

  for(const [lang,heading,ready] of [['ru','Личная лента активности','Обновлено.'],['tg','Паёмдони хусусии фаъолият','Нав карда шуд.'],['en','Private activity inbox','Up to date.']]){
   await a.locator('#language').selectOption(lang);await a.getByRole('heading',{level:1,name:heading,exact:true}).waitFor();await settle(a,ready);await selectAlpha(a,ready);
   assert.equal(await a.locator('html').getAttribute('lang'),lang);
   const links=await a.locator('#items article a').evaluateAll(nodes=>nodes.map(node=>[node.pathname,node.getAttribute('href')]));
   assert.ok(links.length>0);for(const [path,href] of links){
    assert.ok(['/discussions','/projects'].includes(path));assert.equal(href,path+'#lang='+lang);
   }
   for(const width of [320,390,768,1280]){await a.setViewportSize({width,height:900});assert.equal(await a.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)}
   const result=await a.evaluate(()=>axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}}));
   assert.deepEqual(result.violations.map(x=>({id:x.id,nodes:x.nodes.length})),[]);
  }
  assert.equal(await a.evaluate(()=>[...document.querySelectorAll('input,select')].every(n=>n.labels.length>0||n.hasAttribute('aria-label'))),true);
  await a.keyboard.press('Tab');assert.equal(await a.evaluate(()=>document.activeElement!==document.body),true);
  admitted=false;assert.equal((await api(c,{action:'organizations'})).status,429);admitted=true;
  assert.equal((await api(c,{action:'organizations'},{Authorization:'Bearer untrusted'})).status,403);
  active.delete(aUser.sessionId);await a.getByRole('button',{name:'Refresh',exact:true}).click();
  await a.getByText('Access is unavailable. Refresh after signing in.',{exact:true}).waitFor();assert.equal(await a.locator('#items article').count(),0);
  active.add(aUser.sessionId);
  assert.equal(external,0);
  console.log('PASS TG/RU/EN, four viewport widths, axe, keyboard controls, admission quotas, revoked session cleanup and zero external delivery');
 }finally{
  releaseHeld?.();for(const context of contexts)await context.close();await browser?.close();await rm(scratch,{recursive:true,force:true});
 }
}
