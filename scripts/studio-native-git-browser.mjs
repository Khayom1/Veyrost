// Browser behavior only: all network routes and account data are synthetic.
// Native Git/PostgreSQL behavior is covered by the separate TLS acceptance.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createNativeGitApp} from '../studio/native-git-app.mjs';
const require=createRequire(import.meta.url);
let chromium;try{({chromium}=require('playwright'))}catch{({chromium}=require('playwright-core'))}
const app=createNativeGitApp({enabled:true,origin:'https://git.example.invalid',store:{list(){},create(){}},
 broker:{issue(){}},admit:async()=>true,verifyBrowserSession:async()=>null});
const browser=await chromium.launch({headless:true,...(process.env.STUDIO_CHROMIUM_PATH?{executablePath:process.env.STUDIO_CHROMIUM_PATH}:{})});
try{
 const page=await browser.newPage({locale:'en-US'}),repos=[];
 let denied=false,issued=0,lastGrant,hold=false,release,blocked;
 await page.addInitScript(()=>{
  const original=window.setTimeout.bind(window);window.fixtureExpiry=[];
  window.setTimeout=(fn,delay,...args)=>{
   if(delay>1000)window.fixtureExpiry.push(()=>fn(...args));
   return original(fn,delay,...args);
  };
 });
 await page.route('**/*',async route=>{
  const request=route.request(),url=new URL(request.url());
  if(url.origin!=='https://studio.veyrost.com'){await route.abort();return}
  if(url.pathname==='/api/native-git'){
   const input=request.postDataJSON();
   if(denied){await route.fulfill({status:401,body:''});return}
   let value;
   if(input.action==='list')value={repositories:repos};
   else if(input.action==='create'){
    const repositoryId='11111111-1111-4111-8111-111111111111';
    repos.push({repositoryId,name:input.name,revision:1,cloneUrl:'https://git.example.invalid/git/'+repositoryId+'.git',refs:{'refs/heads/main':'1'.repeat(40)}});
    value={repositoryId,revision:1};
   }else if(input.action==='grant'){
    lastGrant=input;issued++;value={secret:String.fromCharCode(64+issued).repeat(43),expiresAt:Date.now()+60000,revision:1};
    if(hold){blocked();await new Promise(resolve=>{release=resolve})}
   }else value={revoked:true};
   await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(value)});return;
  }
  const response=await app(new Request(request.url()));
  await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
 });
 const ready=()=>page.waitForFunction(()=>document.getElementById('controls')?.disabled===false&&document.getElementById('status').textContent==='');
 await page.goto('https://studio.veyrost.com/git-repositories');await ready();
 await page.locator('#name').fill('Browser fixture');await page.locator('#create').click();await ready();
 assert.equal(await page.locator('#repositories h2').textContent(),'Browser fixture');
 for(const [lang,label] of [['tg','Сохтани репозиторийи хусусӣ'],['ru','Создать приватный репозиторий'],['en','Create private repository']]){
  await page.locator('#language').selectOption(lang);await ready();
  assert.equal(await page.locator('html').getAttribute('lang'),lang);
  assert.equal(await page.locator('#create').textContent(),label);
 }
 await page.getByRole('button',{name:'Read password · 2 min',exact:true}).click();await ready();
 const old=await page.locator('input[type=password]').elementHandle();
 assert.equal(await old.evaluate(node=>node.value),'A'.repeat(43));
 await page.locator('section label input').fill('review');
 await page.getByRole('button',{name:'Single push password · 2 min',exact:true}).click();await ready();
 assert.equal(lastGrant.ref,'refs/heads/review');
 assert.equal(await old.evaluate(node=>node.value),'');
 await page.evaluate(()=>window.fixtureExpiry[0]());
 assert.equal(await page.locator('input[type=password]').inputValue(),'B'.repeat(43));
 const current=await page.locator('input[type=password]').elementHandle();
 denied=true;await page.locator('#refresh').click();
 await page.waitForFunction(()=>document.getElementById('status').textContent.includes('Sign in'));
 assert.equal(await page.locator('#repositories').textContent(),'');
 assert.equal(await current.evaluate(node=>node.value),'');
 denied=false;await page.goto('https://studio.veyrost.com/git-repositories');await ready();
 await page.getByRole('button',{name:'Read password · 2 min',exact:true}).click();await ready();
 const hiding=await page.locator('input[type=password]').elementHandle();
 await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide')));
 assert.equal(await page.locator('#repositories').textContent(),'');
 assert.equal(await hiding.evaluate(node=>node.value),'');
 await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));await ready();
 assert.equal(await page.locator('#repositories h2').count(),1);
 const blockedGrant=new Promise(resolve=>{blocked=resolve});hold=true;
 await page.getByRole('button',{name:'Read password · 2 min',exact:true}).click();await blockedGrant;
 await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide')));
 const received=page.waitForResponse(response=>response.url().endsWith('/api/native-git'));
 release();await (await received).finished();
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 assert.equal(await page.locator('#repositories').textContent(),'');
 assert.equal(await page.locator('input[type=password]').count(),0);
 console.log('PASS native Git browser create/list, TG/RU/EN, scoped grant, expiry replacement, authentication cleanup and pending-pagehide privacy');
}finally{await browser.close()}
