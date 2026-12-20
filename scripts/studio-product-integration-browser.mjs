import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {mkdtemp,mkdir,rm} from 'node:fs/promises';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url),{chromium}=require('playwright');
export async function productIntegrationBrowserAcceptance({backend,published,users,tokens,active,alpha,projectId,repositoryId,privateDraftId,publicPath,importBundle}){
 const root=await mkdtemp('/tmp/studio-product-browser-');
 await mkdir(root+'/config');await mkdir(root+'/cache');
 const browser=await chromium.launch({headless:true,executablePath:process.env.STUDIO_CHROMIUM_PATH||'/usr/bin/chromium',
  env:{...process.env,XDG_CONFIG_HOME:root+'/config',XDG_CACHE_HOME:root+'/cache'},args:['--no-sandbox','--disable-dev-shm-usage']});
 const contexts=[],pages=[],errors=[];let external=0;
 const axe=readFileSync(require.resolve('axe-core/axe.min.js'),'utf8');
 try{
  for(const token of tokens){
   const context=await browser.newContext({viewport:{width:360,height:820},locale:'en-US'});contexts.push(context);
   await context.addInitScript({content:axe});
   await context.addCookies([{name:'__Host-studio-session',value:token,url:'https://studio.veyrost.com',secure:true,httpOnly:true,sameSite:'Lax'}]);
   await context.route('**/*',async route=>{
    const r=route.request();if(new URL(r.url()).origin!=='https://studio.veyrost.com'){external++;return route.abort();}
    const raw=r.postDataBuffer(),response=await backend.fetch(new Request(r.url(),{method:r.method(),headers:await r.allHeaders(),
     ...(raw?{body:raw}:{}),redirect:'manual'}));
    await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
   });
   const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));pages.push(page);
   await page.goto('https://studio.veyrost.com/');
   await page.getByRole('heading',{name:'Developer workspace',exact:true}).waitFor();
  }
  const [a,b,c]=pages;
  for(const [language,title,previousLabel,nextLabel]of [['tg','Муҳити таҳиягар','Language','Забон'],['ru','Среда разработчика','Забон','Язык'],['en','Developer workspace','Язык','Language']]){
   await a.getByRole('combobox',{name:previousLabel,exact:true}).selectOption(language);
   await a.getByRole('combobox',{name:nextLabel,exact:true}).waitFor();
   await a.getByRole('heading',{level:1,name:title,exact:true}).waitFor();
   for(const width of [360,768,1280]){
    await a.setViewportSize({width,height:820});
    assert.equal(await a.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),true);
   }
   const violations=await a.evaluate(async()=>{const r=await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa']}});
    return r.violations.map(v=>({id:v.id,impact:v.impact}));});
   assert.deepEqual(violations,[]);
  }
  const links=await a.locator('#navigation a').evaluateAll(nodes=>nodes.map(n=>new URL(n.href).pathname));
  assert.deepEqual(links,['/git-repositories','/git-workspace','/git-import','/git-editor','/git-collaboration','/organizations','/inbox','/projects','/discussions','/profile','/git-publication']);
  for(const path of links){
   const assets=new Map();
   const observe=response=>{const kind=response.request().resourceType();if(kind==='script'||kind==='stylesheet')assets.set(response.url(),{kind,status:response.status()});};
   a.on('response',observe);
   try{
    const response=await a.goto('https://studio.veyrost.com'+path,{waitUntil:'load'});
    assert.equal(response.status(),200,path);
    assert.match(response.headers()['cache-control'],/no-store/);
    const loaded=await a.evaluate(()=>({scripts:[...document.scripts].filter(s=>s.src).map(s=>s.src),styles:[...document.querySelectorAll('link[rel=stylesheet]')].map(s=>s.href)}));
    assert.equal(loaded.scripts.length,1,path);
    assert.ok(loaded.styles.length>0,path);
    // A real document and all of its entry assets must load; chat background
    // refresh is not a readiness signal and may never become network-idle.
    for(const [kind,urls] of [['script',loaded.scripts],['stylesheet',loaded.styles]]){
     for(const url of urls){
      assert.equal(new URL(url).origin,'https://studio.veyrost.com',path);
      assert.deepEqual(assets.get(url),{kind,status:200},path+' '+new URL(url).pathname);
     }
    }
   }finally{a.off('response',observe);}
  }

  await b.getByRole('link',{name:'Import a private Git bundle',exact:true}).click();
  const importIdle=()=>b.waitForFunction(()=>document.querySelector('#status')?.textContent==='Ready.'||
   document.querySelector('#status')?.textContent.startsWith('Private repository created.'));
  await importIdle();
  const importName='Composed browser private import';
  await b.getByLabel('New private repository name',{exact:true}).fill(importName);
  await b.getByLabel('Local Git bundle',{exact:true}).setInputFiles({name:'original.bundle',mimeType:'application/octet-stream',buffer:importBundle});
  await b.getByRole('button',{name:'Inspect bundle',exact:true}).click();await importIdle();
  await b.getByLabel('Type the exact confirmation',{exact:true}).fill('IMPORT PRIVATE '+importName);
  await b.getByRole('button',{name:'Create private repository',exact:true}).click();await importIdle();
  await b.locator('#receipts').getByRole('heading',{name:importName,exact:true}).waitFor();
  const importReceipt=await b.evaluate(async name=>{
   const data=new TextEncoder().encode(JSON.stringify({action:'list'})),bytes=new Uint8Array(4+data.length);
   new DataView(bytes.buffer).setUint32(0,data.length,false);bytes.set(data,4);
   const response=await fetch('/api/native-import',{method:'POST',headers:{'Content-Type':'application/vnd.veyrost.git-import'},body:bytes});
   return {status:response.status,receipt:(await response.json()).imports?.find(value=>value.name===name)};
  },importName);
  assert.equal(importReceipt.status,200);assert.ok(importReceipt.receipt?.repositoryId);
  const importBrowserId=importReceipt.receipt.repositoryId;
  await b.getByRole('link',{name:'Open repositories',exact:true}).click();
  await b.getByRole('heading',{level:2,name:importName,exact:true}).waitFor();
  await b.goto('https://studio.veyrost.com/');
  await b.getByRole('link',{name:'Canonical Git editor',exact:true}).click();
  const editorIdle=page=>page.waitForFunction(()=>document.querySelector('#status')?.textContent.startsWith('Saved to your private draft.'));
  await editorIdle(b);
  await b.getByRole('button',{name:'Combined canonical repository — browser-work',exact:true}).click();await editorIdle(b);
  await b.getByRole('button',{name:'README.md',exact:true}).click();await editorIdle(b);
  const canonicalText="# Later browser commit\nThis stays private until a new explicit publication.\n";
  await b.getByLabel('File content',{exact:true}).fill(canonicalText);await editorIdle(b);
  await b.locator('article.change').getByRole('button',{name:'Stage change',exact:true}).click();await editorIdle(b);
  await b.getByLabel('Commit message',{exact:true}).fill('Composed browser commit remains private');
  await b.getByRole('button',{name:'Commit staged changes',exact:true}).click();await editorIdle(b);
  const ownDraft=await b.evaluate(async draftId=>{
   const response=await fetch('/api/native-draft',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'get',draftId})});
   return {status:response.status,value:await response.json()};
  },privateDraftId);
  assert.equal(ownDraft.status,200);assert.equal(ownDraft.value.draft.changes.length,0);
  await b.goto('https://studio.veyrost.com/');
  await b.getByRole('heading',{name:'Developer workspace',exact:true}).waitFor();
  await a.goto('https://studio.veyrost.com/projects');
  await b.getByRole('link',{name:'Projects and issues',exact:true}).focus();await b.keyboard.press('Enter');
  const idle=page=>page.getByText(/^(?:Saved and up to date|Up to date)\.$/).waitFor();
  await idle(a);await idle(b);
  await a.getByRole('button',{name:'Combined project',exact:true}).click();await idle(a);
  await b.getByRole('button',{name:'Combined project',exact:true}).click();await idle(b);
  await b.locator('.board button').first().click();await idle(b);
  const comment=b.getByRole('group',{name:'Add comment',exact:true});
  await comment.getByLabel('Comment',{exact:true}).fill('Persisted through composed backend');
  await comment.getByRole('button',{name:'Post comment',exact:true}).click();await idle(b);
  await a.getByRole('button',{name:'Refresh',exact:true}).click();await idle(a);
  await a.locator('.board button').first().click();await idle(a);
  await a.getByText('Persisted through composed backend',{exact:true}).waitFor();
  const state=await a.evaluate(async ids=>{
   const post=async(path,value)=>{const r=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(value)});return {status:r.status,value:await r.json()};};
   return {native:await post('/api/native-git',{action:'accessView',repositoryId:ids.repositoryId}),
    projects:await post('/api/projects',{action:'board',orgId:ids.alpha,projectId:ids.projectId,after:0,query:'',status:''}),
    chat:await post('/api/discussions',{action:'channels',orgId:ids.alpha})};
  },{alpha,projectId,repositoryId});
  assert.equal(state.native.status,200);assert.equal(state.projects.status,200);assert.equal(state.chat.status,200);
  assert.equal(state.native.value.subjectId,users[0].ownerId);
  assert.equal(state.projects.value.subjectId,users[0].ownerId);
  await a.goto('https://studio.veyrost.com/inbox');
  await a.getByText('Up to date.',{exact:true}).waitFor();
  await a.getByRole('button',{name:'Combined Alpha',exact:true}).click();
  await a.getByText('Up to date.',{exact:true}).waitFor();
  assert.ok(await a.locator('#items article').filter({has:a.getByRole('heading',{name:'Combined issue',exact:true})}).count()>0);
  assert.equal((await a.locator('#items').textContent()).includes('Persisted through composed backend'),false);
  const beforeMark=await a.locator('#items article').filter({has:a.getByRole('heading',{name:'Combined issue',exact:true})}).first();
  await beforeMark.getByRole('button',{name:'Mark this and earlier source activity read',exact:true}).click();
  await a.getByText('Up to date.',{exact:true}).waitFor();

  const anonymousContext=await browser.newContext({viewport:{width:360,height:820},locale:'en-US'});contexts.push(anonymousContext);
  await anonymousContext.route('**/*',async route=>{
   const req=route.request();if(new URL(req.url()).origin!=='https://studio.veyrost.com'){external++;return route.abort();}
   assert.equal((await req.allHeaders()).cookie,undefined);
   const raw=req.postDataBuffer(),response=await published.fetch(new Request(req.url(),{method:req.method(),headers:await req.allHeaders(),...(raw?{body:raw}:{})}));
   await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
  });
  const anonymous=await anonymousContext.newPage();anonymous.on('pageerror',error=>errors.push(error.message));
  await anonymous.goto('https://studio.veyrost.com/public-repositories');
  await anonymous.getByText('Ready',{exact:true}).waitFor();
  await anonymous.getByRole('link',{name:'combined-developer/combined-release',exact:true}).click();
  await anonymous.getByText('Ready',{exact:true}).waitFor();
  await anonymous.getByLabel('Branch',{exact:true}).selectOption('refs/heads/browser-work');
  await anonymous.getByText('Ready',{exact:true}).waitFor();
  await anonymous.getByRole('button',{name:'README.md',exact:true}).click();
  await anonymous.getByText('Ready',{exact:true}).waitFor();
  await anonymous.getByRole('heading',{name:'Composed canonical draft',exact:true}).waitFor();
  assert.equal((await anonymous.locator('#content').textContent()).includes('Later browser commit'),false);
  const publicStatus=await anonymous.evaluate(async path=>(await fetch(path,{credentials:'omit'})).status,publicPath);
  assert.equal(publicStatus,200);assert.equal((await anonymousContext.cookies()).length,0);
  // The fixture gateway invalidates this exact Studio session; no Account
  // delivery or provider callback is simulated as a production verification.
  await c.getByRole('button',{name:'Sign out of Studio',exact:true}).click();
  await c.getByText('Signed out of Studio.',{exact:true}).waitFor();
  assert.equal(active.has(users[2].sessionId),false);
  const denied=await c.evaluate(async()=>{const r=await fetch('/api/profile',{method:'POST',headers:{'Content-Type':'application/json'},body:'{"action":"get"}'});return r.status;});
  assert.equal(denied,401);
  assert.equal(await a.evaluate(()=>localStorage.length+sessionStorage.length),0);
  assert.equal(external,0);assert.deepEqual(errors,[]);
  console.log('PASS combined Chromium navigation/TG/RU/EN/axe, persisted private binary import and canonical browser commit, shared comment/private inbox and anonymous pinned README with no session cookie');
  return {canonicalText,importBrowserId};
 }finally{for(const context of contexts)await context.close();await browser.close();await rm(root,{recursive:true,force:true});}
}
