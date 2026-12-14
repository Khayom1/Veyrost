import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {mkdtemp,mkdir,rm} from 'node:fs/promises';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url),{chromium}=require('playwright');
export async function productIntegrationBrowserAcceptance({backend,users,tokens,active,alpha,projectId,repositoryId}){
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
  for(const [language,title]of [['tg','Муҳити таҳиягар'],['ru','Среда разработчика'],['en','Developer workspace']]){
   await a.getByLabel('Language',{exact:true}).selectOption(language);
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
  assert.deepEqual(links,['/git-repositories','/git-workspace','/git-collaboration','/organizations','/projects','/discussions','/profile']);
  for(const path of links){
   const response=await a.goto('https://studio.veyrost.com'+path);
   assert.equal(response.status(),200,path);
   assert.match(response.headers()['cache-control'],/no-store/);
   await a.waitForFunction(()=>[...document.scripts].filter(s=>s.src).length===1);
  }
  await a.goto('https://studio.veyrost.com/projects');
  await b.getByRole('link',{name:'Projects and issues',exact:true}).focus();await b.keyboard.press('Enter');
  const idle=page=>page.getByText('Saved and up to date.',{exact:true}).waitFor();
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
  // The fixture gateway invalidates this exact Studio session; no Account
  // delivery or provider callback is simulated as a production verification.
  await c.getByRole('button',{name:'Sign out of Studio',exact:true}).click();
  await c.getByText('Signed out of Studio.',{exact:true}).waitFor();
  assert.equal(active.has(users[2].sessionId),false);
  const denied=await c.evaluate(async()=>{const r=await fetch('/api/profile',{method:'POST',headers:{'Content-Type':'application/json'},body:'{"action":"get"}'});return r.status;});
  assert.equal(denied,401);
  assert.equal(await a.evaluate(()=>localStorage.length+sessionStorage.length),0);
  assert.equal(external,0);assert.deepEqual(errors,[]);
  console.log('PASS combined Chromium navigation, TG/RU/EN and axe, real cross-user project comment, common Account actor and gateway logout binding');
 }finally{for(const context of contexts)await context.close();await browser.close();await rm(root,{recursive:true,force:true});}
}
