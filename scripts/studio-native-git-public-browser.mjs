import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {mkdtemp,mkdir,rm,readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const require=createRequire(import.meta.url),{chromium}=require('playwright');
export async function publicGitBrowserAcceptance({backend,users,active,ownId,namespaces,listing}){
 const scratch=await mkdtemp('/tmp/public-git-browser-'),contexts=[];let browser,external=0,hold=null;
 await mkdir(scratch+'/config');await mkdir(scratch+'/cache');
 const errors=[],axe=readFileSync(require.resolve('axe-core/axe.min.js'),'utf8');
 let tamper=false,downloads=0;
 try{
  browser=await chromium.launch({headless:true,executablePath:process.env.STUDIO_CHROMIUM_PATH||'/usr/bin/chromium',
   env:{...process.env,XDG_CONFIG_HOME:scratch+'/config',XDG_CACHE_HOME:scratch+'/cache'},args:['--no-sandbox','--disable-dev-shm-usage']});
  async function context(key){
   const c=await browser.newContext({viewport:{width:360,height:850},locale:'en-US',acceptDownloads:true});contexts.push(c);
   await c.addInitScript({content:axe});
   await c.addInitScript(()=>{
    const original=window.fetch.bind(window);
    window.publicGitFixtureFault={kind:null,pulls:0,cancelled:0,release:null};
    window.fetch=async(input,init)=>{
     const response=await original(input,init),fault=window.publicGitFixtureFault;
     let body;try{body=JSON.parse(init?.body||'null')}catch{}
     const url=String(input);
     const targeted=response.ok&&(
      (['json-overflow','json-length','invalid-utf8','hold'].includes(fault.kind)&&body?.action==='list')||
      (['raw-overflow','raw-length'].includes(fault.kind)&&body?.operation==='raw')||
      (fault.kind==='bundle-overflow'&&url.endsWith('/bundle')));
     if(!targeted)return response;
     const kind=fault.kind;fault.kind=null;fault.pulls=0;fault.cancelled=0;
     if(kind==='hold')return new Promise(resolve=>{fault.release=()=>{fault.release=null;resolve(response)}});
     const headers=new Headers(response.headers);
     try{void response.body?.cancel()?.catch(()=>{})}catch{}
     if(kind==='invalid-utf8'){
      headers.delete('content-length');
      const a=new TextEncoder().encode('{"namespace":"'),b=new TextEncoder().encode('","repositories":[],"publications":[],"publishingEnabled":false}');
      const bytes=new Uint8Array(a.length+1+b.length);bytes.set(a);bytes[a.length]=255;bytes.set(b,a.length+1);
      return new Response(bytes,{headers});
     }
     if(kind==='json-overflow')headers.delete('content-length');
     if(kind==='json-length')headers.set('content-length','524289');
     if(kind==='raw-length')headers.set('content-length','4194305');
     const size=kind==='json-overflow'?65536:kind==='bundle-overflow'?1048576:['json-length','raw-length'].includes(kind)?64:Number(headers.get('content-length'));
     return new Response(new ReadableStream({
      pull(controller){fault.pulls++;if(fault.pulls>20){controller.close();return}controller.enqueue(new Uint8Array(size).fill(32))},
      cancel(){fault.cancelled++}
     }),{headers});
    };
   });
   if(key)await c.addCookies([{name:'fixture',value:key,url:'https://studio.veyrost.com',secure:true,httpOnly:true,sameSite:'Lax'}]);
   await c.route('**/*',async route=>{
    const request=route.request();
    if(new URL(request.url()).origin!=='https://studio.veyrost.com'){external++;return route.abort()}
    const raw=request.postDataBuffer(),input=raw?JSON.parse(raw):null;
    const response=await backend.fetch(new Request(request.url(),{method:request.method(),headers:await request.allHeaders(),...(raw?{body:raw}:{})}));
    let body=Buffer.from(await response.arrayBuffer());const headers=Object.fromEntries(response.headers);
    if(tamper&&input?.operation==='raw'&&response.ok){
     tamper=false;body=Buffer.alloc(body.length,90);headers['x-veyrost-content-sha256']=createHash('sha256').update(body).digest('hex');
    }
    if(hold&&input?.action==='list'){
     const pending=hold;hold=null;pending.enter();await pending.gate;
    }
    try{await route.fulfill({status:response.status,headers,body})}catch{}
   });
   const p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));p.on('download',()=>{downloads++});return {c,p};
  }
  const a=await context('a'),b=await context('b'),anon=await context(null),page=a.p;
  const idle=p=>p.waitForFunction(()=>['Ready','Готово','Омода'].includes(document.querySelector('#status')?.textContent));
  const response=await page.goto('https://studio.veyrost.com/git-publication');await idle(page);
  assert.match(response.headers()['content-security-policy'],/script-src 'self'/);assert.equal(response.headers()['content-security-policy'].includes('unsafe-inline'),false);
  await page.getByLabel('Select a repository',{exact:true}).selectOption(ownId);
  await page.getByRole('button',{name:'Inspect repository',exact:true}).click();await idle(page);
  await page.getByLabel('Repository URL name',{exact:true}).fill('browser-public');
  await page.getByLabel('Public title',{exact:true}).fill('Browser <img src=x onerror=alert(1)> title');
  await page.getByLabel('Type the exact confirmation',{exact:true}).fill('PUBLISH ALL HISTORY '+namespaces.a+'/browser-public');
  await page.getByRole('button',{name:'Publish all bundled history',exact:true}).click();await idle(page);
  const created=(await listing('a')).publications.find(p=>p.slug==='browser-public');assert.ok(created?.active);
  assert.equal(await page.locator('img').count(),0);
  await b.p.goto('https://studio.veyrost.com/git-publication');await idle(b.p);
  assert.equal(await b.p.getByRole('heading',{name:namespaces.a+'/browser-public',exact:true}).count(),0);
  const invalid=await b.p.evaluate(async p=>{
   const r=await fetch('/api/git-publication',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'withdraw',publicationId:p.publicationId,revision:p.revision})});return r.status;
  },created);assert.equal(invalid,403);

  for(const [language,title] of [['tg','Нусхаҳои оммавии Git'],['ru','Публичные снимки Git'],['en','Public Git snapshots']]){
   await page.getByLabel('Language',{exact:true}).selectOption(language);await idle(page);
   assert.equal(await page.getByRole('heading',{name:title,exact:true}).count(),1);
   const result=await page.evaluate(async()=>axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}}));
   assert.deepEqual(result.violations.map(v=>({id:v.id,impact:v.impact})),[]);
  }
  for(const width of [320,360,768,1280]){
   await page.setViewportSize({width,height:850});
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  }
  await page.getByRole('button',{name:'Refresh',exact:true}).focus();await page.keyboard.press('Enter');await idle(page);
  assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);

  await anon.p.goto('https://studio.veyrost.com/public-repositories');await idle(anon.p);
  assert.equal(await anon.p.getByRole('link',{name:namespaces.a+'/browser-public',exact:true}).count(),1);
  await anon.p.getByLabel('Search',{exact:true}).fill('browser-public');
  await anon.p.getByRole('button',{name:'Search',exact:true}).click();await idle(anon.p);
  await anon.p.getByRole('link',{name:namespaces.a+'/browser-public',exact:true}).click();await idle(anon.p);
  assert.equal(await anon.p.locator('img').count(),0);
  await anon.p.getByRole('button',{name:'README.md',exact:true}).click();await idle(anon.p);
  assert.equal(await anon.p.getByRole('heading',{name:'README preview',exact:true}).count(),1);
  assert.equal(await anon.p.getByText('<script>window.publicGitXss=1</script>',{exact:true}).count(),1);
  assert.equal(await anon.p.evaluate(()=>window.publicGitXss),undefined);
  const rawDownload=anon.p.waitForEvent('download');
  await anon.p.getByRole('button',{name:'Download verified raw file',exact:true}).click();
  const raw=await rawDownload,rawPath=await raw.path();assert.match(raw.suggestedFilename(),/^[a-f0-9]{40}\.bin$/);
  const bytes=await readFile(rawPath);assert.ok(bytes.includes(Buffer.from('needle.*')));await idle(anon.p);
  const before=downloads;tamper=true;
  await anon.p.getByRole('button',{name:'Download verified raw file',exact:true}).click();
  await anon.p.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('Request rejected'));
  assert.equal(downloads,before);
  await anon.p.getByRole('button',{name:'Refresh',exact:true}).click();await idle(anon.p);
  const bundleDownload=anon.p.waitForEvent('download');
  await anon.p.getByRole('button',{name:'Download verified Git bundle',exact:true}).click();const bundle=await bundleDownload;
  const bundleBytes=await readFile(await bundle.path());
  assert.equal(bundle.suggestedFilename(),createHash('sha256').update(bundleBytes).digest('hex')+'.bundle');await idle(anon.p);
  await anon.p.getByRole('button',{name:'binary.dat',exact:true}).click();await idle(anon.p);
  assert.equal(await anon.p.getByText('Binary or large file: use the verified download.',{exact:true}).count(),1);
  await anon.p.getByRole('button',{name:'Commit history',exact:true}).click();await idle(anon.p);
  assert.ok(await anon.p.locator('pre').filter({hasText:'Original binary and inert README'}).count()>0);
  await anon.p.getByLabel('Literal content search',{exact:true}).fill('needle.*');
  await anon.p.getByRole('button',{name:'Search',exact:true}).click();await idle(anon.p);
  assert.ok(await anon.p.locator('pre').filter({hasText:'Literal needle.* content.'}).count()>0);
  await anon.p.getByLabel('Report details',{exact:true}).fill('Browser persisted report');
  await anon.p.getByRole('button',{name:'Submit report',exact:true}).click();await idle(anon.p);
  assert.equal(await anon.p.getByText('Report persisted for the publisher. No external notification or automatic takedown is claimed.',{exact:true}).count(),1);
  assert.equal(external,0);
  const publicAxe=await anon.p.evaluate(async()=>axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}}));
  assert.deepEqual(publicAxe.violations.map(v=>({id:v.id,impact:v.impact})),[]);
  const text=await anon.p.locator('body').innerText();for(const u of Object.values(users))assert.equal(text.includes(u.ownerId),false);
  assert.equal(text.includes('PRIVATE_PROFILE_ONLY'),false);

  // Actual browser ReadableStreams deliberately understate/omit length.
  // The bounded reader must cancel before consuming the entire injected body.
  await anon.p.getByRole('button',{name:'Refresh',exact:true}).click();await idle(anon.p);
  await anon.p.getByRole('button',{name:'README.md',exact:true}).click();await idle(anon.p);
  const beforeFaults=downloads;
  await anon.p.evaluate(()=>{window.publicGitFixtureFault.kind='raw-length'});
  await anon.p.getByRole('button',{name:'Download verified raw file',exact:true}).click();
  await anon.p.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('Request rejected'));
  assert.ok(await anon.p.evaluate(()=>window.publicGitFixtureFault.cancelled>0));
  assert.equal(downloads,beforeFaults);
  await anon.p.evaluate(()=>{window.publicGitFixtureFault.kind='raw-overflow'});
  await anon.p.getByRole('button',{name:'Download verified raw file',exact:true}).click();
  await anon.p.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('Request rejected'));
  let fault=await anon.p.evaluate(()=>({pulls:window.publicGitFixtureFault.pulls,cancelled:window.publicGitFixtureFault.cancelled}));
  assert.ok(fault.cancelled>0&&fault.pulls<6);assert.equal(downloads,beforeFaults);
  await anon.p.getByRole('button',{name:'Refresh',exact:true}).click();await idle(anon.p);
  await anon.p.evaluate(()=>{window.publicGitFixtureFault.kind='bundle-overflow'});
  await anon.p.getByRole('button',{name:'Download verified Git bundle',exact:true}).click();
  await anon.p.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('Request rejected'));
  fault=await anon.p.evaluate(()=>({pulls:window.publicGitFixtureFault.pulls,cancelled:window.publicGitFixtureFault.cancelled}));
  assert.ok(fault.cancelled>0&&fault.pulls<8);assert.equal(downloads,beforeFaults);
  await page.evaluate(()=>{window.publicGitFixtureFault.kind='json-length'});
  await page.getByRole('button',{name:'Refresh',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('Request rejected'));
  assert.ok(await page.evaluate(()=>window.publicGitFixtureFault.cancelled>0));
  assert.equal(await page.locator('#content').innerText(),'');
  await page.evaluate(()=>{window.publicGitFixtureFault.kind='json-overflow'});
  await page.getByRole('button',{name:'Refresh',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('Request rejected'));
  fault=await page.evaluate(()=>({pulls:window.publicGitFixtureFault.pulls,cancelled:window.publicGitFixtureFault.cancelled}));
  assert.ok(fault.cancelled>0&&fault.pulls<12);assert.equal(await page.locator('#content').innerText(),'');
  await page.evaluate(()=>{window.publicGitFixtureFault.kind='invalid-utf8'});
  await page.getByRole('button',{name:'Refresh',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('Request rejected'));
  assert.equal(await page.locator('#content').innerText(),'');
  await page.getByRole('button',{name:'Refresh',exact:true}).click();await idle(page);

  // Keep the real sixty-second product deadline; the host deliberately holds
  // an already-authorized result. A late release must not populate a new view.
  await page.evaluate(()=>{window.publicGitFixtureFault.kind='hold'});
  await page.getByRole('button',{name:'Refresh',exact:true}).click();
  await page.waitForFunction(()=>typeof window.publicGitFixtureFault.release==='function');
  const began=Date.now();
  await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('Request rejected'),null,{timeout:70000});
  assert.ok(Date.now()-began>=55000&&Date.now()-began<70000);
  assert.equal(await page.locator('#content').innerText(),'');
  await page.evaluate(()=>window.publicGitFixtureFault.release());
  assert.equal(await page.locator('#content').innerText(),'');
  await page.getByRole('button',{name:'Refresh',exact:true}).click();await idle(page);
  console.log('PASS browser streamed JSON/raw/bundle ceilings, fatal UTF-8, actual task deadline and late-response suppression');

  let enter,release;
  const entered=new Promise(r=>{enter=r}),gate=new Promise(r=>{release=r});hold={enter,gate};
  await page.getByRole('button',{name:'Refresh',exact:true}).click();await entered;
  await page.evaluate(()=>dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})));
  release();
  await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('Private view cleared'));
  assert.equal(await page.locator('#content').innerText(),'');
  await page.evaluate(()=>dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
  assert.equal(await page.locator('#content').innerText(),'');
  await page.getByRole('button',{name:'Refresh',exact:true}).click();await idle(page);
  active.delete(users.a.sessionId);await page.getByRole('button',{name:'Refresh',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('Request rejected'));
  assert.equal(await page.locator('#content').innerText(),'');active.add(users.a.sessionId);

  await page.getByRole('button',{name:'Refresh',exact:true}).click();await idle(page);
  const article=page.getByRole('article').filter({has:page.getByRole('heading',{name:namespaces.a+'/browser-public',exact:true})});
  await article.getByRole('button',{name:'Withdraw public access',exact:true}).click();await idle(page);
  assert.equal((await listing('a')).publications.find(p=>p.publicationId===created.publicationId).active,false);
  const gone=await anon.p.goto('https://studio.veyrost.com/public-repositories/'+namespaces.a+'/browser-public');assert.equal(gone.status(),404);
  assert.deepEqual(errors,[]);
 }finally{
  for(const c of contexts)await c.close();if(browser)await browser.close();await rm(scratch,{recursive:true,force:true});
 }
}
