import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import assert from 'node:assert/strict';
import {createStudioProjectBackend} from '../studio/project-app.mjs';
const require=createRequire(import.meta.url),{chromium}=require('playwright');
export async function projectBrowserAcceptance({pool,verify,users,active,alpha,beta,first,other,issueId}){
 const tokens=users.map(()=>randomBytes(32).toString('base64url')),sessions=new Map(tokens.map((token,i)=>[token,users[i]]));
 let admitted=true,external=0,hold=null;
 const app=createStudioProjectBackend({enabled:true,pool,admit:async()=>admitted,gateway:{
  verifyLiveSession:verify,verifyBrowserSession:async header=>{
   const match=/^__Host-studio-session=([A-Za-z0-9_-]{43})$/.exec(header||'');
   const identity=match?sessions.get(match[1]):null;return identity&&active.has(identity.sessionId)?identity:null;
  }
 }});
 const browser=await chromium.launch({headless:true,executablePath:process.env.STUDIO_CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
 const contexts=[],pages=[],errors=[];
 const axe=readFileSync(require.resolve('axe-core/axe.min.js'),'utf8');
 const idle=page=>page.waitForFunction(()=>document.getElementById('status').textContent.includes('Saved and up to date.'));
 try{
  for(const token of tokens){
   const context=await browser.newContext({viewport:{width:360,height:850},locale:'en-US'});contexts.push(context);
   await context.addInitScript({content:axe});
   await context.addCookies([{name:'__Host-studio-session',value:token,url:'https://studio.veyrost.com',secure:true,httpOnly:true,sameSite:'Lax'}]);
   await context.route('**/*',async route=>{
    const request=route.request();
    if(new URL(request.url()).origin!=='https://studio.veyrost.com'){external++;return route.abort()}
    const raw=request.postDataBuffer(),response=await app.fetch(new Request(request.url(),{method:request.method(),headers:await request.allHeaders(),...(raw?{body:raw}:{}),redirect:'manual'}));
    const body=Buffer.from(await response.arrayBuffer());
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
  const create=b.getByRole('group',{name:'New issue',exact:true});
  await create.getByLabel('Title',{exact:true}).fill('Browser shared issue');
  await create.getByLabel('Description',{exact:true}).fill('Literal <script>globalThis.projectXss=1</script> and needle.*');
  await create.getByLabel('Status',{exact:true}).selectOption('active');
  await create.getByLabel('Priority',{exact:true}).selectOption('urgent');
  await create.getByRole('checkbox',{name:'Security',exact:true}).check();
  await create.getByLabel('Milestone',{exact:true}).selectOption({label:'First milestone'});
  await create.getByRole('button',{name:'Save',exact:true}).click();await idle(b);
  await b.locator('#issue h2').waitFor();assert.match(await b.locator('#issue h2').textContent(),/Browser shared issue/);
  const filters=b.getByRole('group',{name:'Search issues',exact:true});
  await filters.getByLabel('Priority',{exact:true}).selectOption('urgent');
  await filters.getByLabel('Assignment',{exact:true}).selectOption('unassigned');
  await filters.getByLabel('Status',{exact:true}).selectOption('active');
  await filters.getByLabel('Label',{exact:true}).selectOption({label:'Security'});
  await filters.getByLabel('Milestone',{exact:true}).selectOption({label:'First milestone'});
  await filters.getByRole('button',{name:'Search',exact:true}).click();await idle(b);
  assert.deepEqual((await b.locator('.board button').allTextContents()).map(x=>x.replace(/^#\d+ /,'')),['Browser shared issue']);
  const focused=await b.evaluate(()=>document.activeElement.name);
  assert.equal(focused,'query');
  await filters.getByLabel('Assignment',{exact:true}).selectOption('mine');
  await filters.getByRole('button',{name:'Search',exact:true}).click();await idle(b);
  assert.equal(await b.locator('.board button').count(),0);
  assert.equal(await b.locator('#issues-no-match').textContent(),'No issues match these filters.');
  console.log('PASS mobile issue filters combine observed UI choices; zero state and focus work');
  await a.getByRole('button',{name:'Refresh',exact:true}).click();await idle(a);
  const search=a.getByRole('group',{name:'Search issues',exact:true});
  await search.getByLabel('Literal text',{exact:true}).fill('Browser shared issue');
  await search.getByRole('button',{name:'Search',exact:true}).click();await idle(a);
  await a.locator('.board button').first().focus();await a.keyboard.press('Enter');await idle(a);
  assert.match(await a.locator('#issue h2').textContent(),/Browser shared issue/);
  assert.equal(await a.evaluate(()=>globalThis.projectXss),undefined);
  assert.equal(await a.locator('#issue script,#issue img').count(),0);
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
  active.delete(users[1].sessionId);
  await b.getByRole('button',{name:'Refresh',exact:true}).click();
  await b.waitForFunction(()=>document.getElementById('status').textContent.includes('Access denied'));
  assert.equal(await b.locator('#project').textContent(),'');assert.equal(await b.locator('#issue').textContent(),'');
  active.add(users[1].sessionId);
  // Removing an assignee does not silently rewrite historical assignment
  // when another member edits unrelated issue fields.
  const orgPost=async input=>{
   const response=await app.fetch(new Request('https://studio.veyrost.com/api/collaboration',{method:'POST',headers:{origin:'https://studio.veyrost.com',cookie:'__Host-studio-session='+tokens[0],'content-type':'application/json'},body:JSON.stringify(input)}));
   assert.equal(response.status,200);return response.json();
  };
  const orgState=await orgPost({action:'get',orgId:alpha});
  await orgPost({action:'remove_member',orgId:alpha,revision:orgState.organization.revision,subjectId:users[1].ownerId});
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
  assert.deepEqual(errors,[]);
  console.log('PASS pagehide drops late private response, persisted page re-verifies, revoked-session UI clears');
 }finally{
  for(const context of contexts)await context.close();await browser.close();
 }
}
