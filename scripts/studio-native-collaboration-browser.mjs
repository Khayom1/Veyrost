import {createRequire} from 'node:module';
import {mkdtemp,mkdir,rm} from 'node:fs/promises';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)('playwright');

// Chromium calls the real application and PostgreSQL adapter. The only
// substitute is the existing private Account verifier's synthetic session set.
export async function nativeCollaborationBrowserAcceptance({app,store,users,active,id,secondId}){
 const scratch=await mkdtemp('/tmp/native-collaboration-browser-');
 await mkdir(scratch+'/config',{mode:0o700});await mkdir(scratch+'/cache',{mode:0o700});
 let browser,external=0,releaseDelay,markDelayed,delayNext=false;
 let delayed;const contexts=[],pages={};
 try{
  browser=await chromium.launch({headless:true,executablePath:process.env.STUDIO_CHROMIUM_PATH||'/usr/bin/chromium',
   env:{...process.env,XDG_CONFIG_HOME:scratch+'/config',XDG_CACHE_HOME:scratch+'/cache'},args:['--no-sandbox','--disable-dev-shm-usage']});
  for(const key of ['a','b','c']){
   const context=await browser.newContext({viewport:{width:360,height:800},locale:'en-US'});contexts.push(context);
   await context.addCookies([{name:'fixture',value:key,url:'https://studio.veyrost.com',secure:true,httpOnly:true,sameSite:'Lax'}]);
   await context.route('**/*',async route=>{
    const req=route.request();if(new URL(req.url()).origin!=='https://studio.veyrost.com'){external++;await route.abort();return;}
    const post=req.postData(),response=await app(new Request(req.url(),{method:req.method(),headers:await req.allHeaders(),...(post!==null?{body:post}:{})}));
    const body=Buffer.from(await response.arrayBuffer());
    if(key==='c'&&delayNext&&post&&JSON.parse(post).action==='list'){delayNext=false;markDelayed?.();await delayed;}
    try{await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body});}catch{}
   });
   const page=await context.newPage();pages[key]=page;
   await page.goto('https://studio.veyrost.com/git-collaboration#'+id);
   await page.waitForFunction(()=>document.querySelector('#repository')?.options.length>0&&!document.querySelector('#controls').inert);
  }
  const {a,b,c}=pages;
  const settle=page=>page.waitForFunction(()=>!document.querySelector('#controls').inert);
  const refresh=async page=>{await page.getByRole('button',{name:'Refresh',exact:true}).click();await settle(page);};
  const api=(page,data)=>page.evaluate(async input=>{
   const r=await fetch('/api/native-git',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});
   return {status:r.status,value:r.headers.get('content-type')?.includes('json')?await r.json():null};
  },data);
  assert.equal((await api(a,{action:'accessView',repositoryId:id})).status,403);
  assert.equal((await api(b,{action:'accessView',repositoryId:secondId})).status,403);
  assert.equal(await a.getByRole('heading',{name:'Shared canonical fixture',exact:true}).count(),0);
  const open=b.getByRole('group',{name:'Open pull request',exact:true});
  await open.getByLabel('Source branch',{exact:true}).selectOption('refs/heads/browser-work');
  await open.getByLabel('Title',{exact:true}).fill('Browser acceptance review');
  await open.getByRole('button',{name:'Open pull request',exact:true}).click();await settle(b);
  await b.getByRole('button',{name:'#2 · Browser acceptance review · open',exact:true}).click();await settle(b);
  const pull=(await store.listPulls(users.b,id)).pulls.find(v=>v.title==='Browser acceptance review');assert.ok(pull);
  assert.equal(pull.authorId,users.b.ownerId);
  assert.equal((await api(b,{action:'pullApprove',repositoryId:id,pullId:pull.pullId,sourceOid:pull.sourceOid,targetOid:pull.targetOid})).status,403);
  const assign=b.getByRole('group',{name:'Assign independent reviewers',exact:true});
  await assign.getByLabel('Account IDs separated by commas',{exact:true}).fill(users.c.ownerId);
  await assign.getByRole('button',{name:'Assign independent reviewers',exact:true}).click();await settle(b);
  await refresh(c);await c.getByRole('button',{name:'#2 · Browser acceptance review · open',exact:true}).click();await settle(c);
  const add=c.getByRole('group',{name:'Add review comment',exact:true}),body='<img src=x onerror=window.nativeCollabXss=1> Browser discussion';
  await add.getByLabel('Comment',{exact:true}).fill(body);await add.getByRole('button',{name:'Add review comment',exact:true}).click();await settle(c);
  await c.locator('#detail').getByRole('article').getByText(body,{exact:true}).waitFor();
  assert.equal(await c.locator('img').count(),0);assert.equal(await c.evaluate(()=>window.nativeCollabXss),undefined);
  assert.equal((await store.getPull(users.b,id,pull.pullId)).comments[0].body,body);
  const rootComment=(await store.getPull(users.c,id,pull.pullId)).comments[0].id;
  for(let n=0;n<17;n++)assert.equal((await api(c,{action:'reviewComment',repositoryId:id,pullId:pull.pullId,parentId:rootComment,body:'First thread reply '+n})).status,200);
  const secondRoot=await api(c,{action:'reviewComment',repositoryId:id,pullId:pull.pullId,parentId:null,body:'Second browser conversation'});
  assert.equal(secondRoot.status,200);
  for(let n=0;n<17;n++)assert.equal((await api(c,{action:'reviewComment',repositoryId:id,pullId:pull.pullId,parentId:secondRoot.value.commentId,body:'Second thread reply '+n})).status,200);
  await refresh(c);
  await c.getByRole('button',{name:'Next comment page',exact:true}).click();await settle(c);
  assert.equal(await c.locator('#detail > article').count(),4);
  await c.getByRole('button',{name:'First comment page',exact:true}).click();await settle(c);
  assert.equal(await c.locator('#detail > article').count(),32);
  await c.locator('#detail > article').filter({hasText:body}).getByRole('button',{name:'Resolve conversation',exact:true}).click();await settle(c);
  await c.locator('#detail > article').filter({hasText:'Second browser conversation'}).getByRole('button',{name:'Resolve conversation',exact:true}).click();await settle(c);
  await c.getByRole('button',{name:'Compare exact commits',exact:true}).click();await settle(c);
  await c.getByRole('button',{name:'Approve compared commits',exact:true}).click();await settle(c);
  assert.equal((await store.getPull(users.b,id,pull.pullId)).pull.status,'approved');
  await refresh(b);await b.getByRole('button',{name:'#2 · Browser acceptance review · approved',exact:true}).click();await settle(b);
  await b.getByRole('button',{name:'Merge approved commits',exact:true}).click();await settle(b);
  assert.equal((await store.getPull(users.b,id,pull.pullId)).pull.status,'merged');

  let languageLabel='Language';
  for(const [lang,title,label] of [['tg','Ҳамкорӣ дар репозиторий','Забон'],['ru','Совместная работа в репозитории','Язык'],['en','Repository collaboration','Language']]){
   await b.getByRole('combobox',{name:languageLabel,exact:true}).selectOption(lang);await settle(b);await b.getByRole('heading',{level:1,name:title,exact:true}).waitFor();
   assert.equal(await b.getByRole('combobox',{name:label,exact:true}).inputValue(),lang);
   languageLabel=label;
   assert.equal(await b.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),true);
  }
  assert.equal(await b.evaluate(()=>localStorage.length),0);assert.equal(await c.evaluate(()=>sessionStorage.length),0);
  const before=await store.get(users.c,id);
  const old=await api(c,{action:'grant',repositoryId:id,scope:'read',ref:null});assert.equal(old.status,200);
  const gotDelayed=new Promise(resolve=>{markDelayed=resolve});delayed=new Promise(resolve=>{releaseDelay=resolve});delayNext=true;
  await c.getByRole('button',{name:'Refresh',exact:true}).click();await gotDelayed;
  await c.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})));
  assert.equal(await c.locator('#access').textContent(),'');
  const row=b.locator('#access article').filter({hasText:'subject · '+users.c.ownerId+' · reviewer'});
  await row.getByRole('button',{name:'Revoke access',exact:true}).click();await settle(b);
  await c.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
  await settle(c);releaseDelay();
  await c.getByRole('heading',{name:'Beta isolated',exact:true}).waitFor();
  assert.equal(await c.getByRole('heading',{name:'Shared canonical fixture',exact:true}).count(),0);
  assert.equal((await api(c,{action:'pullDetail',repositoryId:id,pullId:pull.pullId})).status,403);
  await assert.rejects(()=>store.get(users.c,id),{code:'ACCESS_DENIED'});
  assert.equal((await store.get(users.b,id)).revision,before.revision);
  active.delete(users.b.sessionId);
  assert.equal((await api(b,{action:'accessView',repositoryId:id})).status,401);active.add(users.b.sessionId);
  const timeoutStarted=new Promise(resolve=>{markDelayed=resolve});
  delayed=new Promise(resolve=>{releaseDelay=resolve});delayNext=true;
  await c.getByRole('button',{name:'Refresh',exact:true}).click();await timeoutStarted;
  await c.getByText('The request timed out. Refresh to verify its outcome.',{exact:true}).waitFor({timeout:25000});
  await settle(c);releaseDelay();
  assert.equal(external,0);
  console.log('PASS Chromium → actual API/PostgreSQL: independent review/merge, assignments, stored XSS-safe conversations, revocation, three identities, TG/RU/EN, mobile and page restoration');
 }finally{releaseDelay?.();for(const context of contexts)await context.close();await browser?.close();await rm(scratch,{recursive:true,force:true});}
}
