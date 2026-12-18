// Actual Chromium -> native API -> real Git objects. Session/storage fixture is
// synthetic; the separate no-network PostgreSQL job covers the same coordinator.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtemp,readFile,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {createNativeGitApp} from '../studio/native-git-app.mjs';
import {createNativeGitGrants} from '../studio/native-git-service.mjs';
import {GitStoreError} from '../studio/native-git-store.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const root=await mkdtemp(join(tmpdir(),'studio-workspace-browser-'));
let browser;
try{
 const env={PATH:process.env.PATH,HOME:root,GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null',
  GIT_AUTHOR_NAME:'Workspace fixture',GIT_AUTHOR_EMAIL:'fixture@example.invalid',
  GIT_COMMITTER_NAME:'Workspace fixture',GIT_COMMITTER_EMAIL:'fixture@example.invalid'};
 const git=args=>execFileSync('git',['-c','core.hooksPath=/dev/null',...args],{cwd:root,env,timeout:15000,maxBuffer:5*1024*1024});
 git(['init','--initial-branch=main','.']);
 await mkdir(join(root,'folder'));
 await writeFile(join(root,'README.md'),'# Workspace fixture\n\n<script>window.sourceExecuted=true</script>\n![beacon](https://outside.example.invalid/leak)\n');
 await writeFile(join(root,'folder','code.js'),'const literal = "needle.*";\n');
 const binary=Buffer.from([0,255,1,2,3]);await writeFile(join(root,'binary.dat'),binary);
 git(['add','.']);git(['commit','-m','Canonical workspace fixture']);
 const oid=git(['rev-parse','HEAD']).toString().trim();
 git(['bundle','create','--version=2','fixture.bundle','--all']);
 const bundle=await readFile(join(root,'fixture.bundle')),repositoryId=randomUUID();
 const snapshot={repositoryId,name:'Private fixture',archived:false,revision:1,refs:{'refs/heads/main':oid},
  bundle,digest:createHash('sha256').update(bundle).digest('hex')};
 const session={ownerId:randomUUID(),sessionId:randomUUID(),aal:'aal2',anonymous:false,revoked:false,mfaAt:Date.now(),expiresAt:Date.now()+240000};
 let denied=false,hold=false,release,entered;
 const store={async list(){
  if(denied)throw new GitStoreError('ACCESS_DENIED');
  return [{repositoryId,name:snapshot.name,archived:false,revision:1,refs:snapshot.refs}];
 },async get(_,id){
  if(denied||id!==repositoryId)throw new GitStoreError('ACCESS_DENIED');
  return {...snapshot,refs:{...snapshot.refs},bundle:Buffer.from(bundle)};
 },create(){}};
 const app=createNativeGitApp({enabled:true,origin:'https://git.example.invalid',store,broker:createNativeGitGrants({store}),
  admit:async()=>true,verifyBrowserSession:async cookie=>cookie==='fixture=workspace'?session:null});
 browser=await chromium.launch({headless:true,...(process.env.STUDIO_CHROMIUM_PATH?{executablePath:process.env.STUDIO_CHROMIUM_PATH}:{})});
 const context=await browser.newContext({locale:'en-US',acceptDownloads:true});
 await context.addCookies([{name:'fixture',value:'workspace',url:'https://studio.veyrost.com',secure:true,httpOnly:true,sameSite:'Strict'}]);
 const page=await context.newPage(),errors=[],external=[],downloads=[];
 page.on('download',download=>downloads.push(download));
 await page.addInitScript(()=>{
  const original=window.fetch.bind(window);
  window.fetch=async(...args)=>{
   const response=await original(...args);
   if(window.fixtureDownloadFault&&JSON.parse(args[1]?.body||'{}').operation==='raw'){
    const headers=new Headers(response.headers);
    let body=response.body;
    if(window.fixtureDownloadFault==='oid'){
     headers.set('x-veyrost-git-oid','0'.repeat(40));
     headers.set('content-disposition',headers.get('content-disposition').replace(/[0-9a-f]{40}(?=\.bin")/,'0'.repeat(40)));
    }else if(window.fixtureDownloadFault==='length')headers.delete('content-length');
    else{
     const bytes=new Uint8Array(await response.arrayBuffer());bytes[0]^=1;body=bytes;
     const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
     headers.set('x-veyrost-content-sha256',hash);
    }
    return new Response(body,{status:response.status,headers});
   }
   return response;
  };
 });
 page.on('pageerror',error=>errors.push(error.message));
 await page.route('**/*',async route=>{
  const request=route.request(),url=new URL(request.url());
  if(url.origin!=='https://studio.veyrost.com'){external.push(url.origin);await route.abort();return}
  if(hold&&url.pathname==='/api/native-git'){entered();await new Promise(resolve=>{release=resolve})}
  const response=await app(new Request(request.url(),{method:request.method(),headers:await request.allHeaders(),
   ...(['GET','HEAD'].includes(request.method())?{}:{body:request.postDataBuffer()})}));
  await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
 });
 const idle=()=>page.waitForFunction(()=>document.getElementById('ws-status').textContent!== '…'&&!document.getElementById('ws-controls').disabled);
 const focusIs=locator=>locator.evaluate(el=>document.activeElement===el);
 const focusHeading=async text=>{
  const heading=page.locator('#ws-content h2').first();
  assert.equal(await heading.textContent(),text);
  assert.equal(await focusIs(heading),true,'keyboard focus reaches new heading '+text);
  assert.equal(await heading.getAttribute('tabindex'),'-1','heading is not an extra Tab stop');
 };
 await page.goto('https://studio.veyrost.com/git-workspace');await idle();
 assert.match(await page.locator('#ws-pin').textContent(),new RegExp(oid));
 assert.equal(await page.locator('.markdown h2').textContent(),'Workspace fixture');
 assert.equal(await page.evaluate(()=>window.sourceExecuted),undefined);
 assert.equal(await page.locator('#ws-content script,#ws-content img,#ws-content iframe').count(),0);
 await page.setViewportSize({width:320,height:568});
 const folder=page.getByRole('button',{name:'folder/',exact:true});
 await folder.focus();await page.keyboard.press('Enter');await idle();await focusHeading('folder');
 const parent=page.getByRole('button',{name:'Parent directory',exact:true});
 const code=page.getByRole('button',{name:'code.js',exact:true});
 await page.keyboard.press('Tab');assert.equal(await focusIs(parent),true);
 await page.keyboard.press('Tab');assert.equal(await focusIs(code),true);
 await page.keyboard.press('Enter');await idle();await focusHeading('folder/code.js');
 assert.match(await page.locator('#ws-content pre').textContent(),/needle\.\*/);
 await page.getByRole('button',{name:'File history',exact:true}).click();await idle();
 await page.getByRole('button',{name:'Canonical workspace fixture',exact:true}).click();await idle();
 assert.match(await page.locator('#ws-content').textContent(),new RegExp(oid));
 const query=page.locator('#ws-query');
 await query.fill('needle.*');await query.focus();
 for(const options of [{isComposing:true},{keyCode:229}]){
  assert.equal(await query.evaluate((el,options)=>el.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true,...options})),options),true,'IME Enter must not be intercepted');
 }
 assert.equal(await focusIs(query),true);
 assert.equal(await page.locator('#ws-content h2').first().textContent(),'Canonical workspace fixture');
 await page.keyboard.press('Enter');await idle();await focusHeading('Search results');
 await page.keyboard.press('Tab');
 assert.equal(await focusIs(page.getByRole('button',{name:'folder/code.js:1',exact:true})),true);
 assert.match(await page.locator('#ws-content').textContent(),/folder\/code\.js:1/);
 await page.locator('#ws-files').click();await idle();
 await page.getByRole('button',{name:'binary.dat',exact:true}).click();await idle();
 assert.match(await page.locator('#ws-content').textContent(),/Binary or non-UTF-8/);
 const download=page.waitForEvent('download');
 await page.getByRole('button',{name:'Download original bytes',exact:true}).click();
 const completed=await download;await idle();
 assert.deepEqual(await readFile(await completed.path()),binary);
 const downloadCount=downloads.length;
 for(const fault of ['oid','length','content']){
  await page.evaluate(value=>{window.fixtureDownloadFault=value},fault);
  await page.getByRole('button',{name:'Download original bytes',exact:true}).click();await idle();
  assert.match(await page.locator('#ws-status').textContent(),/Request failed/);
  assert.equal(downloads.length,downloadCount,'Malformed raw response must not download');
  assert.equal(await focusIs(page.getByRole('button',{name:'Download original bytes',exact:true})),true,'recoverable failure keeps retry control');
 }
 await page.evaluate(()=>{window.fixtureDownloadFault=null});
 for(const language of ['tg','ru','en']){
  await page.locator('#ws-language').selectOption(language);await idle();
  assert.equal(await page.locator('html').getAttribute('lang'),language);
 }
 for(const width of [320,375,768,1280]){
  await page.setViewportSize({width,height:800});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'workspace mobile overflow '+width);
 }
 await page.locator('#ws-query').fill('');await page.locator('#ws-query').focus();await page.keyboard.type('needle.*');await page.keyboard.press('Enter');await idle();
 assert.match(await page.locator('#ws-content').textContent(),/folder\/code\.js/);
 denied=true;await page.locator('#ws-refresh').click();await idle();
 assert.equal(await page.locator('#ws-content').textContent(),'');assert.equal(await page.locator('#ws-pin').textContent(),'');
 denied=false;await page.locator('#ws-refresh').click();await idle();
 hold=true;let blocked=new Promise(resolve=>{entered=resolve});
 await page.locator('#ws-history').focus();await page.keyboard.press('Enter');await blocked;
 const back=page.locator('#ws-back');await back.focus();
 release();hold=false;await idle();
 assert.equal(await focusIs(back),true,'completed request must not steal focus moved outside the view');
 hold=true;blocked=new Promise(resolve=>{entered=resolve});
 await page.locator('#ws-files').click();await blocked;
 await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')));
 release();hold=false;
 await page.waitForTimeout(250);
 assert.equal(await page.locator('#ws-content').textContent(),'');
 assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
 assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
 console.log('PASS canonical workspace actual Chromium/native Git files, README/XSS, search, history, binary download, TG/RU/EN, keyboard/mobile and revocation/pagehide cleanup');
}finally{await browser?.close();await rm(root,{recursive:true,force:true})}
