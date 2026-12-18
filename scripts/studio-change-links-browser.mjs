// Actual Chromium sends each same-origin request through the real TLS fixture.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {mkdtemp,mkdir,rm} from 'node:fs/promises';
const require=createRequire(import.meta.url),{chromium}=require('playwright');
const origin='https://studio.veyrost.com';
function bounded(promise,label,ms=15000){
 let timer;return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Browser acceptance timeout: '+label)),ms);})]).finally(()=>clearTimeout(timer));
}
const actionOf=request=>{try{return JSON.parse(request.postData()||'{}').action||null;}catch{return null;}};
function headersOf(source){
 const result={};for(const [key,value]of Object.entries(source)){
  if(['connection','keep-alive','transfer-encoding','content-length'].includes(key.toLowerCase())||value===undefined)continue;
  result[key]=Array.isArray(value)?value.join(', '):String(value);
 }return result;
}
export async function changeLinksBrowserAcceptance({wire,users,tokens,api,links,scope,repositoryId,projectId,alpha,
 browserIssueId,browserTitle,oldOid,mainOid,commits,closedPullId,mergedPullId,openPullId,active,persisted}){
 const root=await mkdtemp('/tmp/studio-change-links-browser-');
 await mkdir(root+'/config');await mkdir(root+'/cache');
 const browser=await chromium.launch({headless:true,executablePath:process.env.STUDIO_CHROMIUM_PATH,
  env:{...process.env,XDG_CONFIG_HOME:root+'/config',XDG_CACHE_HOME:root+'/cache'},args:['--no-sandbox','--disable-dev-shm-usage']});
 const runtime={playwright:require('playwright/package.json').version,chromium:browser.version()};
 assert.deepEqual(runtime,{playwright:'1.66.0',chromium:'160.0.8195.19'});
 assert.equal(process.env.STUDIO_CHROMIUM_PATH,chromium.executablePath());
 console.log('CHANGE_LINK_BROWSER_RUNTIME '+JSON.stringify(runtime));
 const releases=[],contexts=[],pageErrors=[],transportErrors=[],failures=[],observedResponseAborts=[];
 const expectedFailures=new WeakSet(),forwarded=new WeakMap(),received=new WeakSet();
 const nativeReads=[],mutationRequests=[],allActions=[],axeEvidence=[],scenarios=[];let external=0,fault=null,dialogs=[];
 const axe=readFileSync(require.resolve('axe-core/axe.min.js'),'utf8');
 const mark=name=>{scenarios.push(name);console.log('PASS change links browser '+name);};
 async function contextFor(index,locale='en-US'){
  const context=await browser.newContext({viewport:{width:360,height:820},locale});contexts.push(context);
  await context.addInitScript({content:axe});
  await context.addCookies([{name:'__Host-studio-session',value:tokens[index],url:origin,secure:true,httpOnly:true,sameSite:'Lax'}]);
  await context.route('**/*',async route=>{
   const request=route.request(),url=new URL(request.url()),action=actionOf(request);
   if(url.origin!==origin){external++;expectedFailures.add(request);await route.abort();return;}
   const raw=request.postDataBuffer(),headers=await request.allHeaders();
   if(action)allActions.push({path:url.pathname,action});
   if(url.pathname==='/api/native-git'&&action==='workspaceRead'){const data=JSON.parse(raw);nativeReads.push({operation:data.operation,revision:data.revision,ref:data.ref,oid:data.oid});}
   if(url.pathname==='/api/change-links'&&['attachCommit','attachPull','remove'].includes(action))
    mutationRequests.push({data:JSON.parse(raw),subject:headers['x-veyrost-subject']});
   try{
    let selected=null;
    if(fault&&!fault.used&&fault.path===url.pathname&&(!fault.action||fault.action===action)){
     selected=fault;selected.used=true;selected.request=request;selected.data=raw?JSON.parse(raw):null;selected.headers=headers;
     selected.enter?.();if(selected.before)await selected.before;
     if(selected.mode==='before'){expectedFailures.add(request);await route.abort('failed');return;}
    }
    const result=await wire(url.pathname+url.search,{method:request.method(),headers,...(raw?{body:raw}:{})});
    const payload={status:result.status,headers:headersOf(result.headers),body:result.bytes};
    forwarded.set(request,payload);
    if(selected){selected.result=result;selected.respond?.();if(selected.after)await selected.after;}
    if(selected?.mode==='after'){expectedFailures.add(request);await route.abort('failed');return;}
    await route.fulfill(payload);
   }catch(error){
    if(!expectedFailures.has(request)||!request.failure())transportErrors.push({path:url.pathname,action,message:String(error.message).slice(0,160)});
    expectedFailures.add(request);try{await route.abort('failed');}catch(abortError){
     if(!request.failure())transportErrors.push({path:url.pathname,action,message:String(abortError.message).slice(0,160)});
    }
   }
  });
  const page=await context.newPage();page.setDefaultTimeout(15000);
  page.on('pageerror',error=>pageErrors.push(error.message.slice(0,200)));
  page.on('response',response=>{
   const request=response.request(),value=forwarded.get(request);
   if(value&&response.status()===value.status)received.add(request);
  });
  page.on('requestfailed',request=>{
   if(expectedFailures.has(request))return;
   const event={path:new URL(request.url()).pathname,action:actionOf(request),error:request.failure()?.errorText||'unknown'};
   // A client may abort after receiving a fully forwarded response. Record
   // it separately; the required UI and persisted effects are checked below.
   if(event.path.startsWith('/api/')&&event.error==='net::ERR_ABORTED'&&received.has(request))observedResponseAborts.push(event);
   else failures.push(event);
  });
  let dialogChoice='dismiss';
  page.on('dialog',async dialog=>{
   dialogs.push({type:dialog.type(),choice:dialogChoice});
   await (dialogChoice==='accept'?dialog.accept():dialog.dismiss());
  });
  return {context,page,setDialog:choice=>{dialogChoice=choice;}};
 }
 async function completed(page,response){
  const request=response.request(),value=forwarded.get(request),name=actionOf(request);
  assert.ok(value,'response is correlated with actual forwarded TLS bytes');
  assert.equal(response.status(),value.status);
  const contentType=value.headers['content-type']??null;
  assert.equal(await response.headerValue('content-type'),contentType);
  if(contentType===null){
   // Some legacy validation errors deliberately return no content-type/body.
   assert.ok(value.status>=400);assert.equal(value.body.length,0);return null;
  }
  assert.match(contentType,/^application\/json/);
  const body=JSON.parse(value.body);
  if(value.status===200&&['attachCommit','attachPull','remove'].includes(name)){
   assert.equal(body.receipt.action,name);
   const row=page.locator('[data-link-id="'+body.link.linkId+'"]');
   await row.waitFor({state:name==='remove'?'detached':'visible'});
   const actor=users.findIndex(user=>user.ownerId===body.subjectId);assert.ok(actor>=0);
   const stored=await links(actor,{action:'outcome',operationId:body.receipt.operationId});
   assert.deepEqual(stored.receipt,body.receipt);
   assert.equal(stored.link.linkId,body.link.linkId);assert.equal(stored.link.state,name==='remove'?'removed':'active');
  }
  return body;
 }
 async function action(page,name,perform,status=200){
  const responsePromise=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/change-links'&&actionOf(response.request())===name);
  await perform();const response=await responsePromise;assert.equal(response.status(),status,name);
  return completed(page,response);
 }
 async function hostAction(page,path,name,perform,status=200){
  const awaited=page.waitForResponse(response=>new URL(response.url()).pathname===path&&actionOf(response.request())===name);
  await perform();const response=await awaited;assert.equal(response.status(),status,path+' '+name);
  return completed(page,response);
 }
 const settled=page=>page.waitForFunction(()=>{
  const panel=document.querySelector('#change-links');
  return panel&&panel.querySelector('#cl-refresh')&&!panel.querySelector('#cl-refresh').disabled;
 });
 async function issuePage(page,language='en'){
  await page.goto(origin+'/projects');
  await page.locator('#projects button').filter({hasText:'Linked delivery project'}).first().waitFor();
  await page.locator('#language').selectOption(language);
  await page.waitForFunction(value=>document.documentElement.lang===value,language);
  const chosen=page.locator('#projects button').filter({hasText:'Linked delivery project'}).first();
  await chosen.click();
  await page.locator('.board button').filter({hasText:browserTitle}).click();
  await page.locator('#issue').getByText(browserTitle,{exact:false}).first().waitFor();
  await settled(page);
 }
 async function chooseRepository(page){
  for(let attempt=0;attempt<7;attempt++){
   if(await page.locator('#cl-repository option').evaluateAll((nodes,id)=>nodes.some(n=>n.value===id),repositoryId))break;
   const more=page.locator('#cl-more-repositories');assert.equal(await more.isEnabled(),true);await more.click();await settled(page);
  }
  await page.locator('#cl-repository').selectOption(repositoryId);await settled(page);
 }
 async function visual(page,language,host){
  for(const width of [320,360,1280]){
   await page.setViewportSize({width,height:900});
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),true,host+' '+language+' '+width);
  }
  const result=await page.evaluate(async()=>{
   const output=await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}});
   return {violations:output.violations.map(x=>({id:x.id,impact:x.impact,nodes:x.nodes.map(n=>n.target).slice(0,4)})),
    incomplete:output.incomplete.map(x=>x.id)};
  });
  const evidence={language,host,width:1280,...result};axeEvidence.push(evidence);
  console.log('CHANGE_LINK_BROWSER_AXE '+JSON.stringify(evidence));assert.deepEqual(result.violations,[]);
 }
 const privateStorage=page=>page.evaluate(async()=>{
  const databases=typeof indexedDB.databases==='function'?await indexedDB.databases():[];
  return {local:localStorage.length,session:sessionStorage.length,databases:databases.length};
 });
 try{
  for(const language of ['en','tg','ru']){
   const {page,setDialog}=await contextFor(0,language==='en'?'en-US':language==='tg'?'tg-TJ':'ru-RU');
   await issuePage(page,language);
   const translated={en:'Language',tg:'Забон',ru:'Язык'}[language];
   assert.equal(await page.locator('#language').getAttribute('aria-label'),translated);
   await chooseRepository(page);
   await page.locator('#cl-kind').selectOption('commit');await settled(page);
   await page.locator('#cl-ref').selectOption('refs/heads/main');await settled(page);
   const first=await page.locator('#cl-commit option').evaluateAll(nodes=>nodes.map(n=>n.value).filter(Boolean));
   assert.equal(first.length,25);assert.deepEqual(first,[...commits].reverse().slice(0,25));
   const next=await action(page,'candidates',()=>page.locator('#cl-more-commits').click());
   assert.equal(next.commits.length,5);assert.equal(next.nextOffset,null);await settled(page);
   await page.locator('#cl-previous-commits').click();await settled(page);
   await page.locator('#cl-commit').selectOption(oldOid);
   // Link-only refresh cannot replace or silently save existing dirty forms.
   const body=page.locator('#issue form [name=body]').first(),comment=page.locator('#issue form [name=body]').last();
   await body.fill('Unsaved issue body '+language);await comment.fill('Unsaved comment '+language);
   await body.focus();await body.evaluate(input=>input.setSelectionRange(2,9));
   const bodyHandle=await body.elementHandle();
   await action(page,'issueLinks',()=>page.locator('#cl-refresh').click());await settled(page);
   assert.equal(await body.inputValue(),'Unsaved issue body '+language);assert.equal(await comment.inputValue(),'Unsaved comment '+language);
   assert.equal(await bodyHandle.evaluate(input=>input.isConnected),true);
   assert.deepEqual(await body.evaluate(input=>[input.selectionStart,input.selectionEnd]),[2,9]);
   await chooseRepository(page);await page.locator('#cl-kind').selectOption('commit');await settled(page);
   await page.locator('#cl-exact-oid').fill(oldOid);
   const attached=await action(page,'attachCommit',async()=>{await page.locator('#cl-attach').focus();await page.keyboard.press('Enter');});
   await settled(page);assert.equal(attached.link.target.oid,oldOid);
   assert.equal(await body.inputValue(),'Unsaved issue body '+language);assert.equal(await comment.inputValue(),'Unsaved comment '+language);
   const row=page.locator('[data-link-id="'+attached.link.linkId+'"]');
   await visual(page,language,'issue');
   const beforeNavigation=page.url(),dialogCount=dialogs.length;
   setDialog('dismiss');const discardPrompt=page.waitForEvent('dialog');
   await row.locator('[data-cl-action=open-target]').click();await discardPrompt;await page.waitForLoadState('networkidle');
   assert.equal(page.url(),beforeNavigation);assert.equal(await body.inputValue(),'Unsaved issue body '+language);
   assert.ok(dialogs.length>dialogCount,'dirty navigation is explicitly reconciled');
   setDialog('accept');await row.locator('[data-cl-action=open-target]').click();
   await page.waitForURL(origin+'/git-workspace#change-link='+attached.link.linkId);
   await page.locator('#ws-content').getByText(oldOid,{exact:false}).first().waitFor();
   assert.equal(await page.locator('#ws-repository').inputValue(),repositoryId);
   assert.ok((await page.locator('#ws-content').textContent()).includes('Synthetic commit 10'));
   assert.equal((await page.locator('#ws-content').textContent()).includes('Synthetic commit 30'),false);
   await settled(page);
   const pinnedText=await page.locator('#ws-pin').textContent(),pinnedRef=await page.locator('#ws-branch').inputValue();
   const alternateLanguage=language==='en'?'ru':'en';
   await hostAction(page,'/api/native-git','workspaceRead',()=>page.locator('#ws-language').selectOption(alternateLanguage));
   await page.waitForFunction(value=>document.documentElement.lang===value,alternateLanguage);await settled(page);
   await page.locator('#ws-content').getByText(oldOid,{exact:false}).first().waitFor();
   assert.equal(await page.locator('#ws-pin').textContent(),pinnedText);
   assert.equal(await page.locator('#ws-branch').inputValue(),pinnedRef);
   assert.equal(await page.locator('#ws-repository').inputValue(),repositoryId);
   assert.deepEqual(nativeReads.at(-1),{operation:'commit',revision:attached.link.target.repositoryRevision,ref:pinnedRef,oid:oldOid});
   await hostAction(page,'/api/native-git','workspaceRead',()=>page.locator('#ws-language').selectOption(language));
   await page.waitForFunction(value=>document.documentElement.lang===value,language);await settled(page);
   assert.equal(await page.locator('#ws-pin').textContent(),pinnedText);
   await visual(page,language,'commit');
   await page.locator('[data-link-id="'+attached.link.linkId+'"] [data-cl-action=open-issue]').click();
   await page.waitForURL(origin+'/projects#change-link='+attached.link.linkId);
   await page.locator('#issue').getByText(browserTitle,{exact:false}).first().waitFor();await settled(page);
   const removed=await action(page,'remove',()=>page.locator('[data-link-id="'+attached.link.linkId+'"] [data-cl-action=remove]').click());
   assert.equal(removed.link.state,'removed');await settled(page);
   await page.reload();await page.waitForLoadState('networkidle');
   assert.equal(await page.locator('#issue form').count(),0,'removed explicit link never falls back to an unrelated issue');
   await issuePage(page,language);await chooseRepository(page);
   await page.locator('#cl-kind').selectOption('pull');await settled(page);
   assert.equal(await page.locator('#cl-pull option').evaluateAll(nodes=>nodes.filter(n=>n.value).length),64);
   const chosenPull=language==='tg'?mergedPullId:closedPullId;
   await page.locator('#cl-pull').selectOption(chosenPull);
   const pullAttached=await action(page,'attachPull',()=>page.locator('#cl-attach').click());await settled(page);
   const beforePullActions=allActions.length;
   await page.locator('[data-link-id="'+pullAttached.link.linkId+'"] [data-cl-action=open-target]').click();
   await page.waitForURL(origin+'/git-collaboration#change-link='+pullAttached.link.linkId);
   await page.locator('#detail').getByText(pullAttached.link.target.title,{exact:false}).first().waitFor();await settled(page);
   assert.equal(allActions.slice(beforePullActions).some(x=>x.action==='pullCompare'),false,'closed or merged metadata does not request an ineligible diff');
   const draftComment=page.locator('#detail textarea').first();
   if(await draftComment.count()){
    await draftComment.fill('Unsaved review note '+language);
    const handle=await draftComment.elementHandle();
    await action(page,'targetLinks',()=>page.locator('#cl-refresh').click());await settled(page);
    assert.equal(await draftComment.inputValue(),'Unsaved review note '+language);
    assert.equal(await handle.evaluate(input=>input.isConnected),true);
   }
   await visual(page,language,'pull');
   setDialog('accept');await page.locator('[data-link-id="'+pullAttached.link.linkId+'"] [data-cl-action=open-issue]').click();
   await page.waitForURL(origin+'/projects#change-link='+pullAttached.link.linkId);await settled(page);
   await action(page,'remove',()=>page.locator('[data-link-id="'+pullAttached.link.linkId+'"] [data-cl-action=remove]').click());await settled(page);
   assert.deepEqual(await privateStorage(page),{local:0,session:0,databases:0});
   await page.close();
   mark(language+' keyboard commit/PR picker, exact older target, reciprocal navigation, dirty forms, removal/reload and no private storage');
  }

  const {page,context,setDialog}=await contextFor(0);setDialog('accept');
  await issuePage(page);await chooseRepository(page);
  await page.locator('#cl-kind').selectOption('pull');await settled(page);await page.locator('#cl-pull').selectOption(openPullId);
  const editablePull=await action(page,'attachPull',()=>page.locator('#cl-attach').click());await settled(page);
  await page.locator('[data-link-id="'+editablePull.link.linkId+'"] [data-cl-action=open-target]').click();
  await page.waitForURL(origin+'/git-collaboration#change-link='+editablePull.link.linkId);await settled(page);
  const reviewText=page.locator('#detail textarea').first();assert.equal(await reviewText.count(),1);
  const commentForm=reviewText.locator('xpath=ancestor::form');
  await reviewText.fill(' ');
  await hostAction(page,'/api/native-git','reviewComment',()=>commentForm.locator('button[type=submit]').click(),400);
  await page.waitForFunction(()=>{const n=document.querySelector('#detail textarea');return n&&!n.disabled;});await settled(page);
  assert.equal(await reviewText.inputValue(),' ');assert.equal(await page.locator('#change-links').isVisible(),true);
  await reviewText.fill('Unsaved canonical review conversation');await reviewText.focus();await reviewText.evaluate(n=>n.setSelectionRange(3,11));
  const reviewHandle=await reviewText.elementHandle();
  await action(page,'targetLinks',()=>page.locator('#cl-refresh').click());await settled(page);
  assert.equal(await reviewText.inputValue(),'Unsaved canonical review conversation');
  assert.equal(await reviewHandle.evaluate(n=>n.isConnected),true);
  assert.deepEqual(await reviewText.evaluate(n=>[n.selectionStart,n.selectionEnd]),[3,11]);
  setDialog('dismiss');const localePrompt=page.waitForEvent('dialog');
  await page.locator('#language').selectOption('ru');await localePrompt;
  assert.equal(await page.locator('#language').inputValue(),'en');
  assert.equal(await reviewText.inputValue(),'Unsaved canonical review conversation');
  setDialog('accept');await page.locator('[data-link-id="'+editablePull.link.linkId+'"] [data-cl-action=open-issue]').click();
  await page.waitForURL(origin+'/projects#change-link='+editablePull.link.linkId);await settled(page);
  await action(page,'remove',()=>page.locator('[data-link-id="'+editablePull.link.linkId+'"] [data-cl-action=remove]').click());await settled(page);
  mark('open-PR failed comment save retains form/panel; dirty value/selection/node survive link refresh and rejected locale change');

  async function prepareCommit(target=commits[2]){
   await issuePage(page);await chooseRepository(page);
   await page.locator('#cl-kind').selectOption('commit');await settled(page);
   await page.locator('#cl-exact-oid').fill(target);
  }
  await issuePage(page);
  const failedBody=page.locator('#issue form [name=body]').first(),failedForm=failedBody.locator('xpath=ancestor::form');
  await failedBody.fill('Unsaved body after actual project conflict');
  const failedHandle=await failedBody.elementHandle();
  const currentBoard=await api(0,'/api/projects',{action:'board',orgId:alpha,projectId,after:0,query:'',status:''});
  await api(0,'/api/projects',{action:'settings',orgId:alpha,projectId,revision:currentBoard.project.revision,
   name:currentBoard.project.name,description:'Actual edit before browser save',archived:false});
  await hostAction(page,'/api/projects','edit_issue',()=>failedForm.locator('button[type=submit]').click(),409);
  await page.waitForFunction(()=>{const n=document.querySelector('#issue form [name=body]');return n&&!n.disabled;});await settled(page);
  assert.equal(await failedBody.inputValue(),'Unsaved body after actual project conflict');
  assert.equal(await failedHandle.evaluate(n=>n.isConnected),true);assert.equal(await page.locator('#change-links').isVisible(),true);
  setDialog('accept');await page.locator('#refresh').click();await settled(page);
  mark('actual stale project-save conflict retains dirty issue form and its link panel before explicit refresh');

  await prepareCommit();
  let before=await persisted(),attempts=mutationRequests.length;
  let responseDropped;
  const committedResponse=new Promise(resolve=>{responseDropped=resolve;});
  fault={path:'/api/change-links',action:'attachCommit',mode:'after',respond:responseDropped};
  await page.locator('#cl-attach').click();
  await bounded(committedResponse,'server committed before dropping its response');
  await page.waitForFunction(()=>document.querySelector('#cl-retry')?.disabled===false);
  assert.equal(fault.used,true);assert.equal(fault.result.status,200);
  const frozenAfter=JSON.parse(JSON.stringify(fault.data)),committed=JSON.parse(fault.result.bytes);
  assert.equal(mutationRequests.length,attempts+1,'no automatic retry after a lost committed response');
  const committedState=await persisted();
  assert.equal(committedState.links,before.links+1);assert.equal(committedState.events,before.events+1);
  fault=null;
  await action(page,'attachCommit',()=>page.locator('#cl-retry').click());await settled(page);
  assert.deepEqual(mutationRequests.at(-1).data,frozenAfter);
  assert.equal(mutationRequests.at(-1).subject,users[0].ownerId);
  assert.deepEqual(await persisted(),committedState,'manual exact replay charges nothing');
  assert.equal((await links(0,{action:'outcome',operationId:frozenAfter.operationId})).link.linkId,committed.link.linkId);
  await action(page,'remove',()=>page.locator('[data-link-id="'+committed.link.linkId+'"] [data-cl-action=remove]').click());await settled(page);
  mark('lost response after actual commit permits only manual identical replay with one stored effect');

  await prepareCommit(commits[3]);before=await persisted();attempts=mutationRequests.length;
  let requestIntercepted;
  const unsentRequest=new Promise(resolve=>{requestIntercepted=resolve;});
  fault={path:'/api/change-links',action:'attachCommit',mode:'before',enter:requestIntercepted};
  await page.locator('#cl-attach').click();await bounded(unsentRequest,'request intercepted before forwarding');
  await page.waitForFunction(()=>document.querySelector('#cl-outcome')?.disabled===false);
  const frozenBefore=JSON.parse(JSON.stringify(fault.data));assert.equal(mutationRequests.length,attempts+1);
  assert.deepEqual(await persisted(),before,'pretransport failure has no server effect');
  fault=null;
  const absent=await action(page,'outcome',()=>page.locator('#cl-outcome').click());
  assert.equal(absent.receipt,null);assert.equal(absent.link,null);
  assert.equal(await page.locator('#cl-retry').isVisible(),true);
  assert.equal(mutationRequests.length,attempts+1,'null outcome does not auto-resend or claim success');
  const retried=await action(page,'attachCommit',()=>page.locator('#cl-retry').click());await settled(page);
  assert.deepEqual(mutationRequests.at(-1).data,frozenBefore);
  assert.equal((await persisted()).links,before.links+1);
  await action(page,'remove',()=>page.locator('[data-link-id="'+retried.link.linkId+'"] [data-cl-action=remove]').click());await settled(page);
  mark('offline-before-send unknown result stays frozen after null outcome until explicit original retry');

  await prepareCommit(commits[4]);
  const dirty=page.locator('#issue form [name=body]').first();await dirty.fill('Actor A unsaved private form');
  before=await persisted();
  await context.addCookies([{name:'__Host-studio-session',value:tokens[1],url:origin,secure:true,httpOnly:true,sameSite:'Lax'}]);
  await action(page,'attachCommit',()=>page.locator('#cl-attach').click(),403);
  await page.waitForFunction(()=>document.querySelectorAll('#issue form,#project form').length===0);
  assert.equal((await page.locator('body').textContent()).includes('Actor A unsaved private form'),false);
  assert.deepEqual(await persisted(),before);
  assert.equal(mutationRequests.at(-1).subject,users[0].ownerId,'frozen intended identity is not replaced by the cookie');
  await prepareCommit(commits[4]);
  const asB=await action(page,'attachCommit',()=>page.locator('#cl-attach').click());await settled(page);
  assert.equal(asB.subjectId,users[1].ownerId);assert.equal(mutationRequests.at(-1).subject,users[1].ownerId);
  await action(page,'remove',()=>page.locator('[data-link-id="'+asB.link.linkId+'"] [data-cl-action=remove]').click());await settled(page);
  mark('equally authorized cookie switch is denied before persistence and clears whole host; fresh B capability permits B action');

  // The legacy issue response intentionally has no subjectId. Hold its real A
  // response, switch to B, then require the widget's capability/both-side check.
  await context.addCookies([{name:'__Host-studio-session',value:tokens[0],url:origin,secure:true,httpOnly:true,sameSite:'Lax'}]);
  await page.goto(origin+'/projects');
  await page.locator('#projects button').filter({hasText:'Linked delivery project'}).first().waitFor();
  await page.locator('#projects button').filter({hasText:'Linked delivery project'}).first().click();
  let responseReady,releaseIssue;
  const ready=new Promise(resolve=>{responseReady=resolve;}),heldIssue=new Promise(resolve=>{releaseIssue=resolve;});
  releases.push(releaseIssue);
  fault={path:'/api/projects',action:'issue',mode:'hold',respond:responseReady,after:heldIssue};
  await page.locator('.board button').filter({hasText:browserTitle}).click();
  await bounded(ready,'real legacy issue response');
  assert.equal(Object.hasOwn(JSON.parse(fault.result.bytes),'subjectId'),false);
  await context.addCookies([{name:'__Host-studio-session',value:tokens[1],url:origin,secure:true,httpOnly:true,sameSite:'Lax'}]);
  releaseIssue();fault=null;
  await page.waitForFunction(()=>document.querySelectorAll('#issue form').length===0);
  await page.waitForLoadState('networkidle');
  assert.equal(await page.locator('#issue form').count(),0);
  mark('legacy issue response without subjectId cannot combine A content with B widget authority');

  await context.addCookies([{name:'__Host-studio-session',value:tokens[0],url:origin,secure:true,httpOnly:true,sameSite:'Lax'}]);
  await issuePage(page);
  let responseEntered,releaseLate;
  const entered=new Promise(resolve=>{responseEntered=resolve;}),held=new Promise(resolve=>{releaseLate=resolve;});
  releases.push(releaseLate);
  fault={path:'/api/change-links',action:'issueLinks',mode:'hold',respond:responseEntered,after:held};
  await page.locator('#cl-refresh').click();await bounded(entered,'held actual issue links');
  expectedFailures.add(fault.request);
  await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})));
  assert.equal(await page.locator('#issue form').count(),0);
  active.delete(users[0].sessionId);
  await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
  releaseLate();fault=null;
  await page.waitForLoadState('networkidle');
  assert.equal(await page.locator('#issue form').count(),0);
  assert.equal(await page.locator('[data-link-id]').count(),0);
  active.add(users[0].sessionId);
  for(const fragment of ['#change-link=not-a-uuid','#change-link='+committed.link.linkId+'&extra=1']){
   await page.goto(origin+'/git-workspace'+fragment);await page.waitForLoadState('networkidle');
   assert.equal(await page.locator('#ws-content').getByText('Synthetic commit 30',{exact:false}).count(),0);
   assert.equal(await page.locator('#ws-content button').count(),0,'invalid explicit target never loads a default repository');
  }
  assert.deepEqual(await privateStorage(page),{local:0,session:0,databases:0});
  mark('late responses/access loss/pagehide clear private state and malformed explicit links never fall back to branch tip');

  assert.equal(external,0);assert.deepEqual(pageErrors,[]);assert.deepEqual(transportErrors,[]);assert.deepEqual(failures,[]);
  assert.ok(allActions.length<1200,'bounded actual request footprint');
  const result={runtime,scenarios,axe:axeEvidence,external,pageErrors,transportErrors,observedResponseAborts,unexpectedFailures:failures,
   mutatingRequests:mutationRequests.length,apiRequests:allActions.length,viewports:[320,360,1280],
   accessibilityWidth:1280,keyboardStartWidth:360,consoleMonitored:false};
  console.log('CHANGE_LINK_BROWSER_RESULT '+JSON.stringify(result));
  return result;
 }finally{
  fault=null;for(const release of releases)release();active.add(users[0].sessionId);
  for(const context of contexts)await context.close();
  await browser.close();await rm(root,{recursive:true,force:true});
 }
}
