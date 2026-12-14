import {createRequire} from 'node:module';
import {mkdtemp,mkdir,rm} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import assert from 'node:assert/strict';
import {createCollaborationApp} from '../studio/collaboration-app.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');

// These browser requests call the actual HTTP factory and restricted PostgreSQL
// store. Only Account session verification is represented by three distinct,
// server-held synthetic identities; no product persistence route is mocked.
export async function collaborationBrowserAcceptance({store,users,active}){
 const sessions=new Map(users.map(user=>[randomBytes(32).toString('base64url'),user]));
 let admitted=true,externalRequests=0,pendingResolve,releaseDelay,delayNext=false;
 const pending=()=>new Promise(resolve=>{pendingResolve=resolve});
 const gate=()=>new Promise(resolve=>{releaseDelay=resolve});
 let delayed;
 const app=createCollaborationApp({enabled:true,store,admit:async()=>admitted,verifyBrowserSession:async header=>{
  const match=/^__Host-studio-session=([A-Za-z0-9_-]{43})$/.exec(header||'');return match?sessions.get(match[1])||null:null;
 }});
 const scratch=await mkdtemp('/tmp/studio-collab-browser-');
 await mkdir(scratch+'/config',{mode:0o700});await mkdir(scratch+'/cache',{mode:0o700});
 const contexts=[];let browser;
 try{
  browser=await chromium.launch({headless:true,executablePath:process.env.STUDIO_CHROMIUM_PATH||'/usr/bin/chromium',
   env:{...process.env,XDG_CONFIG_HOME:scratch+'/config',XDG_CACHE_HOME:scratch+'/cache'},
   args:['--no-sandbox','--disable-dev-shm-usage']});
  const pages=[];
  for(const [token] of sessions){
   const context=await browser.newContext({viewport:{width:360,height:800},locale:'en-US'});contexts.push(context);
   await context.addCookies([{name:'__Host-studio-session',value:token,url:'https://studio.veyrost.com',secure:true,httpOnly:true,sameSite:'Lax'}]);
   await context.route('**/*',async route=>{
    const req=route.request();
    if(new URL(req.url()).origin!=='https://studio.veyrost.com'){externalRequests++;await route.abort();return}
    const post=req.postData(),response=await app(new Request(req.url(),{method:req.method(),headers:await req.allHeaders(),
     ...(post!==null?{body:post}:{}),redirect:'manual'}));
    const body=Buffer.from(await response.arrayBuffer());
    if(delayNext&&req.url().endsWith('/api/collaboration')&&post&&JSON.parse(post).action==='list'){
     delayNext=false;pendingResolve?.();await delayed;
    }
    try{await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body})}catch{}
   });
   const page=await context.newPage();page.on('dialog',dialog=>void dialog.accept());
   await page.goto('https://studio.veyrost.com/organizations');await page.getByText('Up to date.',{exact:true}).waitFor();
   pages.push(page);
  }
  const [a,b,c]=pages,[actor,second]=users;
  const settle=page=>page.getByText('Up to date.',{exact:true}).waitFor();
  const api=(page,value)=>page.evaluate(async data=>{
   const r=await fetch('/api/collaboration',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
   return {status:r.status,value:await r.json()};
  },value);
  const title='<img src=x onerror=window.collabXss=1>';
  const create=a.getByRole('group',{name:'Create organization',exact:true});
  await create.getByLabel(/Unique namespace/).fill('browser-ui');
  await create.getByLabel('Organization name',{exact:true}).fill(title);
  await create.getByLabel('Description',{exact:true}).fill('Browser acceptance against PostgreSQL');
  await create.getByRole('button',{name:'Create',exact:true}).click();await settle(a);
  await a.getByRole('heading',{level:2,name:title,exact:true}).waitFor();
  assert.equal(await a.locator('img').count(),0);assert.equal(await a.evaluate(()=>window.collabXss),undefined);
  const org=(await store.run(actor,{action:'list'})).organizations.find(x=>x.slug==='browser-ui');
  assert.ok(org);
  assert.equal((await api(b,{action:'get',orgId:org.id})).status,403);
  assert.equal((await api(c,{action:'get',orgId:org.id})).status,403);
  const invite=a.getByRole('group',{name:'Invite an existing Account identity',exact:true});
  await invite.getByLabel('Account identifier',{exact:true}).fill(second.ownerId);
  await invite.getByLabel('Role',{exact:true}).selectOption('developer');
  await invite.getByRole('button',{name:'Create invitation',exact:true}).click();await settle(a);
  const token=await a.locator('#invitation-code input').inputValue();assert.match(token,/^[0-9a-f-]{36}\.[A-Za-z0-9_-]{43}$/);
  assert.equal((await api(c,{action:'accept',token})).status,403);
  const accept=b.getByRole('group',{name:'Accept invitation',exact:true});
  await accept.getByLabel('One-time invitation code',{exact:true}).fill(token);
  await accept.getByRole('button',{name:'Accept',exact:true}).click();await settle(b);
  await b.getByRole('heading',{level:2,name:title,exact:true}).waitFor();
  assert.equal((await api(b,{action:'accept',token})).status,403);
  assert.equal((await api(b,{action:'member_role',orgId:org.id,revision:(await store.run(actor,{action:'get',orgId:org.id})).organization.revision,
   subjectId:second.ownerId,role:'owner',confirmation:'browser-ui'})).status,403);
  await a.getByRole('button',{name:'Refresh',exact:true}).click();await settle(a);
  const createTeam=a.getByRole('group',{name:'Create team',exact:true});
  await createTeam.getByLabel('Namespace',{exact:true}).fill('web-team');
  await createTeam.getByLabel('Team name',{exact:true}).fill('Web team');
  await createTeam.getByRole('button',{name:'Create team',exact:true}).click();await settle(a);
  const membership=a.getByRole('group',{name:'Add or change team member',exact:true});
  await membership.getByLabel('Member',{exact:true}).selectOption(second.ownerId);
  await membership.getByLabel('Team role',{exact:true}).selectOption('maintainer');
  await membership.getByRole('button',{name:'Save',exact:true}).click();await settle(a);
  await b.getByRole('button',{name:'Refresh',exact:true}).click();await settle(b);
  const teamSettings=b.getByRole('group',{name:'Team settings',exact:true});
  await teamSettings.getByLabel('Team name',{exact:true}).fill('Maintained by second identity');
  await teamSettings.getByRole('button',{name:'Save',exact:true}).click();await settle(b);
  assert.equal((await store.run(actor,{action:'get',orgId:org.id})).teams[0].name,'Maintained by second identity');
  await a.getByRole('button',{name:'Refresh',exact:true}).click();await settle(a);
  await a.locator('#organization > ul > li').filter({hasText:second.ownerId}).getByRole('button',{name:'Remove member',exact:true}).click();await settle(a);
  await b.getByRole('button',{name:'Refresh',exact:true}).click();await settle(b);
  assert.equal(await b.getByRole('heading',{level:2,name:title,exact:true}).count(),0);
  assert.equal((await api(b,{action:'get',orgId:org.id})).status,403);
  assert.equal((await store.run(actor,{action:'get',orgId:org.id})).teams[0].members.length,0);
  assert.equal(await a.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.equal(await a.evaluate(()=>[...document.querySelectorAll('input')].every(n=>n.labels.length>0||n.hasAttribute('aria-label'))),true);
  assert.equal(await a.evaluate(()=>localStorage.length+sessionStorage.length),0);
  for(const [lang,heading] of [['ru','Организации и команды'],['tg','Ташкилотҳо ва гурӯҳҳо'],['en','Organizations and teams']]){
   await a.locator('#language').selectOption(lang);await a.getByRole('heading',{level:1,name:heading,exact:true}).waitFor();
   assert.equal(await a.locator('html').getAttribute('lang'),lang);
   assert.equal(await a.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  }
  admitted=false;assert.equal((await api(a,{action:'list'})).status,429);admitted=true;
  active.delete(actor.sessionId);assert.equal((await api(a,{action:'get',orgId:org.id})).status,403);active.add(actor.sessionId);
  const started=pending();delayed=gate();delayNext=true;
  await a.getByRole('button',{name:'Refresh',exact:true}).click();await started;
  await a.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide')));
  await a.waitForTimeout(30);
  assert.equal(await a.locator('#organization').textContent(),'');
  assert.equal(await a.locator('#organizations').textContent(),'');
  assert.equal(await a.locator('#identity').textContent(),'');
  assert.equal(await a.locator('#invitation-code').textContent(),'');
  await a.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
  releaseDelay();await settle(a);
  assert.ok((await a.locator('#identity').textContent()).includes(actor.ownerId));
  assert.ok((await a.locator('#organizations').textContent()).includes(title));
  assert.equal(await a.locator('#invitation-code').textContent(),'');
  assert.equal(await a.getByRole('button',{name:'Refresh',exact:true}).isEnabled(),true);
  assert.equal(externalRequests,0);
  console.log('PASS real Chromium + PostgreSQL: three identities, invitations, shared team writes, revoked access, XSS, three locales, mobile reflow, late-response cleanup and persisted-page restoration');
 }finally{
  releaseDelay?.();for(const context of contexts)await context.close();await browser?.close();await rm(scratch,{recursive:true,force:true});
 }
}
