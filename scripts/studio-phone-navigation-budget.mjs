// Offline performance and keyboard fixture for actual Studio UI modules. CPU
// throttled Chromium and fixed RPC latency are not production phone figures.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {performance} from 'node:perf_hooks';
import {setTimeout as delay} from 'node:timers/promises';
import guest from '../studio/ide-worker.mjs';
import {createStudioGuestEntry} from '../studio/team-guest-entry.mjs';
import {workspaceOnboardingPage} from '../studio/workspace-onboarding.mjs';
import {createProjectApp} from '../studio/project-app.mjs';

const {chromium}=createRequire(import.meta.url)('playwright');
const origin='https://studio.veyrost.com',account='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa';
const uid=n=>n.repeat(8)+'-'+n.repeat(4)+'-4'+n.repeat(3)+'-8'+n.repeat(3)+'-'+n.repeat(12);
const epoch=Date.now(),identity={ownerId:account,sessionId:uid('b'),mfaAt:epoch,expiresAt:epoch+240000,aal:'aal2',anonymous:false,revoked:false};
const orgs=[{id:uid('1'),name:'Atlas',slug:'atlas',role:'owner'},{id:uid('2'),name:'Ravzan',slug:'ravzan',role:'owner'}];
const projects=orgs.map((org,i)=>({id:uid(String(i+3)),orgId:org.id,name:org.name+' build',description:'Synthetic project board',archived:false,revision:1}));
const unavailable={...projects[1],id:uid('5'),name:'Ravzan reports'};
const savedIssue=uid('6'),justCreated={...unavailable,id:uid('7'),name:'Ravzan prototype'};
let created=false;
const paths=new Set(['/workspace-start','/workspace-start.css','/workspace-start.js','/api/collaboration','/api/projects','/projects','/project.js','/project.css']);
const rpcLatency=Number(process.env.STUDIO_QA_RPC_MS||120);
const repeats=Number(process.env.STUDIO_QA_PHONE_REPEATS||3);
assert.ok(Number.isInteger(repeats)&&repeats>=1&&repeats<=6);
assert.ok(Number.isInteger(rpcLatency)&&rpcLatency>=1&&rpcLatency<=500);
const validateFocus=process.env.STUDIO_QA_REQUIRE_PROJECT_FOCUS==='1';
const validateCompany=process.env.STUDIO_QA_REQUIRE_COMPANY_CONTEXT==='1';
const validateSelection=process.env.STUDIO_QA_REQUIRE_SAFE_SELECTION==='1';
const publishedAssets=new Set(['https://veyrost.com/assets/veyrost-emblem.png','https://veyrost.com/assets/veyrost-emblem.svg','https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm']);
const fixtureCookie='__Host-studio-session=mock-private-journey';
const store={async run(_identity,value){
 const p=projects.find(x=>x.orgId===value.orgId);if(!p)throw new Error('Unknown fixture org');
 if(value.action==='list')return {orgId:p.orgId,role:'owner',subjectId:account,projects:p.orgId===unavailable.orgId?[p,unavailable,...(created?[justCreated]:[])]:[p]};
 if(value.action==='create'&&value.name===justCreated.name){created=true;return {projectId:justCreated.id};}
 if(value.action==='board'&&[unavailable.id,justCreated.id].includes(value.projectId))throw Object.assign(new Error('Temporary board error'),{code:'UNAVAILABLE'});
 if(value.action==='board'&&value.projectId===p.id)return {orgId:p.orgId,subjectId:account,role:'owner',project:p,issues:[],labels:[],milestones:[],members:[],events:[]};
 // Both projects are editable by this actor, and both start at revision 1.
 // An ordinary help write must target the board the user can actually see.
 if(value.action==='create_issue'&&value.revision===1&&[p.id,unavailable.id].includes(value.projectId))return {issueId:savedIssue};
 if(value.action==='issue'&&value.issueId===savedIssue)return {issue:{id:savedIssue,number:1,title:'[Help] Ordinary failed-selection question',
  body:'The correct project is the one still on my screen.',status:'backlog',priority:'normal',labelIds:[],assignee:null,milestoneId:null,author:account},comments:[]};
 throw new Error('Unexpected fixture action '+value.action);
}};
const project=createProjectApp({enabled:true,store,verifyBrowserSession:async h=>h===fixtureCookie?identity:null,admit:async()=>true});
const team={async fetch(r){
 const p=new URL(r.url).pathname;
 if(p.startsWith('/workspace-start'))return workspaceOnboardingPage(r,{nativeGit:false,personalProjects:true,teamLocale:true,binding:r.headers.get('cookie')===fixtureCookie?'5'.repeat(64):null});
 if(p==='/api/collaboration')return Response.json({subjectId:account,organizations:orgs,invitations:[]});
 return project(r);
}};
const router=createStudioGuestEntry({enabled:true,guest,team,ownsTeamPath:path=>paths.has(path)});
const debug=[],samples=[];
const browser=await chromium.launch({executablePath:process.env.STUDIO_CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
try{
 for(const width of [320,360])for(let n=0;n<repeats;n++){
  created=false;
  const context=await browser.newContext({locale:'en-US',isMobile:true,hasTouch:true,viewport:{width,height:740},serviceWorkers:'block'});
  const page=await context.newPage(),rpc=[],errors=[],unexpected=[];
  const cdp=await context.newCDPSession(page);await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
  page.on('pageerror',error=>errors.push(error.message));
  await context.route('**/*',async route=>{
   const q=route.request(),url=new URL(q.url());let row;
   if(url.origin!==origin){
    if(!publishedAssets.has(url.href)||q.method()!=='GET')unexpected.push([url.origin+url.pathname,q.method()]);
    return route.abort();
   }
   const bytes=q.postDataBuffer();
   if(bytes&&['/api/collaboration','/api/projects'].includes(url.pathname)){
    const input=JSON.parse(bytes.toString());
    row=[url.pathname,input.action,input.orgId||null,input.projectId||null];rpc.push(row);
    await delay(rpcLatency);
   }
   const r=await router.fetch(new Request(url,{method:q.method(),headers:await q.allHeaders(),...(bytes?{body:bytes}:{})}));
   if(row)row.push(r.status);
   await route.fulfill({status:r.status,headers:Object.fromEntries(r.headers),body:Buffer.from(await r.arrayBuffer())});
  });
  const metrics={width,step:{}};
  const step=async(name,fn)=>{
   const start=performance.now(),before=rpc.length;
   await fn();
   metrics.step[name]={ms:Math.round(performance.now()-start),api:rpc.length-before};
  };
  const goto=path=>page.goto(origin+path);
  const btn=(name)=>page.getByRole('button',{name,exact:true});
  const focused=()=>page.evaluate(()=>({tag:document.activeElement?.tagName,id:document.activeElement?.id,text:document.activeElement?.tagName==='BODY'?'':document.activeElement?.textContent?.slice(0,80),insideProject:!!document.activeElement?.closest('#project')}));
  try{
   await step('guestReady',async()=>{await goto('/');await page.waitForFunction(()=>document.documentElement.dataset.studioReady==='true');});
   await step('guestToSignIn',async()=>{await page.locator('#studio-private-open').click();await page.locator('#sign-in').waitFor();});
   await context.addCookies([{name:'__Host-studio-session',value:'mock-private-journey',url:origin,httpOnly:true,secure:true,sameSite:'Lax'}]);
   await step('workspaceReady',async()=>{await goto('/workspace-start');await page.locator('button.choice').first().waitFor();});
   await page.locator('#language').selectOption('en');
   await step('companyList',async()=>{await page.getByRole('button',{name:/For a company or team/}).click();await btn('Ravzan · @ravzan').waitFor();});
   await step('secondCompany',async()=>{await btn('Ravzan · @ravzan').click();await page.getByRole('heading',{name:'Ravzan',exact:true}).waitFor();});
   await step('workspaceToProjects',async()=>{await page.getByRole('link',{name:'Open projects and tasks',exact:true}).click();await page.locator('#projects button').first().waitFor();});
   metrics.initialOrganization=await page.locator('#organization-select option:checked').textContent();
   if(metrics.initialOrganization!=='Ravzan')await step('repairOrganizationContext',async()=>{
    await page.locator('#organization-select').selectOption(orgs[1].id);
    await btn('Ravzan build').waitFor();
   });
   const oldButtons=await page.locator('#projects button').count();
   assert.equal(oldButtons,2);
   await btn('Ravzan build').focus();
   await step('keyboardOpenProject',async()=>{await page.keyboard.press('Enter');await page.getByText('Ask for help',{exact:true}).waitFor();await page.getByText('Saved and up to date.',{exact:true}).waitFor();});
   metrics.focus=await focused();
   await page.keyboard.press('Tab');metrics.firstTab=await focused();
   await step('openHelp',async()=>{await page.getByText('Ask for help',{exact:true}).click();await page.getByRole('group',{name:'Help request',exact:true}).waitFor();});
   const counter=await page.evaluate(()=>{window.qaPanel=document.querySelector('.project-help');return document.querySelectorAll('#project *').length});
   await step('reselectCurrentProject',async()=>{await btn('Ravzan build').click();await page.waitForFunction(()=>!document.querySelector('#projects > button')?.disabled);});
   metrics.reselectRecreatedPanel=await page.evaluate(()=>window.qaPanel!==document.querySelector('.project-help'));
   metrics.renderedProjectNodes=counter;
   const help=page.getByRole('group',{name:'Help request',exact:true});
   await help.waitFor();
   await help.getByLabel('What are you stuck on?',{exact:true}).fill('Ordinary failed-selection question');
   const description=help.getByLabel('What happened, what have you tried, and what would help?',{exact:true});
   await description.fill('The correct project is the one still on my screen.');
   const ordinary=page.getByRole('group',{name:'New issue',exact:true});
   await ordinary.getByLabel('Title',{exact:true}).fill('Ordinary project question');
   await ordinary.getByLabel('Description',{exact:true}).fill('Requested from the Ravzan build board.');
   await btn('Ravzan reports').click();
   await page.getByText(/Could not confirm the operation/).waitFor();
   assert.match(await page.locator('#project h2').textContent(),/^Ravzan build$/);
   metrics.retryRetainsDraft=(await description.count())===1&&await description.inputValue()==='The correct project is the one still on my screen.';
   await ordinary.getByRole('button',{name:'Save',exact:true}).click();
   await page.waitForFunction(()=>!document.querySelector('#refresh')?.disabled);
   const write=rpc.filter(row=>row[1]==='create_issue');
   assert.equal(write.length,1);assert.equal(write[0][4],200,'fixture accepted the ordinary write');
   metrics.failedSelectionWritesToVisibleProject=write[0][3]===projects[1].id;
   if(validateFocus&&validateSelection){
    const create=page.getByRole('group',{name:'Create shared project',exact:true});
    await create.getByLabel('Name',{exact:true}).fill(justCreated.name);
    await create.getByRole('button',{name:'Create project',exact:true}).click();
    await page.getByText('Project saved. Refresh to open it.',{exact:true}).waitFor();
    metrics.createdWithoutRetargeting=created&&(await page.locator('#project h2').textContent())==='Ravzan build';
    assert.ok(metrics.createdWithoutRetargeting,'committed creation with unavailable board must not retarget old project controls');
   }

   metrics.rpcActions=rpc;
   metrics.fit=await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);
   assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
   samples.push(metrics);
  }catch(error){debug.push({rpc,errors,unexpected,url:page.url(),status:await page.locator('[role=status]').allTextContents()});throw error;}
  finally{await context.close();}
 }
 const med=nums=>nums.sort((a,b)=>a-b)[Math.floor(nums.length/2)];
 const summary=Object.fromEntries([320,360].map(width=>{
  const rows=samples.filter(x=>x.width===width);
  const steps=Object.fromEntries(Object.keys(rows[0].step).map(k=>[k,{medianMs:med(rows.map(x=>x.step[k].ms)),requests:rows[0].step[k].api}]));
  return [width,{steps,initialOrganization:rows.map(x=>x.initialOrganization),
   focus:rows.map(x=>x.focus),firstTab:rows.map(x=>x.firstTab),reselectedPanelRecreated:rows.map(x=>x.reselectRecreatedPanel),
   renderedProjectNodes:rows[0].renderedProjectNodes,fit:rows.every(x=>x.fit),createdWithoutRetargeting:rows.map(x=>x.createdWithoutRetargeting??null),
   retryRetainsDraft:rows.map(x=>x.retryRetainsDraft),failedSelectionWritesToVisibleProject:rows.map(x=>x.failedSelectionWritesToVisibleProject)}];
 }));
 console.log(JSON.stringify({cpuThrottle:4,fixtureRpcMs:rpcLatency,repeats,summary},null,2));
 assert.ok(samples.every(x=>x.fit),'both phone widths must reflow');
 if(validateSelection)assert.ok(samples.every(x=>x.retryRetainsDraft&&x.failedSelectionWritesToVisibleProject),
  'a retryable failure opening a different project must not redirect an ordinary write away from the visible project');
 if(validateFocus){
  assert.ok(samples.every(x=>x.focus.tag==='H2'&&x.focus.text==='Ravzan build'&&x.firstTab.insideProject),
   'keyboard project activation must focus the newly opened project heading, and Tab must continue inside the project');
  assert.ok(samples.every(x=>x.step.reselectCurrentProject.api===0&&!x.reselectRecreatedPanel),
   'reselecting the active board must not fetch or rebuild it');
 }
 if(validateCompany)assert.ok(samples.every(x=>x.initialOrganization==='Ravzan'),
  'opening Projects from the selected second company must still show that company');
}catch(error){if(debug.length)console.error(JSON.stringify(debug));throw error}
finally{await browser.close()}
