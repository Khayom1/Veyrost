// Browser behavior only: all network routes and account data are synthetic.
// Native Git/PostgreSQL behavior is covered by the separate TLS acceptance.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createNativeGitApp} from '../studio/native-git-app.mjs';
import {createNativeGitDraftBackend} from '../studio/native-git-draft-app.mjs';
import {createPublicGitApp} from '../studio/native-git-public-app.mjs';
import {initialGitRepository} from '../studio/native-git-process.mjs';
const require=createRequire(import.meta.url);
let chromium;try{({chromium}=require('playwright'))}catch{({chromium}=require('playwright-core'))}
const app=createNativeGitApp({enabled:true,origin:'https://git.example.invalid',store:{list(){},create(){}},
 broker:{issue(){}},admit:async()=>true,verifyBrowserSession:async()=>null});
const exported=await initialGitRepository(),exportDigest=createHash('sha256').update(exported.bundle).digest('hex');
const browser=await chromium.launch({headless:true,...(process.env.STUDIO_CHROMIUM_PATH?{executablePath:process.env.STUDIO_CHROMIUM_PATH}:{})});
try{
 const page=await browser.newPage({locale:'en-US'}),repos=[],pulls=[];
 let denied=false,issued=0,lastGrant,hold=false,release,blocked,corruptExport=false,holdExport=false,releaseExport,blockedExport;
 const downloads=[];page.on('download',download=>downloads.push(download));
 await page.addInitScript(()=>{
  const original=window.setTimeout.bind(window);window.fixtureExpiry=[];
  window.setTimeout=(fn,delay,...args)=>{
   if(delay>30000)window.fixtureExpiry.push(()=>fn(...args));
   return original(fn,delay,...args);
  };
 });
 await page.route('**/*',async route=>{
  const request=route.request(),url=new URL(request.url());
  if(url.origin!=='https://studio.veyrost.com'){await route.abort();return}
  if(url.pathname==='/api/native-git'){
   const input=request.postDataJSON();
   if(denied){await route.fulfill({status:401,body:''});return}
   if(input.action==='exportBundle'){
    const repo=repos.find(r=>r.repositoryId===input.repositoryId);assert.equal(input.revision,repo.revision);
    const bytes=Buffer.from(exported.bundle);if(corruptExport)bytes[0]^=1;
    if(holdExport){blockedExport();await new Promise(resolve=>{releaseExport=resolve})}
    await route.fulfill({status:200,headers:{'content-type':'application/x-git-bundle','content-length':String(bytes.length),
     'content-disposition':'attachment; filename="veyrost-'+repo.repositoryId+'-r'+repo.revision+'.bundle"',
     'x-veyrost-bundle-sha256':exportDigest,'x-veyrost-repository-revision':String(repo.revision)},body:bytes});return;
   }
   let value;
   if(input.action==='list')value={repositories:repos.filter(r=>r.name.normalize('NFKC').toLowerCase().includes(input.query.normalize('NFKC').toLowerCase().trim()))};
   else if(input.action==='create'){
    const repositoryId='11111111-1111-4111-8111-111111111111';
    repos.push({repositoryId,name:input.name,archived:false,revision:1,cloneUrl:'https://git.example.invalid/git/'+repositoryId+'.git',refs:{'refs/heads/main':'1'.repeat(40)}});
    value={repositoryId,revision:1};
   }else if(input.action==='grant'){
    lastGrant=input;issued++;value={secret:String.fromCharCode(64+issued).repeat(43),expiresAt:Date.now()+60000,revision:1};
    if(hold){blocked();await new Promise(resolve=>{release=resolve})}
   }else if(input.action==='pulls'){
    value={repository:repos[0],pulls:pulls.slice().reverse().map(p=>({...p,stale:repos[0].refs[p.sourceRef]!==p.sourceOid||repos[0].refs['refs/heads/main']!==p.targetOid}))};
   }else if(input.action==='pullOpen'){
    const pullId='22222222-2222-4222-8222-'+String(pulls.length+1).padStart(12,'0');
    pulls.push({pullId,number:pulls.length+1,title:input.title,sourceRef:input.sourceRef,sourceOid:repos[0].refs[input.sourceRef],targetOid:repos[0].refs['refs/heads/main'],status:'open',stale:false});value={pullId};
   }else if(input.action==='pullCompare'){
    const pull=pulls.find(p=>p.pullId===input.pullId);
    value={pull,revision:repos[0].revision,comparison:{sourceOid:pull.sourceOid,targetOid:pull.targetOid,commits:1,diff:'+<script>window.reviewExecuted=true</script>\n+'+'long-line'.repeat(80)}};
   }else if(input.action==='pullApprove'){
    const pull=pulls.find(p=>p.pullId===input.pullId);
    assert.equal(input.sourceOid,pull.sourceOid);assert.equal(input.targetOid,pull.targetOid);pull.status='approved';value={approved:true};
   }else if(input.action==='pullMerge'){
    const pull=pulls.find(p=>p.pullId===input.pullId);assert.equal(input.revision,repos[0].revision);
    assert.equal(pull.status,'approved');pull.status='merged';pull.mergedOid=pull.sourceOid;
    repos[0].refs['refs/heads/main']=pull.sourceOid;repos[0].revision++;value={mergedOid:pull.sourceOid,revision:repos[0].revision};
   }else if(input.action.startsWith('repository')){
    const repo=repos.find(r=>r.repositoryId===input.repositoryId);assert.equal(input.revision,repo.revision);
    if(input.action==='repositoryRename')repo.name=input.name.trim();
    else{
     repo.archived=input.action==='repositoryArchive';
     if(repo.archived)for(const pull of pulls)if(pull.status==='approved')pull.status='open';
    }
    value={revision:++repo.revision};
   }else if(input.action==='pullClose'){
    pulls.find(p=>p.pullId===input.pullId).status='closed';value={closed:true};
   }else value={revoked:true};
   await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(value)});return;
  }
  const response=await app(new Request(request.url()));
  await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
 });
 const ready=()=>page.waitForFunction(()=>document.getElementById('controls')?.disabled===false&&document.getElementById('status').textContent==='');
 await page.goto('https://studio.veyrost.com/git-repositories');await ready();
 assert.equal(await page.locator('#visibility').isVisible(),false);
 await page.locator('#name').fill('Browser fixture');await page.locator('#create').click();
 await page.waitForURL('**/git-editor#11111111-1111-4111-8111-111111111111');
 await page.goto('https://studio.veyrost.com/git-repositories');await ready();
 assert.equal(await page.locator('#repositories h2').textContent(),'Browser fixture');
 for(const [lang,label] of [['tg','Сохтани репозиторийи хусусӣ'],['ru','Создать приватный репозиторий'],['en','Create private repository']]){
  await page.locator('#language').selectOption(lang);await ready();
  assert.equal(await page.locator('html').getAttribute('lang'),lang);
  assert.equal(await page.locator('#create').textContent(),label);
 }
 repos[0].refs['refs/heads/work']='2'.repeat(40);
 await page.locator('#refresh').click();await ready();
 await page.getByRole('button',{name:'Pull requests',exact:true}).click();await ready();
 await page.getByRole('textbox',{name:'Pull request title',exact:true}).fill('<img src=x onerror="window.reviewExecuted=true">'+'A'.repeat(60));
 await page.getByRole('button',{name:'Open pull request',exact:true}).click();await ready();
 assert.equal(await page.locator('article img').count(),0);
 await page.getByRole('button',{name:'Review changes',exact:true}).click();await ready();
 assert.match(await page.locator('article').textContent(),/window.reviewExecuted=true/);
 assert.equal(await page.evaluate(()=>window.reviewExecuted),undefined);
 await page.setViewportSize({width:375,height:812});
 assert.ok(await page.locator('article h4').evaluate(node=>node.scrollWidth<=node.clientWidth+1),'Unbroken review titles must wrap inside their panel');
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Review code must scroll within its panel on mobile');
 await page.getByRole('button',{name:'Approve these changes',exact:true}).click();await ready();
 await page.getByRole('button',{name:'Merge approved changes',exact:true}).click();await ready();
 await page.getByRole('button',{name:'Pull requests',exact:true}).click();await ready();
 assert.match(await page.locator('article').textContent(),/Merged/);
 assert.equal(await page.getByRole('button',{name:'Merge approved changes',exact:true}).count(),0);
 repos[0].refs['refs/heads/work']='3'.repeat(40);
 await page.getByRole('button',{name:'Pull requests',exact:true}).click();await ready();
 await page.getByRole('textbox',{name:'Pull request title',exact:true}).fill('Stale review');
 await page.getByRole('button',{name:'Open pull request',exact:true}).click();await ready();
 repos[0].refs['refs/heads/work']='4'.repeat(40);
 await page.getByRole('button',{name:'Pull requests',exact:true}).click();await ready();
 assert.equal(await page.getByRole('button',{name:'Review changes',exact:true}).count(),0);
 await page.getByRole('button',{name:'Close pull request',exact:true}).click();await ready();
 assert.match(await page.locator('article').first().textContent(),/Closed/);
 const cloneUrl=repos[0].cloneUrl;
 await page.getByLabel('Repository name',{exact:true}).fill('Renamed <script>');
 await page.getByRole('button',{name:'Rename repository',exact:true}).click();await ready();
 assert.equal(await page.locator('#repositories h2').textContent(),'Renamed <script>');
 assert.equal(await page.locator('#repositories h2 script').count(),0);assert.equal(repos[0].cloneUrl,cloneUrl);
 await page.locator('#search').fill('Missing repository');await page.locator('#search').press('Enter');await ready();
 assert.equal(await page.locator('#repositories h2').count(),0);
 await page.locator('#search').fill('Ｒｅｎａｍｅｄ');await page.locator('#search').press('Enter');await ready();
 assert.equal(await page.locator('#repositories h2').count(),1);
 await page.getByRole('button',{name:'Pull requests',exact:true}).click();await ready();
 await page.getByRole('textbox',{name:'Pull request title',exact:true}).fill('Before archive');
 await page.getByRole('button',{name:'Open pull request',exact:true}).click();await ready();
 await page.getByRole('button',{name:'Review changes',exact:true}).click();await ready();
 await page.getByRole('button',{name:'Approve these changes',exact:true}).click();await ready();
 await page.getByRole('button',{name:'Archive repository',exact:true}).click();await ready();
 assert.equal(await page.getByRole('button',{name:'Single push password · 2 min',exact:true}).count(),0);
 assert.equal(await page.getByRole('button',{name:'Rename repository',exact:true}).count(),0);
 assert.match(await page.locator('section').textContent(),/Archived · read only/);
 const downloaded=page.waitForEvent('download');
 await page.getByRole('button',{name:'Download Git bundle',exact:true}).click();await ready();
 const artifact=await downloaded;
 assert.equal(artifact.suggestedFilename(),'veyrost-'+repos[0].repositoryId+'-r'+repos[0].revision+'.bundle');
 assert.deepEqual(await readFile(await artifact.path()),exported.bundle);
 assert.match(await page.locator('section').textContent(),new RegExp(exportDigest));
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Export checksum and instructions must fit on mobile');
 corruptExport=true;
 await page.getByRole('button',{name:'Download Git bundle',exact:true}).click();
 await page.waitForFunction(()=>document.getElementById('controls').disabled===false&&document.getElementById('status').textContent.includes('Request failed'));
 assert.equal(downloads.length,1,'A corrupted export cannot create a download');corruptExport=false;
 await page.getByRole('button',{name:'Pull requests',exact:true}).click();await ready();
 assert.equal(await page.getByRole('button',{name:'Open pull request',exact:true}).count(),0);
 assert.equal(await page.getByRole('button',{name:'Close pull request',exact:true}).count(),0);
 await page.getByRole('button',{name:'Review changes',exact:true}).click();await ready();
 assert.equal(await page.getByRole('button',{name:'Approve these changes',exact:true}).count(),0);
 await page.getByRole('button',{name:'Unarchive repository',exact:true}).click();await ready();
 await page.getByRole('button',{name:'Pull requests',exact:true}).click();await ready();
 assert.equal(await page.getByRole('button',{name:'Merge approved changes',exact:true}).count(),0);
 await page.getByRole('button',{name:'Close pull request',exact:true}).click();await ready();
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Repository lifecycle controls must fit on mobile');
 await page.locator('#search').fill('');
 await page.locator('#refresh').click();await ready();
 await page.getByRole('button',{name:'Read password · 2 min',exact:true}).click();await ready();
 const old=await page.locator('input[type=password]').elementHandle();
 assert.equal(await old.evaluate(node=>node.value),'A'.repeat(43));
 await page.getByLabel('Push branch:',{exact:true}).fill('review');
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
 const exportBlocked=new Promise(resolve=>{blockedExport=resolve});holdExport=true;
 await page.getByRole('button',{name:'Download Git bundle',exact:true}).click();await exportBlocked;
 await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide')));
 releaseExport();
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 assert.equal(await page.locator('#repositories').textContent(),'');assert.equal(downloads.length,1);
 holdExport=false;await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));await ready();
 const blockedGrant=new Promise(resolve=>{blocked=resolve});hold=true;
 await page.getByRole('button',{name:'Read password · 2 min',exact:true}).click();await blockedGrant;
 await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide')));
 const received=page.waitForResponse(response=>response.url().endsWith('/api/native-git'));
 release();await (await received).finished();
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 assert.equal(await page.locator('#repositories').textContent(),'');
 assert.equal(await page.locator('input[type=password]').count(),0);
 await repositoryFirst(browser);
 console.log('PASS native Git browser create/list/search/rename/archive/unarchive/export, verified binary download, corrupt/late export denial, TG/RU/EN, pinned review/approve/merge/close, stale review, literal source rendering, mobile overflow, scoped grant and private-state cleanup');
}finally{await browser.close()}

