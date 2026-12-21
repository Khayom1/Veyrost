import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import assert from 'node:assert/strict';
import {createStudioProjectBackend} from '../studio/project-app.mjs';
const require=createRequire(import.meta.url),{chromium}=require('playwright');
export async function projectBrowserAcceptance({pool,verify,users,active,alpha,beta,first,other,issueId}){
 const tokens=users.map(()=>randomBytes(32).toString('base64url')),sessions=new Map(tokens.map((token,i)=>[token,users[i]]));
 let admitted=true,external=0,hold=null,dropIssueToken=null,loseReceiptToken=null;
 const app=createStudioProjectBackend({enabled:true,pool,admit:async()=>admitted,gateway:{
  verifyLiveSession:verify,verifyBrowserSession:async header=>{
   const match=/^__Host-studio-session=([A-Za-z0-9_-]{43})$/.exec(header||'');
   const identity=match?sessions.get(match[1]):null;return identity&&active.has(identity.sessionId)?identity:null;
  }
 }});
 const browser=await chromium.launch({headless:true,executablePath:process.env.STUDIO_CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
 const contexts=[],pages=[],errors=[];
 const axe=readFileSync(require.resolve('axe-core/axe.min.js'),'utf8');
 const idle=page=>page.waitForFunction(()=>/^(?:Saved and up to date|Up to date)\.$/.test(document.getElementById('status').textContent));
 try{
  for(const token of tokens){
   const context=await browser.newContext({viewport:{width:360,height:850},locale:'en-US'});contexts.push(context);
   await context.addInitScript({content:axe});
   await context.addCookies([{name:'__Host-studio-session',value:token,url:'https://studio.veyrost.com',secure:true,httpOnly:true,sameSite:'Lax'}]);
   await context.route('**/*',async route=>{
    const request=route.request();
    if(new URL(request.url()).origin!=='https://studio.veyrost.com'){external++;return route.abort()}
    const raw=request.postDataBuffer();
    if(token===dropIssueToken&&request.url().endsWith('/api/projects')&&raw&&JSON.parse(raw).action==='create_issue'){dropIssueToken=null;return route.abort()}
    const response=await app.fetch(new Request(request.url(),{method:request.method(),headers:await request.allHeaders(),...(raw?{body:raw}:{}),redirect:'manual'}));
    const body=Buffer.from(await response.arrayBuffer());
    if(token===loseReceiptToken&&request.url().endsWith('/api/projects')&&raw&&JSON.parse(raw).action==='create_issue'){
     assert.equal(response.status,200);loseReceiptToken=null;return route.abort();
    }
    if(hold&&request.url().endsWith('/api/collaboration')&&raw&&JSON.parse(raw).action==='list'){
     const pending=hold;hold=null;pending.enter();await pending.gate;
    }
    try{await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body})}catch{}
   });
   const page=await context.newPage();pages.push(page);page.on('pageerror',error=>errors.push(error.message));
   const navigation=await page.goto('https://studio.veyrost.com/projects');
   assert.match(navigation.headers()['content-security-policy'],/script-src 'self'/);
   assert.equal(navigation.headers()['content-security-policy'].includes('unsafe-inline'),false);
   await idle(page);
  }
  const [a,b,c]=pages;
  await a.getByRole('button',{name:'Real collaboration',exact:true}).click();await idle(a);
  await b.getByRole('button',{name:'Real collaboration',exact:true}).click();await idle(b);
  await c.locator('#organization-select').selectOption(alpha);await idle(c);
  await c.getByRole('button',{name:'Real collaboration',exact:true}).click();await idle(c);
  assert.equal(await c.getByRole('group',{name:'New issue',exact:true}).count(),0);
  assert.equal(await c.getByText('Ask for help',{exact:true}).count(),0);
  // An ordinary member's search belongs to the current project, not the next one.
  await b.setViewportSize({width:320,height:740});
  const boardSearch=b.getByRole('group',{name:'Search issues',exact:true});
  await boardSearch.getByLabel('Literal text',{exact:true}).fill('Paging');
  await boardSearch.getByLabel('Status',{exact:true}).selectOption('backlog');
  await boardSearch.getByRole('button',{name:'Search',exact:true}).click();await idle(b);
  assert.ok(await b.locator('.board article').count()>0);
  await b.getByRole('button',{name:'Refresh',exact:true}).click();await idle(b);
  assert.equal(await boardSearch.getByLabel('Literal text',{exact:true}).inputValue(),'Paging');
  assert.equal(await boardSearch.getByLabel('Status',{exact:true}).inputValue(),'backlog');
  // Observe only the ordinary browser reads, leaving the real API/database path intact.
  const readAtSwitch=b.waitForRequest(req=>req.url().endsWith('/api/projects')&&req.postDataJSON()?.action==='board');
  await b.getByRole('button',{name:'Bounded archive · Archived',exact:true}).click();await idle(b);
  const firstRead=(await readAtSwitch).postDataJSON();
  assert.deepEqual([firstRead.query,firstRead.status,firstRead.after],['','',0],'A newly selected project must not receive the previous project’s filters');
  assert.equal(await boardSearch.getByLabel('Literal text',{exact:true}).inputValue(),'');
  assert.equal(await boardSearch.getByLabel('Status',{exact:true}).inputValue(),'');
  assert.equal(await b.getByText('No tasks yet.',{exact:true}).count(),1);
  await b.getByRole('button',{name:'Real collaboration',exact:true}).click();await idle(b);
  assert.equal(await b.locator('.board article').count(),32);
  assert.ok(await b.locator('.board article').filter({hasText:'Winner with historical assignee'}).count()>0);
  await b.setViewportSize({width:360,height:850});
  console.log('PASS 320px member task search survives refresh, resets on project switch and restores unfiltered first-page records');
  const create=b.getByRole('group',{name:'New issue',exact:true});
  await create.getByLabel('Title',{exact:true}).fill('Ordinary unsaved draft');
  await b.getByRole('button',{name:'Refresh',exact:true}).click();await idle(b);
  assert.equal(await create.getByLabel('Title',{exact:true}).inputValue(),'','ordinary Refresh still discards other edits as documented');
  await create.getByLabel('Title',{exact:true}).fill('Browser shared issue');
  await create.getByLabel('Description',{exact:true}).fill('Literal <script>globalThis.projectXss=1</script> and needle.*');
  await create.getByLabel('Status',{exact:true}).selectOption('active');
  await create.getByLabel('Priority',{exact:true}).selectOption('urgent');
  await create.getByLabel('Assignee',{exact:true}).selectOption(users[1].ownerId);
  await create.getByLabel('Milestone',{exact:true}).selectOption({label:'First milestone'});
  await create.getByLabel('Security',{exact:true}).check();
  const interruptSave=async(page,index,group)=>{
   dropIssueToken=tokens[index];
   await group.getByRole('button',{name:'Save',exact:true}).click();
   await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Refresh before retrying'));
   assert.equal(dropIssueToken,null);
  };
  await b.setViewportSize({width:320,height:740});
  await interruptSave(b,1,create);const requests=[];
  const record=req=>{if(req.url().endsWith('/api/projects'))requests.push(req.postDataJSON()?.action)};
  b.on('request',record);
  await b.getByRole('button',{name:'Refresh',exact:true}).click();await idle(b);
  assert.deepEqual(await create.locator('[name=title],[name=body],[name=status],[name=priority]').evaluateAll(xs=>xs.map(x=>x.value)),
   ['Browser shared issue','Literal <script>globalThis.projectXss=1</script> and needle.*','active','urgent'],
   'a failed submission followed by the requested refresh preserves the unsent task on the unchanged board');
  assert.equal(await create.getByLabel('Assignee',{exact:true}).inputValue(),users[1].ownerId);
  assert.equal(await create.getByLabel('Milestone',{exact:true}).locator('option:checked').textContent(),'First milestone');
  assert.equal(await create.getByLabel('Security',{exact:true}).isChecked(),true);
  assert.ok(!requests.includes('create_issue'),'recovery must never replay the task');
  const staleForm=a.getByRole('group',{name:'New issue',exact:true});
  await staleForm.getByLabel('Title',{exact:true}).fill('Do not reapply after teammate changes the board');
  await interruptSave(a,0,staleForm);
  await create.getByRole('button',{name:'Save',exact:true}).click();await idle(b);
  assert.equal(requests.filter(action=>action==='create_issue').length,1);b.off('request',record);

  await b.locator('#issue h2').waitFor();assert.match(await b.locator('#issue h2').textContent(),/Browser shared issue/);
  await a.getByRole('button',{name:'Refresh',exact:true}).click();await idle(a);
  assert.equal(await staleForm.getByLabel('Title',{exact:true}).inputValue(),'','revision changed; do not restore a possibly stale task');
  const search=a.getByRole('group',{name:'Search issues',exact:true});
  await search.getByLabel('Literal text',{exact:true}).fill('Browser shared issue');
  await search.getByRole('button',{name:'Search',exact:true}).click();await idle(a);
  await a.locator('.board button').first().focus();await a.keyboard.press('Enter');await idle(a);
  assert.match(await a.locator('#issue h2').textContent(),/Browser shared issue/);
  assert.equal(await a.evaluate(()=>globalThis.projectXss),undefined);
  assert.equal(await a.locator('#issue script,#issue img').count(),0);
  await create.getByLabel('Title',{exact:true}).fill('Do not carry across projects');
  await interruptSave(b,1,create);
  await b.getByRole('button',{name:'Bounded archive · Archived',exact:true}).click();await idle(b);
  assert.equal(await create.count(),0);
  await b.getByRole('button',{name:'Real collaboration',exact:true}).click();await idle(b);
  assert.equal(await create.getByLabel('Title',{exact:true}).inputValue(),'');
  const byReviewer=c.getByRole('group',{name:'Search issues',exact:true});
  await byReviewer.getByLabel('Literal text',{exact:true}).fill('Browser shared issue');
  await byReviewer.getByRole('button',{name:'Search',exact:true}).click();await idle(c);
  await c.locator('.board button').first().click();await idle(c);
  const comment=c.getByRole('group',{name:'Add comment',exact:true});
  await comment.getByLabel('Comment',{exact:true}).fill('Reviewer comment persisted in PostgreSQL');
  await comment.getByRole('button',{name:'Post comment',exact:true}).click();await idle(c);
  // A still has an older project revision. Its attempted update must be rejected
  // and the unsaved input must remain available for deliberate reconciliation.
  const editor=a.getByRole('group',{name:'Edit issue',exact:true});
  await editor.getByLabel('Title',{exact:true}).fill('Preserve my unsaved edit');
  await editor.getByRole('button',{name:'Save',exact:true}).click();
  await a.waitForFunction(()=>document.getElementById('status').textContent.includes('Another member changed'));
  assert.equal(await editor.getByLabel('Title',{exact:true}).inputValue(),'Preserve my unsaved edit');
  await a.getByRole('button',{name:'Refresh',exact:true}).click();await idle(a);
  assert.match(await a.locator('#issue').textContent(),/Reviewer comment persisted/);
  assert.match(await a.locator('#issue h2').textContent(),/Browser shared issue/);
  console.log('PASS actual Chromium/API/PostgreSQL shared issue creation, reviewer comment, keyboard navigation and conflicting edit preservation');

  const post=async(page,value,headers={})=>page.evaluate(async({value,headers})=>{
   const response=await fetch('/api/projects',{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(value)});
   return {status:response.status,body:await response.text()};
  },{value,headers});
  // A developer submits a real request; another member finds it, replies, and closes it.
  // The author is still on the older revision from before the reviewer's comment.
  const helpTitle='Need help with build cache';
  const helpBody='A clean build passes, but the second build keeps stale metadata. I cleared the cache and checked the lockfile. Can someone review the cache key?';
  const ask=()=>b.getByText('Ask for help',{exact:true}).click();
  const request=b.getByRole('group',{name:'Help request',exact:true});
  const submitRequest=()=>request.getByRole('button',{name:'Post to this project',exact:true}).click();
  const title=request.getByLabel('What are you stuck on?',{exact:true});
  const details=request.getByLabel('What happened, what have you tried, and what would help?',{exact:true});
  await ask();
  assert.match(await b.locator('#help-audience').textContent(),/Alpha.*Real collaboration.*not public/i);
  await title.fill('   ');await details.fill(helpBody);await submitRequest();
  await b.waitForFunction(()=>document.querySelector('#status').textContent==='Check the form fields.');
  await title.fill(helpTitle);await submitRequest();
  await b.waitForFunction(()=>document.querySelector('#status').textContent.includes('Another member changed'));
  assert.equal(await title.inputValue(),helpTitle);assert.equal(await details.inputValue(),helpBody);
  await b.locator('#language').selectOption('tg');
  assert.equal(await b.locator('.project-help').evaluate(el=>el.open),true);
  assert.equal(await b.locator('.project-help [name=title]').inputValue(),helpTitle);
  assert.equal(await b.locator('.project-help [name=body]').inputValue(),helpBody);
  await b.locator('#language').selectOption('en');
  assert.equal(await title.inputValue(),helpTitle);assert.equal(await details.inputValue(),helpBody);
  await b.getByRole('button',{name:'Refresh',exact:true}).click();await idle(b);
  assert.equal(await b.locator('.project-help').evaluate(el=>el.open),true);
  assert.equal(await title.inputValue(),helpTitle);assert.equal(await details.inputValue(),helpBody);
  console.log('PASS interrupted new issue survives prescribed read-only refresh only on the unchanged project; explicit retry creates once');
  await submitRequest();await idle(b);
  assert.match(await b.locator('#issue h2').textContent(),/Need help with build cache/);
  assert.equal(await b.locator('#issue h2').evaluate(el=>document.activeElement===el),true);
  assert.equal(await b.locator('#issue .project-help-badge').textContent(),'Help request');
  assert.equal(await b.locator('#issue pre').first().textContent(),helpBody);
  const listed=await post(b,{action:'board',orgId:alpha,projectId:first,after:0,query:helpTitle,status:'backlog'});
  assert.equal(listed.status,200);const saved=JSON.parse(listed.body).issues;
  assert.equal(saved.length,1);const helpIssueId=saved[0].id;
  assert.equal(saved[0].title,'[Help] '+helpTitle);assert.equal(saved[0].author,users[1].ownerId);
  assert.equal(saved[0].assignee,null);assert.equal(saved[0].priority,'normal');
  await a.getByRole('button',{name:'Refresh',exact:true}).click();await idle(a);
  await search.getByLabel('Literal text',{exact:true}).fill(helpTitle);
  await search.getByRole('button',{name:'Search',exact:true}).click();await idle(a);
  const helpCard=a.locator('.column article').filter({hasText:helpTitle});
  assert.equal(await helpCard.locator('.project-help-badge').textContent(),'Help request');
  const openHelp=helpCard.getByRole('button');
  assert.equal(await openHelp.evaluate(el=>document.getElementById(el.getAttribute('aria-describedby'))?.textContent),'Help request');
  await openHelp.focus();await a.keyboard.press('Enter');await idle(a);
  assert.equal(await a.locator('#issue-heading').evaluate(el=>el===document.activeElement),true);
  const reply=a.getByRole('group',{name:'Add comment',exact:true});
  await reply.getByLabel('Comment',{exact:true}).fill('Include the compiler version in the cache key.');
  await reply.getByRole('button',{name:'Post comment',exact:true}).click();await idle(a);
  const editHelp=a.getByRole('group',{name:'Edit issue',exact:true});
  assert.equal(await editHelp.getByLabel('Title',{exact:true}).inputValue(),helpTitle);
  await editHelp.getByLabel('Status',{exact:true}).selectOption('done');
  await editHelp.getByRole('button',{name:'Save',exact:true}).click();await idle(a);
  await b.getByRole('button',{name:'Refresh',exact:true}).click();await idle(b);
  assert.match(await b.locator('#issue').textContent(),/Include the compiler version/);
  assert.equal(await b.locator('#issue .project-help-badge').textContent(),'Help request');
  assert.equal(await b.getByRole('group',{name:'Edit issue',exact:true}).getByLabel('Status',{exact:true}).inputValue(),'done');
  // A teammate's activity must reopen the exact private discussion even when its card is absent.
  await b.setViewportSize({width:320,height:740});
  const bSearch=b.getByRole('group',{name:'Search issues',exact:true});
  await bSearch.getByLabel('Literal text',{exact:true}).fill('Browser shared issue');
  await bSearch.getByRole('button',{name:'Search',exact:true}).click();await idle(b);
  await b.locator('.board button').first().click();await idle(b);
  assert.match(await b.locator('#issue-heading').textContent(),/Browser shared issue/);
  assert.equal(await b.locator('.board article').filter({hasText:helpTitle}).count(),0);
  const activity=b.locator('#project li').filter({hasText:'Comment added'}).filter({hasText:users[0].ownerId});
  const discussion=activity.getByRole('button',{name:'Open discussion',exact:true});
  assert.equal(await discussion.count(),1);
  await discussion.focus();await b.keyboard.press('Enter');await idle(b);
  assert.equal(await b.locator('#issue-comments-heading').evaluate(n=>n===document.activeElement),true);
  assert.match(await b.locator('#issue-heading').textContent(),/Need help with build cache/);
  assert.match(await b.locator('#issue').textContent(),/Include the compiler version/);
  assert.equal(await bSearch.getByLabel('Literal text',{exact:true}).inputValue(),'Browser shared issue');
  await b.setViewportSize({width:360,height:850});
  assert.equal((await post(c,{action:'issue',orgId:beta,projectId:other,issueId:helpIssueId,after:0})).status,403);
  assert.equal(await b.locator('.project-help').evaluate(el=>el.open),false);
  await ask();assert.equal(await title.inputValue(),'');assert.equal(await details.inputValue(),'');
  await title.fill('Discard this before leaving');await details.fill('Not posted anywhere');
  await b.getByRole('button',{name:'Bounded archive · Archived',exact:true}).click();await idle(b);
  assert.equal(await b.getByText('Ask for help',{exact:true}).count(),0);
  await b.getByRole('button',{name:'Real collaboration',exact:true}).click();await idle(b);
  await ask();assert.equal(await title.inputValue(),'');assert.equal(await details.inputValue(),'');
  // Signing into a second eligible account in another tab may rotate the
  // browser cookie without navigating or invalidating this visible tab.
  const switchCookie=i=>b.context().addCookies([{name:'__Host-studio-session',value:tokens[i],url:'https://studio.veyrost.com',secure:true,httpOnly:true,sameSite:'Lax'}]);
  await title.fill('Draft before Account cookie changed');await details.fill('Must never post as the new account');
  await switchCookie(0);
  const switched=await post(b,{action:'list',orgId:alpha});
  assert.equal(switched.status,200);assert.equal(JSON.parse(switched.body).subjectId,users[0].ownerId);
  await submitRequest();
  await b.waitForFunction(()=>document.querySelector('#status').textContent.includes('Access denied'));
  assert.equal(await b.locator('.project-help').count(),0);
  const afterSwitch=await post(a,{action:'board',orgId:alpha,projectId:first,after:0,query:'Draft before Account cookie changed',status:''});
  assert.equal(afterSwitch.status,200);assert.deepEqual(JSON.parse(afterSwitch.body).issues,[]);
  await switchCookie(1);
  await b.getByRole('button',{name:'Refresh',exact:true}).click();await idle(b);
  await b.getByRole('button',{name:'Real collaboration',exact:true}).click();await idle(b);
  await ask();assert.equal(await title.inputValue(),'');assert.equal(await details.inputValue(),'');
  assert.equal(await b.evaluate(()=>localStorage.length+sessionStorage.length),0);
  console.log('PASS private Ask for help: same-project draft survives conflict, locale and Refresh without refilling; save/scope clears, peer reply/resolution and cross-org denial');

  assert.equal((await post(a,{action:'board',orgId:beta,projectId:other,after:0,query:'',status:''})).status,403);
  assert.equal((await post(a,{action:'issue',orgId:alpha,projectId:first,issueId,after:0},{authorization:'Bearer forbidden'})).status,403);
  const direct=await app.fetch(new Request('https://studio.veyrost.com/api/projects',{method:'POST',headers:{origin:'https://attacker.invalid',cookie:'__Host-studio-session='+tokens[0],'content-type':'application/json'},body:JSON.stringify({action:'list',orgId:alpha})}));
  assert.equal(direct.status,403);
  admitted=false;assert.equal((await post(a,{action:'list',orgId:alpha})).status,429);admitted=true;
  assert.equal(external,0);
  for(const locale of ['tg','ru','en']){
   await a.locator('#language').selectOption(locale);
   assert.equal(await a.locator('html').getAttribute('lang'),locale);
   for(const width of [320,390,768,1280]){
    await a.setViewportSize({width,height:900});
    assert.equal(await a.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   }
   const result=await a.evaluate(()=>axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}}));
   assert.deepEqual(result.violations.map(v=>({id:v.id,impact:v.impact,nodes:v.nodes.length})),[]);
  }
  assert.equal(await a.evaluate(()=>localStorage.length+sessionStorage.length),0);
  console.log('PASS three locales, four widths, axe accessibility, cross-org/CSRF/bearer denial, admission quota and no external requests');

  let enter,release;const entered=new Promise(resolve=>{enter=resolve}),gate=new Promise(resolve=>{release=resolve});
  hold={enter,gate};
  await a.getByRole('button',{name:'Refresh',exact:true}).click();await entered;
  await a.evaluate(()=>window.dispatchEvent(new Event('pagehide')));
  assert.equal(await a.locator('#project').textContent(),'');assert.equal(await a.locator('#issue').textContent(),'');
  await a.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
  release();await idle(a);
  assert.equal(await a.locator('#issue').textContent(),'');
  assert.equal(await a.getByRole('button',{name:'Real collaboration',exact:true}).isEnabled(),true);
  await b.getByRole('button',{name:'Refresh',exact:true}).click();await idle(b);
  await title.fill('Draft with session revoked');await details.fill('Discard on lost access');
  active.delete(users[1].sessionId);
  await b.getByRole('button',{name:'Refresh',exact:true}).click();
  await b.waitForFunction(()=>document.getElementById('status').textContent.includes('Access denied'));
  assert.equal(await b.locator('#project').textContent(),'');assert.equal(await b.locator('#issue').textContent(),'');
  active.add(users[1].sessionId);
  await b.getByRole('button',{name:'Refresh',exact:true}).click();await idle(b);
  await b.getByRole('button',{name:'Real collaboration',exact:true}).click();await idle(b);
  await ask();assert.equal(await title.inputValue(),'');assert.equal(await details.inputValue(),'');
  // Removing an assignee does not silently rewrite historical assignment
  // when another member edits unrelated issue fields.
  const orgPost=async input=>{
   const response=await app.fetch(new Request('https://studio.veyrost.com/api/collaboration',{method:'POST',headers:{origin:'https://studio.veyrost.com',cookie:'__Host-studio-session='+tokens[0],'content-type':'application/json'},body:JSON.stringify(input)}));
   assert.equal(response.status,200);return response.json();
  };
  const orgState=await orgPost({action:'get',orgId:alpha});
  await create.getByLabel('Title',{exact:true}).fill('Do not restore after losing membership');
  await interruptSave(b,1,create);
  await orgPost({action:'remove_member',orgId:alpha,revision:orgState.organization.revision,subjectId:users[1].ownerId});
  await b.getByRole('button',{name:'Refresh',exact:true}).click();await idle(b);
  assert.equal(await create.count(),0);assert.equal(await b.locator('#project').textContent(),'');
  assert.equal((await post(b,{action:'issue',orgId:alpha,projectId:first,issueId:helpIssueId,after:0})).status,403);
  await a.getByRole('button',{name:'Refresh',exact:true}).click();await idle(a);
  await a.getByRole('button',{name:'Real collaboration',exact:true}).click();await idle(a);
  const historicalSearch=a.getByRole('group',{name:'Search issues',exact:true});
  await historicalSearch.getByLabel('Literal text',{exact:true}).fill('Winner with historical assignee');
  await historicalSearch.getByRole('button',{name:'Search',exact:true}).click();await idle(a);
  await a.locator('.board button').first().click();await idle(a);
  const historicalEdit=a.getByRole('group',{name:'Edit issue',exact:true});
  assert.equal(await historicalEdit.getByLabel('Assignee',{exact:true}).inputValue(),users[1].ownerId);
  assert.match(await historicalEdit.getByLabel('Assignee',{exact:true}).locator('option:checked').textContent(),/Former member/);
  await historicalEdit.getByLabel('Title',{exact:true}).fill('Historical assignment retained');
  await historicalEdit.getByRole('button',{name:'Save',exact:true}).click();await idle(a);
  const stored=await post(a,{action:'issue',orgId:alpha,projectId:first,issueId,after:0});
  assert.equal(JSON.parse(stored.body).issue.assignee,users[1].ownerId);
  console.log('PASS former assignee is visibly retained on unrelated edit without restoring membership');
  // A real create can commit and return its ID even when the next board refresh is temporarily unavailable.
  let posted=0,failedList=false;
  const dropOneRead=async route=>{
   const data=route.request().postDataJSON();
   if(data.action==='create_issue')posted++;
   if(posted&&!failedList&&data.action==='list'){
    failedList=true;return route.fulfill({status:503,contentType:'application/json',body:'{}'});
   }
   return route.fallback();
  };
  await a.route('**/api/projects',dropOneRead);
  const newIssue=a.getByRole('group',{name:'New issue',exact:true}),receiptTitle='Confirmed task after interrupted board refresh';
  await newIssue.getByLabel('Title',{exact:true}).fill(receiptTitle);
  await newIssue.getByLabel('Description',{exact:true}).fill('Disposable create receipt check');
  await newIssue.getByRole('button',{name:'Save',exact:true}).click();
  await a.getByText('Issue saved. Refresh the board before making more changes.',{exact:true}).waitFor();
  assert.equal(await newIssue.getByLabel('Title',{exact:true}).inputValue(),'');
  assert.equal(await newIssue.getByLabel('Description',{exact:true}).inputValue(),'');
  await a.getByRole('button',{name:'Refresh',exact:true}).click();await idle(a);
  const readBack=await post(a,{action:'board',orgId:alpha,projectId:first,after:0,query:receiptTitle,status:''});
  assert.equal(readBack.status,200);
  assert.equal(JSON.parse(readBack.body).issues.filter(i=>i.title===receiptTitle).length,1);
  assert.equal(failedList,true);assert.equal(posted,1);await a.unroute('**/api/projects',dropOneRead);
  console.log('PASS acknowledged task survives interrupted board refresh; no automatic resubmit');
  const lostTitle='Committed task whose response was lost';
  await newIssue.getByLabel('Title',{exact:true}).fill(lostTitle);loseReceiptToken=tokens[0];
  await newIssue.getByRole('button',{name:'Save',exact:true}).click();
  await a.waitForFunction(()=>document.querySelector('#status').textContent.includes('Refresh before retrying'));
  assert.equal(loseReceiptToken,null);
  await a.getByRole('button',{name:'Refresh',exact:true}).click();await idle(a);
  assert.equal(await newIssue.getByLabel('Title',{exact:true}).inputValue(),'');
  const afterLost=await post(a,{action:'board',orgId:alpha,projectId:first,after:0,query:lostTitle,status:''});
  assert.equal(afterLost.status,200);assert.equal(JSON.parse(afterLost.body).issues.filter(i=>i.title===lostTitle).length,1);
  console.log('PASS lost write receipt is not mistaken for an unsaved task; unchanged-scope recovery never replays it');
  assert.deepEqual(errors,[]);
  console.log('PASS pagehide drops late private response, persisted page re-verifies, revoked-session UI clears');
 }finally{
  for(const context of contexts)await context.close();await browser.close();
 }
}
