import {createHash} from 'node:crypto';
import {gitReadSmoke} from './studio-git-read-smoke.mjs';
import {resourceSmoke} from './studio-resource-smoke.mjs';
import {chromium} from 'playwright';
import {execFileSync} from 'node:child_process';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createRepositoryApp} from '../studio/repository-app.mjs';
import assert from 'node:assert/strict';
import {Pool} from 'pg';
import {createCloudRepositoryStore} from '../studio/cloud-repository-store.mjs';
import {createPagesEdge} from '../studio/pages.mjs';

assert.match(process.env.PGHOST??'',/^\/tmp\/tmp\.[a-zA-Z0-9]+\/socket$/);
const login='studio_repo_runtime_test';
const config={zone:'pages.example.invalid',isolationVerified:true,zeroCostVerified:true};
const pool=new Pool({user:login,max:3});
const edgePool=new Pool({user:'studio_edge_test',max:2});
const identity=n=>({ownerId:'11111111-1111-4111-8111-111111111111'.replaceAll('1',n),
 sessionId:crypto.randomUUID(),expiresAt:Date.now()+600000,mfaAt:Date.now(),anonymous:false,revoked:false,aal:'aal2'});
const a=identity('1'),b=identity('2');
const makeStore=gitGrants=>createCloudRepositoryStore({gitGrants,pool,login,pages:config,verifyLiveSession:async(_,session)=>[a,b].some(x=>x.ownerId===session.ownerId&&x.sessionId===session.sessionId)});
const store=makeStore();
const edge=createPagesEdge({pool:edgePool,config,admit:async()=>true});
const run=async(action,user=a)=>store.execute(user,action);
const ok=async action=>{const result=await run(action);assert.equal(result.ok,true,action.action+' '+result.code);return result};
const workspace=(source,css='body{color:navy}')=>({name:'Site',files:[
 {path:'public/index.html',source},{path:'public/style.css',source:css},{path:'public/app.js',source:'document.body.dataset.js="ok"'},
 {path:'private.html',source:'Private'},{path:'public/.hidden.js',source:'Private'},
 {path:'public/data.json',source:'{}'}],active:'public/index.html'});
