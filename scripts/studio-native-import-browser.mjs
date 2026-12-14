import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {mkdtemp,mkdir,rm} from 'node:fs/promises';
const require=createRequire(import.meta.url),{chromium}=require('playwright');
export async function importBrowserAcceptance({app,nativeApp,users,active,bundle,candidate,listing,evidence}){
 const root=await mkdtemp('/tmp/native-import-browser-');await mkdir(root+'/config');await mkdir(root+'/cache');
 const browser=await chromium.launch({headless:true,executablePath:process.env.STUDIO_CHROMIUM_PATH||'/usr/bin/chromium',
  env:{...process.env,XDG_CONFIG_HOME:root+'/config',XDG_CACHE_HOME:root+'/cache'},args:['--no-sandbox','--disable-dev-shm-usage']});
 const contexts=[],pages={},errors=[],createBodies=[];let external=0,dropCreate=false,hold=null,releaseHeld;
 const axe=readFileSync(require.resolve('axe-core/axe.min.js'),'utf8');
 try{
  for(const who of ['a','b','c']){
   const context=await browser.newContext({viewport:{width:360,height:840},locale:'en-US'});contexts.push(context);
   await context.addInitScript({content:axe});
   await context.addInitScript(()=>{
    const original=window.fetch.bind(window);window.importFault={kind:null,cancelled:0,pulls:0,release:null};
    window.fetch=async(input,init)=>{
     const response=await original(input,init),fault=window.importFault;let metadata;
     try{const value=init.body,size=new DataView(value.buffer,value.byteOffset,value.byteLength).getUint32(0);
      metadata=JSON.parse(new TextDecoder().decode(value.subarray(4,4+size)));}catch{}
     if(!fault.kind||!response.ok||metadata?.action!=='list')return response;
     const kind=fault.kind;fault.kind=null;fault.cancelled=0;fault.pulls=0;
     if(kind==='hold')return new Promise(resolve=>{fault.release=()=>{fault.release=null;resolve(response);};});
     try{void response.body?.cancel()?.catch(()=>{})}catch{}
     const headers=new Headers(response.headers);headers.delete('content-length');
     if(kind==='length')headers.set('content-length','65537');
     return new Response(new ReadableStream({
      pull(controller){fault.pulls++;if(fault.pulls>20){controller.close();return;}controller.enqueue(new Uint8Array(16384).fill(32));},
      cancel(){fault.cancelled++;}
     }),{status:200,headers});
    };
   });
   await context.addCookies([{name:'fixture',value:who,url:'https://studio.veyrost.com',secure:true,httpOnly:true,sameSite:'Lax'}]);
   await context.route('**/*',async route=>{
    const req=route.request();if(new URL(req.url()).origin!=='https://studio.veyrost.com'){external++;return route.abort();}
    const path=new URL(req.url()).pathname,raw=req.postDataBuffer(),metadata=path==='/api/native-import'&&raw&&raw.length>4?JSON.parse(raw.subarray(4,4+raw.readUInt32BE(0)).toString('utf8')):null;
    const handler=['/git-repositories','/native-git.js','/native-git.css','/api/native-git'].includes(path)?nativeApp:app.fetch;
    const response=await handler(new Request(req.url(),{method:req.method(),headers:await req.allHeaders(),...(raw?{body:raw}:{})}));
    let body=Buffer.from(await response.arrayBuffer());
    if(who==='c'&&metadata?.action==='create'){
     createBodies.push(metadata);if(dropCreate){dropCreate=false;return route.abort('failed');}
    }
    if(who==='c'&&hold&&metadata?.action==='list'){
     const item=hold;hold=null;item.enter();await item.gate;
     const parsed=JSON.parse(body);for(const receipt of parsed.imports)receipt.name='STALE IMPORT VIEW';body=Buffer.from(JSON.stringify(parsed));
    }
    try{await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body});}catch{}
   });
   const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));pages[who]=page;
   await page.goto('https://studio.veyrost.com/git-import');
  }
  const idle=page=>page.waitForFunction(()=>['Ready.','Готово.','Омода.'].includes(document.querySelector('#status')?.textContent)||
   document.querySelector('#status')?.textContent.startsWith('Private repository created.')||
   document.querySelector('#status')?.textContent.startsWith('The prior import receipt was recovered;'));
  await Promise.all(Object.values(pages).map(idle));const page=pages.c;
  // Inspection is bound to a server-verified Account identity. Switching the
  // HttpOnly Studio cookie in another tab must not submit the old candidate
  // under the new actor, even though both sessions and MFA are live.
  const switched=pages.a,switchName='Account switch fixture';
  await switched.getByLabel('New private repository name',{exact:true}).fill(switchName);
  await switched.getByLabel('Local Git bundle',{exact:true}).setInputFiles({name:'identity.bundle',mimeType:'application/octet-stream',buffer:bundle});
  await switched.getByRole('button',{name:'Inspect bundle',exact:true}).click();await idle(switched);
  await switched.getByLabel('Type the exact confirmation',{exact:true}).fill('IMPORT PRIVATE '+switchName);
  const beforeSwitch=await evidence(),bBefore=(await listing('b')).imports.length;
  await contexts[0].addCookies([{name:'fixture',value:'b',url:'https://studio.veyrost.com',secure:true,httpOnly:true,sameSite:'Lax'}]);
  await switched.getByRole('button',{name:'Create private repository',exact:true}).click();
  await switched.getByText('The signed-in Account changed. Select the file and inspect it again in the intended account before importing.',{exact:true}).waitFor();
  assert.deepEqual(await evidence(),beforeSwitch);assert.equal((await listing('b')).imports.length,bBefore);
  assert.equal(await switched.locator('#candidate').innerText(),'');assert.equal(await switched.locator('#receipts article').count(),0);
  const explicitName='Explicit current Account import';
  await switched.getByLabel('New private repository name',{exact:true}).fill(explicitName);
  await switched.getByLabel('Local Git bundle',{exact:true}).setInputFiles({name:'identity.bundle',mimeType:'application/octet-stream',buffer:bundle});
  await switched.getByRole('button',{name:'Inspect bundle',exact:true}).click();await idle(switched);
  await switched.getByLabel('Type the exact confirmation',{exact:true}).fill('IMPORT PRIVATE '+explicitName);
  await switched.getByRole('button',{name:'Create private repository',exact:true}).click();await idle(switched);
  assert.equal((await listing('b')).imports.length,bBefore+1);
  const explicit=(await listing('b')).imports.find(r=>r.name===explicitName);assert.ok(explicit);
  assert.equal((await listing('a')).imports.some(r=>r.repositoryId===explicit.repositoryId),false);
  await contexts[0].addCookies([{name:'fixture',value:'a',url:'https://studio.veyrost.com',secure:true,httpOnly:true,sameSite:'Lax'}]);
  await switched.goto('https://studio.veyrost.com/git-import');await idle(switched);
  console.log('PASS actual browser Account A inspection then live Account B switch rejects without persistence; fresh explicit B inspection creates only B repository');
  const otherIds=[...(await listing('a')).imports,...(await listing('b')).imports].map(r=>r.repositoryId);
  for(const id of otherIds)assert.equal((await page.locator('body').innerText()).includes(id),false);
  const name='Browser <img src=x> import';
  await page.getByLabel('New private repository name',{exact:true}).fill(name);
  await page.getByLabel('Local Git bundle',{exact:true}).setInputFiles({name:'private.bundle',mimeType:'application/octet-stream',buffer:bundle});
  await page.getByRole('button',{name:'Inspect bundle',exact:true}).click();await idle(page);
  assert.ok((await page.locator('#candidate').innerText()).includes(candidate.digest));
  assert.equal(await page.locator('img').count(),0);
  await page.getByLabel('Type the exact confirmation',{exact:true}).fill('IMPORT PRIVATE '+name);
  const before=await evidence();dropCreate=true;
  await page.getByRole('button',{name:'Create private repository',exact:true}).click();
  await page.getByText('The result is uncertain. Refresh receipts or retry the same import; the request ID prevents duplicates.',{exact:true}).waitFor();
  assert.equal((await evidence()).receipts,before.receipts+1);
  assert.equal(await page.getByLabel('New private repository name',{exact:true}).evaluate(n=>n.readOnly),true);
  assert.equal(await page.getByLabel('Local Git bundle',{exact:true}).isDisabled(),true);
  await page.getByRole('button',{name:'Retry the same import',exact:true}).click();await idle(page);
  assert.equal(createBodies.length,2);assert.deepEqual(createBodies[0],createBodies[1]);
  const retained=await listing('c');assert.equal(retained.imports.length,1);const receipt=retained.imports[0];
  assert.equal(receipt.name,name);assert.equal(receipt.digest,candidate.digest);assert.deepEqual(receipt.refs,candidate.refs);
  assert.equal((await evidence()).receipts,before.receipts+1);assert.equal(await page.locator('img').count(),0);
  assert.equal(await page.locator('#candidate').innerText(),'');
  assert.equal(await page.getByLabel('New private repository name',{exact:true}).evaluate(n=>n.readOnly),false);
  await pages.a.getByRole('button',{name:'Refresh import receipts',exact:true}).click();await idle(pages.a);
  assert.equal((await pages.a.locator('#receipts').innerText()).includes(receipt.repositoryId),false);
  console.log('PASS actual browser local-file inspection/private import and lost-response replay with one durable repository, exact request identity and no cross-user receipt visibility');

  for(const[lang,title]of [['tg','Воридоти Git bundle-и хусусӣ'],['ru','Импорт приватного Git bundle'],['en','Import a private Git bundle']]){
   await page.getByLabel('Language',{exact:true}).selectOption(lang);
   await page.getByRole('heading',{level:1,name:title,exact:true}).waitFor();
   for(const width of[320,360,768,1280]){
    await page.setViewportSize({width,height:840});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),true);
   }
   const violations=await page.evaluate(async()=>{const out=await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa']}});
    return out.violations.map(v=>({id:v.id,impact:v.impact}));});assert.deepEqual(violations,[]);
  }
  await page.getByRole('button',{name:'Refresh import receipts',exact:true}).focus();await page.keyboard.press('Enter');await idle(page);
  assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
  const repositoriesLink=page.getByRole('link',{name:'Open repositories',exact:true});assert.equal(await repositoriesLink.getAttribute('href'),'/git-repositories');
  const navigation=page.waitForResponse(r=>new URL(r.url()).pathname==='/git-repositories'&&r.request().isNavigationRequest());
  await repositoriesLink.click();assert.equal((await navigation).status(),200);await page.getByRole('heading',{level:1,name:'Git',exact:true}).waitFor();
  await page.getByRole('heading',{level:2,name,exact:true}).waitFor();
  await page.goto('https://studio.veyrost.com/git-import');await idle(page);
  const beforeCorrupt=await evidence();
  await page.getByLabel('Local Git bundle',{exact:true}).setInputFiles({name:'corrupt.bundle',mimeType:'text/plain',buffer:Buffer.alloc(32)});
  await page.getByRole('button',{name:'Inspect bundle',exact:true}).click();
  await page.getByText('The bundle is corrupted, incomplete or fails bounded Git validation.',{exact:true}).waitFor();
  assert.deepEqual(await evidence(),beforeCorrupt);assert.equal(await page.locator('#candidate').innerText(),'');
  await page.getByRole('button',{name:'Start another import',exact:true}).click();

  for(const kind of['length','overflow']){
   await page.evaluate(value=>{window.importFault.kind=value;},kind);
   await page.getByRole('button',{name:'Refresh import receipts',exact:true}).click();
   await page.getByText('The result is uncertain. Refresh receipts or retry the same import; the request ID prevents duplicates.',{exact:true}).waitFor();
   const fault=await page.evaluate(()=>({pulls:window.importFault.pulls,cancelled:window.importFault.cancelled}));
   assert.ok(fault.cancelled>0);if(kind==='overflow')assert.ok(fault.pulls<10);
  }
  await page.getByRole('button',{name:'Refresh import receipts',exact:true}).click();await idle(page);
  // Actual sixty-five second task deadline; an already-authorized host result
  // deliberately ignores abort. Late delivery must not restore stale state.
  await page.evaluate(()=>{window.importFault.kind='hold';});
  await page.getByRole('button',{name:'Refresh import receipts',exact:true}).click();
  await page.waitForFunction(()=>typeof window.importFault.release==='function');
  const started=Date.now();
  await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('The result is uncertain.'),null,{timeout:75000});
  assert.ok(Date.now()-started>=60000&&Date.now()-started<75000);
  await page.evaluate(()=>window.importFault.release());
  await page.getByRole('button',{name:'Refresh import receipts',exact:true}).click();await idle(page);

  let enter;const entered=new Promise(resolve=>{enter=resolve;}),gate=new Promise(resolve=>{releaseHeld=resolve;});hold={enter,gate};
  await page.getByRole('button',{name:'Refresh import receipts',exact:true}).click();await entered;
  assert.equal(await page.getByLabel('New private repository name',{exact:true}).evaluate(n=>n.readOnly),true);
  await page.evaluate(()=>dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})));
  assert.equal(await page.locator('#receipts').innerText(),'');assert.equal(await page.locator('#candidate').innerText(),'');
  await page.evaluate(()=>dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));await idle(page);
  releaseHeld();await page.waitForTimeout(50);
  assert.equal((await page.locator('body').innerText()).includes('STALE IMPORT VIEW'),false);
  assert.ok((await page.locator('#receipts').innerText()).includes(receipt.repositoryId));
  active.delete(users.c.sessionId);
  await page.getByRole('button',{name:'Refresh import receipts',exact:true}).click();
  await page.getByText('The live session or recent MFA is unavailable. Sign in and refresh.',{exact:true}).waitFor();
  assert.equal(await page.locator('#receipts article').count(),0);assert.equal(await page.locator('#candidate').innerText(),'');
  active.add(users.c.sessionId);
  assert.equal(external,0);assert.deepEqual(errors,[]);
  console.log('PASS TG/RU/EN, literal XSS names, axe/mobile/keyboard, corrupt import denial, bounded streamed replies, real task deadline, private page restoration and revoked session clearing');
  return receipt;
 }finally{releaseHeld?.();for(const context of contexts)await context.close();await browser.close();await rm(root,{recursive:true,force:true});}
}