async function repositoryFirst(browser){
 // Real page assets, synthetic authorized API transports; database/Git
 // operations retain their own native fixtures. No provider calls.
 const origin='https://studio.veyrost.com',ownerPage=await browser.newPage({locale:'en-US',viewport:{width:350,height:800}});
 const draftApp=createNativeGitDraftBackend({enabled:true,isolated:true,pool:{options:{max:1,connectionTimeoutMillis:100,query_timeout:100},connect(){}},
  gateway:{verifyBrowserSession:async()=>null,verifyLiveSession:async()=>false},admit:async()=>true});
 const publicationApp=createPublicGitApp({enabled:true,store:{run(){},publish(){}},nativeStore:{get(){},list(){}},
  verifyBrowserSession:async()=>null,admit:async()=>true});
 const digest='7'.repeat(64),oid='1'.repeat(40),draftId='55555555-5555-4555-8555-555555555555';
 const initial={name:'Older repository',repositoryId:'11111111-1111-4111-8111-111111111111',archived:false,revision:1,
  cloneUrl:'https://git.example.invalid/git/older.git',refs:{'refs/heads/main':oid},permissions:['write','manage']};
 const repos=[initial],requests=[],publications=[];
 let gate=false,namespace='fixture-dev',draft;
 const json=(data,status=200)=>({status,contentType:'application/json',body:JSON.stringify(data)});
 await ownerPage.route('**/*',async route=>{
  const request=route.request(),url=new URL(request.url());
  if(url.origin!==origin)return route.abort();
  const action=request.method()==='POST'?request.postDataJSON():null;
  if(action)requests.push([url.pathname,action]);
  if(url.pathname==='/api/native-git'){
   if(action.action==='list')return route.fulfill(json({repositories:repos}));
   assert.equal(action.action,'create');
   assert.deepEqual(Object.keys(action).sort(),['action','name']);
   const repo={...initial,name:action.name,refs:{...initial.refs},
    repositoryId:'22222222-2222-4222-8222-'+String(repos.length).padStart(12,'0')};
   repos.push(repo);return route.fulfill(json({repositoryId:repo.repositoryId,revision:1}));
  }
  if(url.pathname==='/api/native-draft'){
   if(action.action==='repositories')return route.fulfill(json({repositories:repos}));
   if(action.action==='list')return route.fulfill(json({drafts:draft?[draft.draft]:[]}));
   if(action.action==='createBranch'){
    const repo=repos.find(x=>x.repositoryId===action.repositoryId);
    assert.equal(repo.name,'Private first');assert.equal(action.baseRef,'refs/heads/main');assert.equal(action.baseOid,oid);
    repo.refs[action.ref]=oid;repo.revision++;return route.fulfill(json({revision:repo.revision}));
   }
   if(action.action==='open'){
    const repository=repos.find(x=>x.repositoryId===action.repositoryId);
    assert.equal(repository.name,'Private first');assert.equal(action.ref,'refs/heads/work');
    draft={repository,draft:{draftId,repositoryId:repository.repositoryId,ref:action.ref,baseOid:oid,revision:1,changes:[],audit:[]}};
    return route.fulfill(json(draft));
   }
   assert.equal(action.action,'tree');assert.equal(action.draftId,draftId);
   return route.fulfill(json({entries:[],nextOffset:null}));
  }
  if(url.pathname==='/api/git-publication'){
   if(action.action==='list')return route.fulfill(json({publishingEnabled:gate,namespace,repositories:repos,publications}));
   const repo=repos.find(x=>x.repositoryId===action.repositoryId);
   assert.equal(repo.name,'Public first');assert.notEqual(repo.repositoryId,initial.repositoryId);
   if(action.action==='prepare')return route.fulfill(json({repositoryId:repo.repositoryId,revision:repo.revision,authority:1,digest,namespace,scan:{objects:3,expandedBytes:94,findings:[]},publications}));
   assert.equal(action.action,'publish');assert.equal(action.digest,digest);
   assert.equal(action.confirmation,'PUBLISH ALL HISTORY fixture-dev/public-first');assert.equal(action.title,'Public first');
   publications.push({namespace,slug:action.slug,title:action.title,revision:1,active:true});
   return route.fulfill(json({published:true}));
  }
  const response=await (url.pathname==='/git-editor'||url.pathname.startsWith('/native-draft')?draftApp.fetch:
   url.pathname.startsWith('/git-publication')?publicationApp:app)(new Request(request.url()));
  await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
 });
 const idle=()=>ownerPage.waitForFunction(()=>{const n=document.getElementById('status');return n&&n.textContent!=='…'&&n.textContent!=='Loading…'});
 await ownerPage.goto(origin+'/git-repositories');await idle();
 assert.equal(await ownerPage.locator('#visibility').isVisible(),false);
 await ownerPage.locator('#name').fill('Private first');await ownerPage.locator('#name').press('Enter');
 await ownerPage.waitForURL(origin+'/git-editor#22222222-2222-4222-8222-000000000001');
 await ownerPage.waitForFunction(()=>document.getElementById('repository')?.value==='22222222-2222-4222-8222-000000000001');
 assert.equal(requests.filter(([path,data])=>path==='/api/git-publication'&&data.action!=='list').length,0);
 await ownerPage.locator('#branch-name').fill('work');
 await ownerPage.locator('#branch-name').locator('xpath=../..').getByRole('button').click();
 await ownerPage.waitForFunction(()=>document.getElementById('branch')?.value==='refs/heads/work');
 await ownerPage.getByRole('button',{name:'Open private draft',exact:true}).click();
 await ownerPage.getByRole('heading',{name:'Private first — work',exact:true}).waitFor();
 assert.equal(await ownerPage.locator('#create-path').isEnabled(),true);
 gate=true;namespace=null;await ownerPage.goto(origin+'/git-repositories');await idle();
 assert.equal(await ownerPage.locator('#visibility').isVisible(),true);
 assert.equal(await ownerPage.locator('#public-choice').isDisabled(),true);
 assert.equal(await ownerPage.locator('#private-choice').isChecked(),true);
 namespace='fixture-dev';await ownerPage.goto(origin+'/git-repositories');await idle();
 assert.equal(await ownerPage.locator('#private-choice').isChecked(),true);
 await ownerPage.locator('#public-choice').check();await ownerPage.locator('#name').fill('Public first');
 await ownerPage.locator('#create').click();
 await ownerPage.waitForURL(origin+'/git-publication#22222222-2222-4222-8222-000000000002');await idle();
 const publish=ownerPage.getByRole('button',{name:'Publish all bundled history',exact:true});
 await publish.waitFor();assert.equal(await publish.isEnabled(),false);
 assert.equal(requests.some(([,x])=>x.action==='publish'),false);
 const continueLink=ownerPage.getByRole('link',{name:'Continue in Git editor (no automatic publication)',exact:true});
 assert.equal(await continueLink.getAttribute('href'),'/git-editor#22222222-2222-4222-8222-000000000002');
 await continueLink.click();await ownerPage.waitForURL(origin+'/git-editor#22222222-2222-4222-8222-000000000002');
 await ownerPage.waitForFunction(()=>document.getElementById('repository')?.value==='22222222-2222-4222-8222-000000000002');
 assert.equal(requests.some(([,x])=>x.action==='publish'),false);
 await ownerPage.goto(origin+'/git-publication#22222222-2222-4222-8222-000000000002');await publish.waitFor();
 await ownerPage.getByLabel('Repository URL name',{exact:true}).fill('public-first');
 await ownerPage.getByLabel('Public title',{exact:true}).fill('Public first');
 assert.equal(await publish.isEnabled(),false);
 await ownerPage.getByLabel('Type the exact confirmation',{exact:true}).fill('PUBLISH ALL HISTORY fixture-dev/public-first');
 await publish.click();await ownerPage.getByRole('link',{name:'fixture-dev/public-first',exact:true}).waitFor();
 assert.equal(publications.length,1);assert.equal(repos.length,3);
 assert.ok(await ownerPage.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 await ownerPage.close();
 console.log('PASS actual repository-first browser with synthetic API: private default, exact new Git editor and branch, gate/profile policy, public continuation without publication, typed confirmation, same canonical repository, mobile.');
}
