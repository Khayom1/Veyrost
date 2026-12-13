import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
const origin='https://studio.veyrost.com',requestId='A'.repeat(43),projectId='22222222-2222-4222-8222-222222222222',proposalId='33333333-3333-4333-8333-333333333333',grantId='44444444-4444-4444-8444-444444444444';
const ui=await readFile(new URL('../studio/mcp-owner-ui.mjs',import.meta.url),'utf8');
const css=await readFile(new URL('../studio/mcp-owner-ui.css',import.meta.url),'utf8');
const browser=await chromium.launch({headless:true});
try{
 for(const viewport of [{width:1280,height:800},{width:390,height:844},{width:320,height:720}]){
  const context=await browser.newContext({viewport}),page=await context.newPage(),calls=[],errors=[];
  let stale=false;
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url());
   if(url.origin!==origin)return route.abort();
   if(url.pathname==='/fixture')return route.fulfill({contentType:'text/html',body:'<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/fixture-ui.css"><main id="root"></main></html>'});
   if(url.pathname==='/fixture-ui.css')return route.fulfill({contentType:'text/css',body:css});
   if(url.pathname==='/fixture-ui.mjs')return route.fulfill({contentType:'text/javascript',body:ui});
   if(req.method()!=='POST')return route.abort();
   assert.equal(req.headers().authorization,'Bearer fixture-owner');
   const args=req.postDataJSON();calls.push({path:url.pathname,args});
   let body;
   if(url.pathname==='/api/mcp-oauth/inspect')body={ok:true,clientId:'fixture-client',redirectUri:'https://client.example.test/callback',resource:origin+'/mcp',expiresAt:Date.now()+600000,scopes:['studio:project:read','studio:project:propose'],projects:[{projectId,name:'<img src=x onerror=alert(1)>',revision:1}]};
   else if(url.pathname==='/api/mcp-oauth/decide')body={ok:true,redirect:'https://client.example.test/callback?code='+requestId+'&state=fixture&iss='+encodeURIComponent(origin+'/mcp-oauth')};
   else if(url.pathname==='/api/mcp-oauth/grants')body=args.action==='list'?{ok:true,grants:[{grantId,projectId,clientId:'fixture-client',scopes:['studio:project:read'],expiresAt:Date.now()+600000,revoked:false}]}:{ok:true,revoked:true};
   else if(url.pathname==='/api/mcp-review')body={ok:true,projectId,proposalId,stale,digest:'a'.repeat(64),changes:[{path:'a.html',before:'original',after:'<script>window.injected=true</script>'}]};
   else if(url.pathname==='/api/mcp-review/decision')body={ok:true,state:args.decision==='approve'?'approved':'rejected'};
   else return route.abort();
   return route.fulfill({contentType:'application/json',body:JSON.stringify(body)});
  });
  await page.goto(origin+'/fixture');
  await page.evaluate(async({requestId,projectId,proposalId})=>{
   const mod=await import('/fixture-ui.mjs'),root=document.getElementById('root'),api=mod.createOwnerApi({getOwnerToken:async()=> 'fixture-owner'});
   window.mountConsent=locale=>mod.mountConsent(root,{api,requestId,locale,navigate:url=>window.destination=url});
   window.mountGrants=()=>mod.mountGrantManager(root,{api});
   window.mountReview=()=>mod.mountProposalReview(root,{api,projectId,proposalId});
   await window.mountConsent('en');
  },{requestId,projectId,proposalId});
  const approve=page.getByRole('button',{name:'Authorize',exact:true});
  assert.equal(await approve.isDisabled(),true);
  assert.ok((await approve.boundingBox()).height>=44);
  await page.keyboard.press('Tab');
  const focus=await page.evaluate(()=>({tag:document.activeElement.tagName,outline:getComputedStyle(document.activeElement).outlineStyle}));
  assert.equal(focus.tag,'SELECT');assert.equal(focus.outline,'solid');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.getByRole('combobox').selectOption(projectId);assert.equal(await approve.isDisabled(),true);
  await page.getByRole('checkbox').check();assert.equal(await approve.isEnabled(),true);
  assert.equal(await page.locator('img').count(),0);
  await approve.click();await page.waitForFunction(()=>!!window.destination);
  assert.equal(calls.filter(x=>x.path==='/api/mcp-oauth/decide').length,1);
  assert.equal(calls.find(x=>x.path==='/api/mcp-oauth/decide').args.projectId,projectId);
  for(const [locale,title] of [['tg','Иҷозати пайвастшавӣ'],['ru','Разрешение подключения']]){
   await page.evaluate(locale=>window.mountConsent(locale),locale);
   assert.equal(await page.getByRole('heading',{level:1}).textContent(),title);assert.equal(await page.locator('#root').getAttribute('lang'),locale);
  }
  await page.evaluate(()=>window.mountGrants());await page.getByRole('button',{name:'Revoke access'}).click();
  await page.waitForFunction(()=>document.querySelector('[role=status]').textContent==='Access revoked.');
  assert.equal(calls.find(x=>x.args.action==='revoke').args.grantId,grantId);
  stale=true;await page.evaluate(()=>window.mountReview());await page.getByRole('checkbox').check();
  assert.equal(await page.getByRole('button',{name:'Approve changes'}).isDisabled(),true);
  assert.equal(await page.locator('pre').last().textContent(),'<script>window.injected=true</script>');
  assert.equal(await page.evaluate(()=>window.injected),undefined);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.emulateMedia({colorScheme:'dark'});assert.equal(await page.locator('#root').evaluate(el=>getComputedStyle(el).colorScheme),'dark');
  await page.emulateMedia({colorScheme:'light'});
  stale=false;await page.evaluate(()=>window.mountReview());
  assert.equal(await page.getByRole('button',{name:'Approve changes'}).isDisabled(),true);
  await page.getByRole('checkbox').check();await page.getByRole('button',{name:'Approve changes'}).click();
  await page.waitForFunction(()=>document.querySelector('[role=status]').textContent==='Changes approved.');
  const decision=calls.find(x=>x.path==='/api/mcp-review/decision');
  assert.equal(decision.args.reviewedDigest,'a'.repeat(64));assert.equal(decision.args.decision,'approve');
  assert.deepEqual(errors,[]);await context.close();
 }
 console.log('Studio MCP owner UI smoke: desktop and mobile passed');
}finally{await browser.close()}