try{
 const {repositoryId,head}=await ok({action:'create',name:'Site',workspace:workspace('First')});
 const publish={action:'publish',repositoryId,expectedRevision:1,generation:0,pin:head,branch:'main',
  directory:'public/',paths:['index.html','style.css','app.js'],publicConsent:true};
 assert.equal((await run({...publish,publicConsent:false})).code,'INVALID_ARGUMENTS');
 assert.equal((await run({...publish,paths:['index.html']})).code,'INVALID_ARGUMENTS');
 assert.equal((await run(publish,b)).ok,false);
 assert.equal((await run({action:'pages',repositoryId},b)).ok,false);
 assert.equal((await run(publish,{...a,mfaAt:Date.now()-301000})).code,'FRESH_MFA_REQUIRED');
 const race=await Promise.all([run(publish),run(publish)]);
 assert.equal(race.filter(r=>r.ok).length,1);
 const first=race.find(r=>r.ok);
 const metadata=(path,body)=>({path,bytes:Buffer.byteLength(body),sha256:createHash('sha256').update(body).digest('hex')});
 const history=()=>ok({action:'pages',repositoryId});
 const firstReceipt=(await history()).deployments.find(d=>d.deployment_id===first.active).integrity;
 assert.deepEqual(firstReceipt,[metadata('app.js','document.body.dataset.js=\"ok\"'),metadata('index.html','First'),metadata('style.css','body{color:navy}')]);
 assert.equal(first.generation,1);
 const read=(path='',method='GET')=>edge(new Request(first.url+path,{method}));
 assert.equal(await (await read()).text(),'First');
 assert.equal((await read('style.css','HEAD')).status,200);
 assert.equal((await read('app.js')).headers.get('content-type'),'text/javascript; charset=utf-8');
 for(const path of ['private.html','.hidden.js','data.json','public/index.html','%2ehidden.js'])assert.equal((await read(path)).status,404);
 await assert.rejects(edgePool.query('select * from studio_repo_private.commits'),{code:'42501'});
 await assert.rejects(edgePool.query('select * from studio_repo_private.deployments'),{code:'42501'});
 await ok({action:'branch',repositoryId,expectedRevision:1,name:'feature',startCommit:head});
 const unicodeCss='/* Салом 🌍 */\r\nbody{color:navy}';
 const next=await ok({action:'commit',repositoryId,expectedRevision:2,name:'feature',expectedHead:head,workspace:workspace('Second',unicodeCss),message:'Edit'});
 const second=await ok({...publish,expectedRevision:3,generation:1,branch:'feature',pin:next.head});
 assert.equal(second.url,first.url);
 assert.equal(await (await read()).text(),'Second');
 assert.equal(await (await read('style.css')).text(),unicodeCss);
 const secondReceipt=(await history()).deployments.find(d=>d.deployment_id===second.active).integrity;
 assert.deepEqual(secondReceipt.find(a=>a.path==='index.html'),metadata('index.html',await (await read()).text()));
 assert.deepEqual(secondReceipt.find(a=>a.path==='style.css'),metadata('style.css',unicodeCss));
 assert.notDeepEqual(secondReceipt,firstReceipt);
 await ok({action:'rollback',repositoryId,expectedRevision:3,generation:2,pin:first.active,publicConsent:true});
 assert.equal(await (await read()).text(),'First');
 const rolled=await history();
 assert.equal(rolled.active,first.active);
 assert.deepEqual(rolled.deployments.find(d=>d.deployment_id===first.active).integrity,firstReceipt);
 assert.deepEqual(rolled.deployments.find(d=>d.deployment_id===second.active).integrity,secondReceipt);
 const unpublish={action:'unpublish',repositoryId,expectedRevision:3,generation:3};
 assert.equal((await run(unpublish,b)).ok,false);
 await ok(unpublish);
 assert.equal((await read()).status,404);
 assert.deepEqual((await history()).deployments.find(d=>d.deployment_id===first.active).integrity,firstReceipt);
 assert.equal((await run({action:'pages',repositoryId},{...a,revoked:true})).ok,false);
 assert.equal((await run(unpublish)).code,'REVISION_CONFLICT');
 console.log('PASS Pages tenant isolation, consent, concurrency, branch, rollback, revocation and edge permissions');
 await gitReadSmoke(makeStore,a,repositoryId,async()=>{
  const pull=await ok({action:'open_pull',repositoryId,expectedRevision:3,source:'feature',target:'main',sourceHead:next.head,targetHead:head,title:'Review'});
  await ok({action:'decide_pull',repositoryId,expectedRevision:4,pullId:pull.pullId,sourceHead:next.head,targetHead:head,approve:true});
 });
 await resourceSmoke(pool,a.ownerId,b.ownerId,repositoryId);
 const browser=await chromium.launch({headless:true});
 try{
  const origin='https://studio.veyrost.com';
  const session=crypto.randomUUID();
  const app=createRepositoryApp({enabled:true,store,
   verifyBrowserSession:async cookie=>cookie==='__Host-test='+session?a:null,
   requestIdentity:async()=>'local',rateLimit:{consume:async()=>true}});
  for(const width of [390,768,1280]){
   const context=await browser.newContext({viewport:{width,height:850},acceptDownloads:true});
   await context.addCookies([{name:'__Host-test',value:session,url:origin,httpOnly:true,secure:true,sameSite:'Strict'}]);
   const errors=[];
   // Route reserved hostnames directly into the real handlers and isolated PG.
   await context.route('**/*',async route=>{
    const r=route.request(),url=new URL(r.url());
    if(url.origin!==origin&&!url.hostname.endsWith('.'+config.zone))return route.abort();
    const request=new Request(url,{method:r.method(),headers:await r.allHeaders(),body:r.postDataBuffer()});
    const response=await (url.origin===origin?app:edge)(request);
    if(response.status>=400&&url.origin===origin)errors.push(response.status+' '+(await response.clone().text()).slice(0,70));
    await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
   });
   const page=await context.newPage();
   page.setDefaultTimeout(5000);
   page.on('pageerror',error=>errors.push(error.message));
   const click=name=>page.getByRole('button',{name,exact:true}).click();
   const fill=(name,value)=>page.getByLabel(name,{exact:true}).fill(value);
   const checkLayout=async()=>assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   try{
    await page.goto(origin+'/projects/new');
    await checkLayout();
    await fill('Name','Site '+width);
    await page.locator('input[type=file]').setInputFiles({name:'index.html',mimeType:'text/html',buffer:Buffer.from('<h1>First</h1>')});
    await page.waitForFunction(()=>document.querySelector('textarea').value==='<h1>First</h1>');
    await click('Create private repository');
    await fill('New branch','edit');
    await click('Create branch');
    await page.getByLabel('Commit message').waitFor();
    await fill('Source code','<h1>Edited</h1>');
    await fill('Commit message','Update');
    await click('Commit changes');
    await fill('Name','Review');
    await click('edit → main');
    await click('Compare');
    await page.getByText('modified  index.html').waitFor();
    await click('Merge');
    await page.getByText(/Protected branch/).waitFor();
    await checkLayout();
    const download=page.waitForEvent('download');
    await click('Export Git history');
    const stream=await readFile(await (await download).path());
    const dir=await mkdtemp(join(tmpdir(),'studio-import-'));
    try{
     const git=(args,input)=>execFileSync('git',args,{cwd:dir,input,stdio:['pipe','pipe','pipe']}).toString();
     git(['init','-q','-b','main']);
     git(['fast-import','--quiet'],stream);
     git(['fsck','--strict']);
     assert.equal(git(['show','main:index.html']),'<h1>Edited</h1>');
     assert.equal(git(['rev-list','--count','main']).trim(),'2');
    }finally{await rm(dir,{recursive:true,force:true})}
    await page.getByRole('link',{name:'Studio Pages'}).click();
    await page.getByRole('checkbox').check();
    await click('Publish');
    const link=page.getByRole('link',{name:/^https:/});
    const url=await link.getAttribute('href');
    await checkLayout();
    const integrity=page.waitForEvent('download');
    await click('Download integrity manifest');
    const manifestDownload=await integrity;
    const manifest=JSON.parse(await readFile(await manifestDownload.path(),'utf8'));
    assert.match(manifestDownload.suggestedFilename(),/^studio-pages-[0-9a-f-]+\.json$/);
    assert.deepEqual(Object.keys(manifest),['format','deployment','revision','assets']);
    assert.equal(manifest.format,'veyrost-studio-pages-integrity-v1');
    assert.deepEqual(manifest.assets,[metadata('index.html','<h1>Edited</h1>')]);
    await context.clearCookies();
    const visitor=await context.newPage();
    assert.equal((await visitor.goto(url)).status(),200);
    assert.equal(await visitor.locator('h1').innerText(),'Edited');
    await context.addCookies([{name:'__Host-test',value:session,url:origin,httpOnly:true,secure:true,sameSite:'Strict'}]);
    await click('Unpublish');
    await page.getByText('Offline').waitFor();
    assert.equal((await visitor.reload()).status(),404);
    await page.getByRole('combobox',{name:'Language'}).selectOption('tg');
    await page.getByText('Нашр нашудааст').waitFor();
    await checkLayout();
    await page.getByRole('combobox',{name:'Language'}).selectOption('ru');
    await page.getByText('Не опубликован').waitFor();
    await checkLayout();
    assert.deepEqual(errors,[]);
    console.log('PASS browser create, edit, review, merge, Git import/fsck, anonymous Pages, revoke and locales',width);
   }catch(error){console.error(errors,await page.locator('#status').textContent());throw error}
   finally{await context.close()}
  }
 }finally{await browser.close()}
}finally{await Promise.all([pool.end(),edgePool.end()])}
