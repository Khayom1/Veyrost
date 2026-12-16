import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {mkdtemp,mkdir,rm} from 'node:fs/promises';
const require=createRequire(import.meta.url),{chromium}=require('playwright');
const origin='https://studio.veyrost.com';
const ref=name=>'refs/heads/'+name;
const mutationActions=new Set(['renameBranch','deleteBranch','restoreBranch']);
const waitBounded=(promise,name,ms=15000)=>{
 let timer;return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Browser fixture deadline: '+name)),ms);})]).finally(()=>clearTimeout(timer));
};

export async function branchBrowserAcceptance({http,users,active,repositoryId,post,snapshot,state,action,renamed,deleted,restored,openDraft,discard,headers,pullOpen,pullClose,mergeReview,journalStats}){
 const root=await mkdtemp('/tmp/native-branch-browser-');await mkdir(root+'/config');await mkdir(root+'/cache');
 const browser=await chromium.launch({headless:true,executablePath:process.env.STUDIO_CHROMIUM_PATH||'/usr/bin/chromium',
  env:{...process.env,XDG_CONFIG_HOME:root+'/config',XDG_CACHE_HOME:root+'/cache'},args:['--no-sandbox','--disable-dev-shm-usage']});
 const context=await browser.newContext({viewport:{width:360,height:840},locale:'en-US'});
 const axe=readFileSync(require.resolve('axe-core/axe.min.js'),'utf8');
 await context.addInitScript({content:axe});
 await context.addInitScript(()=>{
  // Accelerate only the known 45s client request deadline, only during two
  // intentional transport faults. Autosave, server deadlines and DB clocks stay real.
  const original=window.setTimeout.bind(window);
  window.setTimeout=(callback,ms,...args)=>original(callback,window.__branchFixtureShortDeadline===true&&ms===45000?500:ms,...args);
 });
 await context.addCookies([{name:'branch-fixture',value:'owner',url:origin,secure:true,httpOnly:true,sameSite:'Lax'}]);
 const errors=[],requests=[],attempts=[],scenarios=[],accessibility=[];
 const forwardedResponses=new WeakMap();
 const releases=new Set();let external=0,rule=null,blockOutcomes=false;
 function arm(predicate,{phase='before',drop=false}={}){
  assert.equal(rule,null,'Only one deterministic transport fault can be armed');
  let entered,release;const reached=new Promise(resolve=>{entered=resolve;}),hold=new Promise(resolve=>{release=resolve;});
  releases.add(release);rule={predicate,phase,drop,entered,hold,release};
  return {entered:()=>waitBounded(reached,'intercepted request'),release:()=>{release();releases.delete(release);}};
 }
 const wireHeaders=headers=>Object.fromEntries(Object.entries(headers).filter(([name])=>!['connection','transfer-encoding'].includes(name))
  .map(([name,value])=>[name,Array.isArray(value)?value.join(', '):String(value)]));
 await context.route('**/*',async route=>{
  const request=route.request(),url=new URL(request.url());
  if(url.origin!==origin){external++;return route.abort();}
  const raw=request.postDataBuffer();let data;
  if(raw)try{data=JSON.parse(raw.toString('utf8'));}catch{}
  const entry={path:url.pathname,action:data?.action,data,forwarded:false,status:null,error:null};requests.push(entry);
  if(mutationActions.has(data?.action))attempts.push(entry);
  if(blockOutcomes&&data?.action==='branchOutcome')return route.abort('failed');
  let matched=null;
  if(rule&&rule.predicate({request,data,path:url.pathname})){matched=rule;rule=null;}
  try{
   if(matched?.phase==='before'){
    matched.entered(entry);
    if(matched.drop)return route.abort('failed');
    await matched.hold;
   }
   entry.forwarded=true;
   const response=await http(url.pathname+url.search,{method:request.method(),headers:await request.allHeaders(),body:raw});
   entry.status=response.status;
   if(data)try{entry.response=JSON.parse(response.bytes.toString('utf8'));entry.error=entry.response?.error||null;}catch{}
   if(matched?.phase==='after'){
    matched.entered(entry);
    if(matched.drop)return route.abort('failed');
    await matched.hold;
   }
   // Preserve the exact TLS bytes forwarded to this browser request. The browser
   // must still finish successfully before submit() can use this evidence.
   const forwarded={status:response.status,headers:wireHeaders(response.headers),body:response.bytes};
   forwardedResponses.set(request,forwarded);
   await route.fulfill(forwarded);
  }catch(error){
   let livePage=false;try{livePage=!request.frame().page().isClosed();}catch{}
   if(livePage&&!/already|closed|aborted|disposed/i.test(String(error.message)))errors.push('Fixture transport: '+String(error.message).slice(0,240));
   try{await route.abort('failed');}catch{}
  }
 });
 const pages=[];
 const openPage=async()=>{
  const page=await context.newPage();pages.push(page);page.on('pageerror',error=>errors.push(error.message.slice(0,240)));
  await page.goto(origin+'/git-editor');await idle(page);await selectRepository(page);return page;
 };
 async function idle(page){
  await page.waitForFunction(()=>{const r=document.querySelector('#repository');return r&&!r.disabled;},null,{timeout:15000});
 }
 async function selectRepository(page){
  await page.locator('#repository').selectOption(repositoryId);await idle(page);
  await page.locator('#branch-state-refresh').click();await idle(page);
  await page.locator('#branch-management').waitFor({state:'visible'});
 }
 async function selectRef(page,name){
  await page.locator('#branch-manage-ref').selectOption(ref(name));
 }
 async function renamePanel(page,name,next){
  await selectRef(page,name);await page.locator('#branch-rename-name').fill(next);
  await page.locator('#branch-rename-review').click();await page.locator('#branch-confirmation').waitFor({state:'visible'});
 }
 async function deletePanel(page,name){
  await selectRef(page,name);await page.locator('#branch-delete-review').click();
  await page.locator('#branch-confirmation').waitFor({state:'visible'});
 }
 async function submit(page,actionName,{keyboard=false}={}){
  const awaited=page.waitForResponse(response=>{
   if(!response.url().endsWith('/api/native-draft'))return false;
   try{return response.request().postDataJSON()?.action===actionName;}catch{return false;}
  },{timeout:15000});
  const button=page.locator('#branch-confirm-submit');
  if(keyboard){await button.focus();await page.keyboard.press('Enter');}else await button.click();
  const response=await awaited,request=response.request();
  let completed;
  try{completed=await waitBounded(response.finished(),'completed '+actionName);}
  catch(error){
   console.error('BRANCH_RESPONSE_COMPLETION_FAILURE '+JSON.stringify({action:actionName,status:response.status(),
    requestFailure:request.failure()?.errorText?.slice(0,160)||null,forwarded:forwardedResponses.has(request),pageClosed:page.isClosed()}));
   throw error;
  }
  assert.equal(completed,null);
  assert.equal(request.failure(),null,'Browser request did not finish successfully');
  const forwarded=forwardedResponses.get(request);
  assert.ok(forwarded,'Missing exact Request identity for forwarded TLS response');
  assert.equal(response.status(),forwarded.status,'Browser and TLS response statuses differ');
  const contentType=await waitBounded(response.headerValue('content-type'),'content type '+actionName);
  assert.equal(contentType,forwarded.headers['content-type'],'Browser and TLS response content types differ');
  assert.match(contentType,/^application\/json(?:\s*;|$)/i);
  // Use the route's unchanged TLS bytes after confirmed delivery instead of a
  // second DevTools body lookup for this exact completed browser request.
  const body=JSON.parse(forwarded.body.toString('utf8'));await idle(page);return {status:response.status(),body};
 }
 async function scenario(name,work){
  await work();scenarios.push(name);console.log('PASS canonical branch browser: '+name);
 }
 const expectedRefs={},absentRefs=[];
 let page;
 try{
  const runtime={playwright:require('playwright/package.json').version,chromium:browser.version()};
  console.log('BRANCH_BROWSER_RUNTIME '+JSON.stringify(runtime));
  assert.deepEqual(runtime,{playwright:'1.66.0',chromium:'160.0.8195.19'});
  assert.equal(process.env.STUDIO_CHROMIUM_PATH,chromium.executablePath(),'Use the matching bundled Chromium executable');
  page=await openPage();
  await scenario('real composed HTTPS editor renders literal repository names and clear protected/unmerged blockers',async()=>{
   assert.equal(await page.locator('img').count(),0);
   assert.equal(await page.evaluate(()=>Boolean(window.bad)),false);
   assert.ok((await page.locator('#repository').textContent()).includes('<img onerror=bad>'));
   for(const name of ['main','release']){
    await selectRef(page,name);
    assert.equal(await page.locator('#branch-rename-review').isDisabled(),true);
    assert.equal(await page.locator('#branch-delete-review').isDisabled(),true);
    assert.ok((await page.locator('#branch-status').textContent()).trim().length>0);
   }
   await deletePanel(page,'unmerged');await page.locator('#branch-confirm-name').fill('unmerged');
   const rejected=await submit(page,'deleteBranch');
   assert.equal(rejected.status,409);assert.equal(rejected.body.error,'BRANCH_UNMERGED');
   assert.match(await page.locator('#branch-status').textContent(),/merg/i);
  });

  await scenario('other-actor draft and open-review blockers are visible without leaking private work',async()=>{
   const draft=await openDraft('developer',repositoryId,'work');
   await page.locator('#branch-state-refresh').click();await idle(page);
   await renamePanel(page,'work','draft-must-stay');await page.locator('#branch-confirm-ack').check();
   const blocked=await submit(page,'renameBranch');
   assert.equal(blocked.status,409);assert.equal(blocked.body.error,'BRANCH_DRAFT_BLOCKED');
   assert.match(await page.locator('#branch-status').textContent(),/draft/i);
   const content=await page.locator('body').textContent();
   assert.equal(content.includes(draft.draft.draftId),false);assert.equal(content.includes(users.developer.ownerId),false);
   await discard('developer',draft.draft);
   const pull=await pullOpen('owner',repositoryId,'unmerged');
   await page.locator('#branch-state-refresh').click();await idle(page);
   await renamePanel(page,'unmerged','review-must-stay');await page.locator('#branch-confirm-ack').check();
   const review=await submit(page,'renameBranch');
   assert.equal(review.status,409);assert.equal(review.body.error,'BRANCH_REVIEW_BLOCKED');
   assert.match(await page.locator('#branch-status').textContent(),/review/i);
   await pullClose('owner',repositoryId,pull.pullId);
  });

  const languageLabels=[];
  for(const language of ['en','tg','ru']){
   await scenario(language+' complete keyboard rename/delete/reload/exact-tip restore, mobile and accessibility',async()=>{
    const name='ui-'+language,next=name+'-renamed';
    const beforeCreate=await snapshot('owner',repositoryId),oldTip=beforeCreate.refs[ref('main')];
    await post('owner',{action:'createBranch',repositoryId,revision:beforeCreate.revision,baseRef:ref('main'),baseOid:oldTip,ref:ref(name)});
    await page.locator('#language').selectOption(language);await page.locator('#branch-state-refresh').click();await idle(page);
    assert.equal(await page.locator('html').getAttribute('lang'),language);
    languageLabels.push({language,rename:(await page.locator('#branch-rename-review').textContent()).trim(),remove:(await page.locator('#branch-delete-review').textContent()).trim()});
    await renamePanel(page,name,next);
    assert.equal(await page.locator('#branch-confirm-submit').isDisabled(),true);
    const revisionBeforeCancel=(await snapshot('owner',repositoryId)).revision;
    await page.locator('#branch-confirm-cancel').click();
    assert.equal((await snapshot('owner',repositoryId)).revision,revisionBeforeCancel);
    await renamePanel(page,name,next);await page.locator('#branch-confirm-ack').check();
    const renamed=await submit(page,'renameBranch',{keyboard:true});
    assert.equal(renamed.status,200);assert.equal(renamed.body.repository.refs[ref(next)],oldTip);
    assert.equal(Object.hasOwn(renamed.body.repository.refs,ref(name)),false);
    assert.ok(['branch-status','branch-manage-ref'].includes(await page.evaluate(()=>document.activeElement?.id)),'Successful keyboard mutation must leave meaningful focus');
    await deletePanel(page,next);await page.locator('#branch-confirm-name').fill('not-the-selected-branch');
    assert.equal(await page.locator('#branch-confirm-submit').isDisabled(),true);
    await page.locator('#branch-confirm-name').fill(next);const deletion=await submit(page,'deleteBranch',{keyboard:true});
    assert.equal(deletion.status,200);assert.equal(deletion.body.receipt.oid,oldTip);
    const receipt=deletion.body.receipt;
    // Advance real protected main through independent review once. The browser
    // must restore the deleted original OID, not this newer main.
    if(language==='en')await mergeReview('owner','reviewer',repositoryId,'unmerged');
    await page.reload();await idle(page);await selectRepository(page);await page.locator('#language').selectOption(language);
    await page.locator('#branch-restore-'+receipt.receiptId).click();
    await page.locator('#branch-confirmation').waitFor({state:'visible'});
    await page.locator('#branch-confirm-name').fill('wrong-confirmation');
    assert.equal(await page.locator('#branch-confirm-submit').isDisabled(),true);
    await page.locator('#branch-confirm-name').fill(next);const restoration=await submit(page,'restoreBranch',{keyboard:true});
    assert.equal(restoration.status,200);assert.equal(restoration.body.repository.refs[ref(next)],oldTip);
    if(language==='en')assert.notEqual(oldTip,restoration.body.repository.refs[ref('main')]);
    expectedRefs[next]=oldTip;absentRefs.push(name);
    for(const width of [320,360,1280]){
     await page.setViewportSize({width,height:840});
     assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),true,language+' horizontal page overflow '+width);
    }
    const result=await page.evaluate(async()=>{
     const report=await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa']}});
     return {violations:report.violations.map(v=>({id:v.id,impact:v.impact,nodes:v.nodes.map(n=>n.target).slice(0,3)})),
      incomplete:report.incomplete.map(v=>v.id).sort()};
    });
    console.log('BRANCH_BROWSER_ACCESSIBILITY '+JSON.stringify({language,violations:result.violations.length,incomplete:result.incomplete}));
    assert.deepEqual(result.violations,[]);accessibility.push({language,incomplete:result.incomplete});
   });
  }
  assert.equal(new Set(languageLabels.map(v=>v.rename)).size,3,'Rename control must be localized in all three languages');
  assert.equal(new Set(languageLabels.map(v=>v.remove)).size,3,'Delete control must be localized in all three languages');
  for(const value of languageLabels){assert.ok(value.rename&&value.remove);if(value.language!=='en')assert.match(value.rename,/[\u0400-\u052f]/);}
  await page.locator('#language').selectOption('en');await page.setViewportSize({width:360,height:840});

  await scenario('lost committed response survives archival/list omission; exact manual recovery never charges twice',async()=>{
   const name='spare',before=await snapshot('owner',repositoryId),beforeJournal=await journalStats();
   await page.locator('#branch-state-refresh').click();await idle(page);await deletePanel(page,name);await page.locator('#branch-confirm-name').fill(name);
   blockOutcomes=true;
   const fault=arm(({data})=>data?.action==='deleteBranch',{phase:'after'});
   await page.evaluate(()=>{window.__branchFixtureShortDeadline=true;});
   const start=attempts.length;await page.locator('#branch-confirm-submit').click();
   const committed=await fault.entered();assert.equal(committed.status,200);assert.equal(committed.response.outcome.kind,'delete');
   const afterCommit=await snapshot('owner',repositoryId),charged=await journalStats();
   assert.equal(afterCommit.revision,before.revision+1);assert.equal(charged.count,beforeJournal.count+1);
   await page.locator('#branch-retry-original').waitFor({state:'visible'});
   assert.equal(attempts.length,start+1,'Ambiguous outcome must not trigger automatic mutation retry');
   assert.equal(await page.locator('#branch-retry-original').isDisabled(),true);
   await post('owner',{action:'repositoryArchive',repositoryId,revision:afterCommit.revision},200,'/api/native-git');
   const archived=await snapshot('owner',repositoryId);assert.equal(archived.archived,true);
   assert.equal(archived.revision,afterCommit.revision+1);
   assert.equal((await post('owner',{action:'repositories'})).repositories.some(r=>r.repositoryId===repositoryId),false);
   await page.getByRole('button',{name:'Refresh repositories and drafts',exact:true}).click();
   await page.waitForFunction(()=>document.querySelector('#branch-management')?.getAttribute('aria-busy')==='false');
   assert.equal(await page.locator('#repository').inputValue(),repositoryId,'Pending recovery lost its original archived repository');
   await page.locator('#branch-retry-confirm').check();blockOutcomes=false;
   await page.locator('#branch-retry-original').click();await idle(page);
   await page.locator('#branch-restore-'+committed.response.receipt.receiptId).waitFor({state:'visible'});
   for(const attempt of attempts.slice(start))assert.deepEqual(attempt.data,committed.data,'Manual retry changed frozen request or operationId');
   assert.equal((await snapshot('owner',repositoryId)).revision,archived.revision);assert.deepEqual(await journalStats(),charged);
   assert.equal(attempts.length,start+2,'Manual retry must reuse exactly one original request');
   assert.equal(await page.locator('#branch-rename-review').isDisabled(),true);
   assert.equal(await page.locator('#branch-delete-review').isDisabled(),true);
   assert.equal(await page.locator('#branch-restore-'+committed.response.receipt.receiptId).isDisabled(),true);
   assert.equal(await page.getByRole('button',{name:'Open private draft',exact:true}).isDisabled(),true);
   assert.equal(await page.getByRole('group',{name:'Create branch',exact:true}).getByRole('button',{name:'Create branch',exact:true}).isDisabled(),true);
   assert.equal(await page.locator('#branch-state-refresh').isDisabled(),false);
   fault.release();await page.evaluate(()=>{window.__branchFixtureShortDeadline=false;});
   await post('owner',{action:'repositoryUnarchive',repositoryId,revision:archived.revision},200,'/api/native-git');
   await page.locator('#branch-state-refresh').click();await idle(page);
   expectedRefs['spare']=committed.response.receipt.oid;
   await page.locator('#branch-restore-'+committed.response.receipt.receiptId).click();await page.locator('#branch-confirm-name').fill('spare');
   assert.equal((await submit(page,'restoreBranch')).status,200);
  });

  await scenario('transport failure before dispatch stays unconfirmed until explicit same-request retry commits once',async()=>{
   await page.locator('#branch-state-refresh').click();await idle(page);
   const before=await snapshot('owner',repositoryId),beforeJournal=await journalStats(),start=attempts.length;
   await renamePanel(page,'spare','retried-spare');await page.locator('#branch-confirm-ack').check();
   const fault=arm(({data})=>data?.action==='renameBranch',{phase:'before',drop:true});
   await page.locator('#branch-confirm-submit').click();const dropped=await fault.entered();
   assert.equal(dropped.forwarded,false);
   await page.locator('#branch-retry-original').waitFor({state:'visible'});
   assert.equal(attempts.length,start+1);assert.equal((await snapshot('owner',repositoryId)).revision,before.revision);
   assert.deepEqual(await journalStats(),beforeJournal);
   await page.locator('#branch-retry-confirm').check();await page.locator('#branch-retry-original').click();await idle(page);
   assert.equal(attempts.length,start+2);
   assert.deepEqual(attempts[start+1].data,dropped.data);assert.equal(attempts[start+1].forwarded,true);
   const after=await snapshot('owner',repositoryId);assert.equal(after.revision,before.revision+1);assert.equal(after.refs[ref('retried-spare')],before.refs[ref('spare')]);
   assert.equal((await journalStats()).count,beforeJournal.count+1);
   delete expectedRefs.spare;expectedRefs['retried-spare']=after.refs[ref('retried-spare')];absentRefs.push('spare');fault.release();
  });

  await scenario('a newer canonical revision fences an uncommitted unknown request without a success claim',async()=>{
   await page.locator('#branch-state-refresh').click();await idle(page);
   await renamePanel(page,'retried-spare','never-published');await page.locator('#branch-confirm-ack').check();
   const fault=arm(({data})=>data?.action==='renameBranch',{phase:'before',drop:true}),start=attempts.length;
   await page.locator('#branch-confirm-submit').click();const dropped=await fault.entered();
   await page.locator('#branch-outcome-refresh').waitFor({state:'visible'});
   await renamed('owner',repositoryId,'merged-diverged','independent-change');
   await page.locator('#branch-outcome-refresh').click();await idle(page);
   assert.equal(attempts.length,start+1);
   const after=await snapshot('owner',repositoryId);assert.ok(after.refs[ref('retried-spare')]);assert.equal(Object.hasOwn(after.refs,ref('never-published')),false);
   assert.equal((await post('owner',{action:'branchOutcome',repositoryId,operationId:dropped.data.operationId})).outcome,null);
   assert.match(await page.locator('#branch-status').textContent(),/chang|supersed|revision/i);
   expectedRefs['independent-change']=after.refs[ref('independent-change')];absentRefs.push('merged-diverged','never-published');fault.release();
  });

  await scenario('two tabs retain unsaved text while another tab is blocked by the active private draft',async()=>{
   await page.locator('#branch-state-refresh').click();await idle(page);
   await page.locator('#branch').selectOption(ref('work'));
   await page.getByRole('button',{name:'Open private draft',exact:true}).click();await idle(page);
   await page.getByRole('button',{name:'README.md',exact:true}).click();await idle(page);
   const privateDraft=(await post('owner',{action:'list'})).drafts.find(d=>d.repositoryId===repositoryId&&d.ref===ref('work'));assert.ok(privateDraft);
   const other=await openPage();
   const fault=arm(({request,data})=>request.frame().page()===page&&data?.action==='save',{phase:'before'});
   const text='# Preserve this unsaved canonical draft\n<script>window.branchFixtureXss=true</script>\n';
   await page.getByLabel('File content',{exact:true}).fill(text);await fault.entered();
   assert.equal(await page.locator('#branch-rename-review').isDisabled(),true);
   await renamePanel(other,'work','must-not-move');await other.locator('#branch-confirm-ack').check();
   const result=await submit(other,'renameBranch');assert.equal(result.status,409);assert.equal(result.body.error,'BRANCH_DRAFT_BLOCKED');
   assert.equal(await page.getByLabel('File content',{exact:true}).inputValue(),text);
   fault.release();await idle(page);
   const saved=await post('owner',{action:'get',draftId:privateDraft.draftId});assert.equal(saved.draft.changes[0].content,text);
   assert.equal(await page.evaluate(()=>Boolean(window.branchFixtureXss)),false);
   assert.equal(Object.hasOwn((await snapshot('owner',repositoryId)).refs,ref('must-not-move')),false);
   await other.close();await discard('owner',saved.draft);
   await page.reload();await idle(page);await selectRepository(page);
  });

  await scenario('late branch-state response cannot restore private UI after page hiding and live-session revocation',async()=>{
   const fault=arm(({data})=>data?.action==='branchState',{phase:'after'});
   await page.locator('#branch-state-refresh').click();await fault.entered();
   await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})));
   assert.equal(await page.locator('#branch-management').count(),0);
   active.delete(users.owner.sessionId);
   await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
   await page.getByText('The live session or write permission is unavailable. Sign in again and refresh.',{exact:true}).waitFor();
   fault.release();await page.waitForTimeout(50);
   assert.equal(await page.locator('#branch-management').count(),0);
   assert.equal(await page.locator('#repository option').count(),0);
   active.add(users.owner.sessionId);
   await page.reload();await idle(page);await selectRepository(page);
  });

  for(const p of pages.filter(p=>!p.isClosed())){
   assert.equal(await p.evaluate(()=>localStorage.length+sessionStorage.length),0);
   assert.deepEqual(await p.evaluate(async()=>indexedDB.databases?await indexedDB.databases():[]),[]);
  }
  assert.equal(external,0);assert.deepEqual(errors,[]);
  assert.ok(requests.some(r=>r.path==='/native-draft.js'&&r.status===200));
  assert.ok(requests.some(r=>r.action==='branchState'&&r.forwarded&&r.status===200));
  console.log('BRANCH_BROWSER_RESULT '+JSON.stringify({browser:browser.version(),scenarios,accessibility,languageLabels,external,pageErrors:errors,mutatingRequests:attempts.length}));
  return {scenarios,expectedRefs,absentRefs};
 }finally{
  blockOutcomes=false;active.add(users.owner.sessionId);for(const release of releases)release();
  for(const p of pages)if(!p.isClosed())await p.close();await context.close();await browser.close();await rm(root,{recursive:true,force:true});
 }
}
