import {createRequire} from 'node:module';
import {mkdtemp,mkdir,rm} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import assert from 'node:assert/strict';
import {createDiscussionApp} from '../studio/discussion-app.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');

export async function discussionBrowserAcceptance({store,organizations,users,active,orgId}){
 const sessions=new Map(users.map(user=>[randomBytes(32).toString('base64url'),user]));
 let lastFailure=null;let admitted=true,external=0,dropPost=false,delayNext=false,pendingResolve,releaseDelay,delayed;
 const app=createDiscussionApp({enabled:true,store,organizations,admit:async()=>admitted,verifyBrowserSession:async header=>{
  const match=/^__Host-studio-session=([A-Za-z0-9_-]{43})$/.exec(header||'');return match?sessions.get(match[1])||null:null;
 }});
 const scratch=await mkdtemp('/tmp/studio-discussion-browser-');await mkdir(scratch+'/config',{mode:0o700});await mkdir(scratch+'/cache',{mode:0o700});
 const contexts=[];let browser;
 try{
  browser=await chromium.launch({headless:true,executablePath:process.env.STUDIO_CHROMIUM_PATH||'/usr/bin/chromium',
   env:{...process.env,XDG_CONFIG_HOME:scratch+'/config',XDG_CACHE_HOME:scratch+'/cache'},args:['--no-sandbox','--disable-dev-shm-usage']});
  const pages=[];
  for(const [token] of sessions){
   const context=await browser.newContext({viewport:{width:360,height:800},locale:'en-US'});contexts.push(context);
   await context.addCookies([{name:'__Host-studio-session',value:token,url:'https://studio.veyrost.com',secure:true,httpOnly:true,sameSite:'Lax'}]);
   await context.route('**/*',async route=>{
    const req=route.request();if(new URL(req.url()).origin!=='https://studio.veyrost.com'){external++;await route.abort();return}
    const post=req.postData(),value=post?JSON.parse(post):null;
    const response=await app(new Request(req.url(),{method:req.method(),headers:await req.allHeaders(),...(post!==null?{body:post}:{}),redirect:'manual'}));
    const bytes=Buffer.from(await response.arrayBuffer());
    if(response.status>=400)lastFailure={action:value?.action,status:response.status,error:bytes.toString('utf8')};
    if(dropPost&&value?.action==='post'){dropPost=false;await route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'UNAVAILABLE'})});return}
    if(delayNext&&value?.action==='messages'){delayNext=false;pendingResolve?.();await delayed}
    try{await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:bytes})}catch{}
   });
   const page=await context.newPage();page.on('dialog',d=>void d.accept());await page.goto('https://studio.veyrost.com/discussions');
   await page.getByText('Up to date.',{exact:true}).waitFor();pages.push(page);
  }
  const [a,b,c]=pages,[actor,second]=users;
  const settle=async p=>{
   await p.waitForFunction(()=>document.getElementById('status').textContent!=='Working…');
   const status=await p.locator('#status').textContent();
   assert.equal(status,'Up to date.',JSON.stringify({status,lastFailure}));
  };
  const api=(page,value)=>page.evaluate(async data=>{
   const r=await fetch('/api/discussions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
   return {status:r.status,data:await r.json()};
  },value);
  for(const page of pages){await page.getByRole('button',{name:'Alpha',exact:true}).click();await settle(page)}
  const create=a.getByRole('group',{name:'Create channel',exact:true});
  await create.getByLabel('Unique namespace',{exact:true}).fill('browser-chat');
  await create.getByLabel('Channel name',{exact:true}).fill('Browser chat');
  await create.getByRole('button',{name:'Create',exact:true}).click();await settle(a);
  const channel=(await store.run(actor,{action:'channels',orgId})).channels.find(x=>x.slug==='browser-chat');assert.ok(channel);
  const xss='<img src=x onerror=window.discussionXss=1>';
  const composer=a.getByRole('group',{name:'New message',exact:true});
  await composer.getByLabel('Message text',{exact:true}).fill(xss);dropPost=true;
  await composer.getByRole('button',{name:'Send message',exact:true}).click();
  await a.getByText('The operation could not be confirmed. Refresh before retrying.',{exact:true}).waitFor();
  await composer.getByRole('button',{name:'Send message',exact:true}).click();await settle(a);
  const initial=await store.run(actor,{action:'messages',channelId:channel.id,cursor:0,threadId:null});
  assert.equal(initial.messages.length,1);assert.equal(initial.messages[0].body,xss);
  assert.equal(await a.locator('img').count(),0);assert.equal(await a.evaluate(()=>window.discussionXss),undefined);
  const root=initial.messages[0];
  await b.getByRole('button',{name:'Refresh',exact:true}).click();await settle(b);
  await b.getByRole('button',{name:/^Browser chat ·/}).click();await settle(b);
  await b.locator('#messages article').filter({hasText:xss}).getByRole('button',{name:'Reply',exact:true}).click();await settle(b);
  const reply=b.getByRole('group',{name:'Reply in thread',exact:true});
  await reply.getByLabel('Message text',{exact:true}).fill('Reply from another authorized member');
  await reply.getByRole('button',{name:'Send message',exact:true}).click();await settle(b);
  let posted=(await store.run(actor,{action:'messages',channelId:channel.id,cursor:0,threadId:null})).messages.find(x=>x.author===second.ownerId);
  assert.equal(posted.parentId,root.id);
  const edit=b.getByRole('group',{name:'Edit message',exact:true});
  await edit.getByLabel('Message text',{exact:true}).fill('Updated reply from second member');
  await edit.getByRole('button',{name:'Save edit',exact:true}).click();await settle(b);
  posted=(await store.run(actor,{action:'messages',channelId:channel.id,cursor:0,threadId:null})).messages.find(x=>x.author===second.ownerId);
  assert.equal(posted.revision,2);assert.equal(posted.body,'Updated reply from second member');
  assert.equal((await api(a,{action:'edit',channelId:channel.id,messageId:posted.id,revision:2,body:'Unauthorized author edit'})).status,403);
  await a.getByRole('button',{name:'Refresh',exact:true}).click();await settle(a);
  const report=a.locator('#messages article').filter({hasText:'Updated reply from second member'}).getByRole('group',{name:'Report message',exact:true});
  await report.getByRole('button',{name:'Submit report',exact:true}).click();await settle(a);
  await a.locator('#reports').getByRole('button',{name:'Resolve',exact:true}).click();await settle(a);
  assert.ok((await a.locator('#reports').textContent()).includes('Resolved'));
  await a.locator('#messages article').filter({hasText:'Updated reply from second member'}).getByRole('button',{name:'Hide author',exact:true}).click();await settle(a);
  assert.equal(await a.locator('#messages article').filter({hasText:'Updated reply from second member'}).count(),0);
  await a.locator('#blocks').getByRole('button',{name:'Show author '+second.ownerId,exact:true}).click();await settle(a);
  assert.equal(await a.locator('#messages article').filter({hasText:'Updated reply from second member'}).count(),1);
  await a.getByRole('button',{name:'Mark displayed messages read',exact:true}).click();await settle(a);
  assert.equal((await store.run(actor,{action:'channels',orgId})).channels.find(x=>x.id===channel.id).unread,0);
  await b.locator('#messages article').filter({hasText:'Updated reply from second member'}).getByRole('button',{name:'Remove message',exact:true}).click();await settle(b);
  await a.getByRole('button',{name:'Refresh',exact:true}).click();await settle(a);
  assert.ok((await a.locator('#messages').textContent()).includes('Message removed'));
  assert.equal((await store.run(actor,{action:'messages',channelId:channel.id,cursor:0,threadId:null})).messages.find(x=>x.id===posted.id).body,null);
  await a.getByRole('group',{name:'Search messages',exact:true}).getByLabel('Search text',{exact:true}).fill('onerror');
  await a.getByRole('group',{name:'Search messages',exact:true}).getByRole('button',{name:'Search',exact:true}).click();await settle(a);
  assert.equal(await a.locator('#messages article').count(),1);
  await a.getByRole('button',{name:'Show all messages',exact:true}).click();await settle(a);
  for(const [lang,heading] of [['ru','Приватные обсуждения'],['tg','Муҳокимаҳои хусусӣ'],['en','Private discussions']]){
   await a.locator('#language').selectOption(lang);await a.getByRole('heading',{level:1,name:heading,exact:true}).waitFor();
   assert.equal(await a.locator('html').getAttribute('lang'),lang);
   for(const width of [320,768,1440]){await a.setViewportSize({width,height:900});assert.equal(await a.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)}
  }
  assert.equal(await a.evaluate(()=>localStorage.length+sessionStorage.length),0);
  assert.equal(await a.evaluate(()=>[...document.querySelectorAll('input,textarea,select')].every(n=>n.labels.length>0||n.hasAttribute('aria-label'))),true);
  await a.keyboard.press('Tab');assert.equal(await a.evaluate(()=>document.activeElement!==document.body),true);
  admitted=false;assert.equal((await api(c,{action:'channels',orgId})).status,429);admitted=true;
  active.delete(actor.sessionId);assert.equal((await api(a,{action:'messages',channelId:channel.id,cursor:0,threadId:null})).status,403);active.add(actor.sessionId);
  const started=new Promise(resolve=>{pendingResolve=resolve});delayed=new Promise(resolve=>{releaseDelay=resolve});delayNext=true;
  await a.getByRole('button',{name:'Refresh',exact:true}).click();await started;
  await a.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide')));
  assert.equal(await a.locator('#messages').textContent(),'');assert.equal(await a.locator('#identity').textContent(),'');
  await a.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
  releaseDelay();await settle(a);
  assert.equal(await a.locator('#messages').textContent(),'');
  assert.ok((await a.locator('#identity').textContent()).includes(actor.ownerId));
  assert.equal(await a.getByRole('button',{name:'Refresh',exact:true}).isEnabled(),true);
  assert.equal(external,0);
  console.log('PASS real Chromium + PostgreSQL: shared post/reply/edit, lost-response idempotency, report/mute/unread/tombstone, XSS, TG/RU/EN, responsive keyboard UI and stale-page cleanup');
 }finally{
  releaseDelay?.();for(const context of contexts)await context.close();await browser?.close();await rm(scratch,{recursive:true,force:true});
 }
}
