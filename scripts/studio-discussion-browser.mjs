import {createRequire} from 'node:module';
import {mkdtemp,mkdir,rm} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import assert from 'node:assert/strict';
import {createDiscussionApp} from '../studio/discussion-app.mjs';
import {workspaceOnboardingPage} from '../studio/workspace-onboarding.mjs';
import {collaborationIdentity} from '../studio/collaboration-store.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');

export async function discussionBrowserAcceptance({store,organizations,users,active,orgId}){
 const reads=new Map(),posts=new Map(),recoveryVisits=[],postAttempts=[];
 const sessions=new Map(users.map(user=>[randomBytes(32).toString('base64url'),user]));
 let lastFailure=null;let admitted=true,external=0,dropPost=null,releasePost,failHistoryAfterAck=false,failHistory=null,delayNext=false,pendingResolve,releaseDelay,delayed;
 let holdConfirmedHistory=null;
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
    if(value?.action==='messages')reads.set(token,(reads.get(token)||0)+1);
    if(value?.action==='post'){posts.set(token,(posts.get(token)||0)+1);postAttempts.push({token,value})}
    const unavailable=()=>route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'UNAVAILABLE'})});
    if(failHistory===token&&value?.action==='organization'){failHistory=null;return unavailable()}
    if(holdConfirmedHistory?.token===token&&value?.action==='organization'){
     const hold=holdConfirmedHistory;holdConfirmedHistory=null;hold.enter();await hold.resume;
    }
    const request=new Request(req.url(),{method:req.method(),headers:await req.allHeaders(),...(post!==null?{body:post}:{}),redirect:'manual'});
    const path=new URL(request.url).pathname;
    let response;
    if(['/workspace-start','/workspace-start.css','/workspace-start.js'].includes(path)){
     const cookie=request.headers.get('cookie'),user=sessions.get(/^__Host-studio-session=([A-Za-z0-9_-]{43})$/.exec(cookie||'')?.[1]);
     if(path==='/workspace-start'){
      assert.equal(req.method(),'GET');assert.equal(new URL(request.url).search,'');
      assert.equal(post,null);recoveryVisits.push(path);
     }
     response=workspaceOnboardingPage(request,{binding:collaborationIdentity(user)?'a'.repeat(64):null,nativeGit:false,teamLocale:true});
    }else response=await app(request);
    const bytes=Buffer.from(await response.arrayBuffer());
    if(response.status>=400)lastFailure={action:value?.action,status:response.status,error:bytes.toString('utf8')};
    if(dropPost&&value?.action==='post'){
     assert.equal(response.status,200);const drop=dropPost;dropPost=null;drop.enter();await drop.resume;return unavailable();
    }
    if(failHistoryAfterAck&&value?.action==='post'){
     assert.equal(response.status,200);failHistoryAfterAck=false;failHistory=token;
    }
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
  await c.getByRole('button',{name:/^Pagination archived ·/}).click();await settle(c);
  const archive=(await store.run(users[2],{action:'channels',orgId})).channels.find(x=>x.slug==='pagination');
  const firstArchive=await store.run(users[2],{action:'messages',channelId:archive.id,cursor:0,threadId:null});
  const secondArchive=await store.run(users[2],{action:'messages',channelId:archive.id,cursor:firstArchive.nextCursor,threadId:null});
  const archiveIds=[...firstArchive.messages,...secondArchive.messages].map(m=>m.id);
  assert.equal(archiveIds.length,32);
  const renderedIds=()=>c.locator('#messages article').evaluateAll(rows=>rows.map(n=>n.dataset.messageId));
  assert.deepEqual(await renderedIds(),archiveIds.slice(-20));
  await c.getByRole('button',{name:'Load earlier messages',exact:true}).click();await settle(c);
  assert.deepEqual(await renderedIds(),archiveIds);assert.equal(await c.getByRole('button',{name:'Load earlier messages',exact:true}).count(),0);
  assert.equal((await store.run(users[2],{action:'channels',orgId})).channels.find(x=>x.id===archive.id).unread,archive.unread);
  await c.locator('#follow').click(); // testing the archive must not generate incidental reads in other scenarios.
  const create=a.getByRole('group',{name:'Create channel',exact:true});
  await create.getByLabel('Unique namespace',{exact:true}).fill('browser-chat');
  await create.getByLabel('Channel name',{exact:true}).fill('Browser chat');
  await create.getByRole('button',{name:'Create',exact:true}).click();await settle(a);
  const channel=(await store.run(actor,{action:'channels',orgId})).channels.find(x=>x.slug==='browser-chat');assert.ok(channel);
  const liveReceipt=a.locator('#discussion-post-announcement');
  const liveReceiptNode=await liveReceipt.elementHandle();
  assert.ok(liveReceiptNode);assert.equal(await liveReceipt.getAttribute('role'),'status');
  assert.equal(await liveReceipt.getAttribute('aria-atomic'),'true');assert.equal(await liveReceipt.textContent(),'');
  const xss='<img src=x onerror=window.discussionXss=1>';
  const composer=a.getByRole('group',{name:'New message',exact:true});
  let enterPost;const enteredPost=new Promise(resolve=>{enterPost=resolve});
  const resumePost=new Promise(resolve=>{releasePost=resolve});
  await composer.getByLabel('Message text',{exact:true}).fill(xss);dropPost={enter:enterPost,resume:resumePost};
  await composer.getByRole('button',{name:'Send message',exact:true}).click();await enteredPost;
  const postStatus=a.locator('#discussion-post-status'),savedText=a.locator('#composer textarea');
  assert.equal(await postStatus.textContent(),'Sending message…');
  assert.equal(await savedText.evaluate(n=>n.readOnly),true);
  assert.equal(await a.getByRole('button',{name:'Send message',exact:true}).count(),0);
  releasePost();
  await a.getByText('Posting was not confirmed. The original message is kept in this tab.',{exact:true}).waitFor();
  assert.equal(await savedText.inputValue(),xss);
  await b.getByRole('button',{name:'Refresh',exact:true}).click();await settle(b);
  await b.getByRole('button',{name:/^Browser chat ·/}).click();await settle(b);
  assert.equal(await b.locator('#messages article pre').filter({hasText:xss}).count(),1);
  assert.equal(postAttempts.length,1);
  await a.getByRole('button',{name:'Refresh',exact:true}).click();await settle(a);
  assert.equal(await savedText.inputValue(),xss);
  await a.locator('#language').selectOption('tg');
  assert.match(await postStatus.textContent(),/тасдиқ нашуд/);assert.equal(await savedText.inputValue(),xss);
  await a.locator('#language').selectOption('en');
  await a.getByRole('button',{name:/^Pagination archived ·/}).click();await settle(a);
  assert.equal(await a.locator('#composer textarea').count(),0);
  await a.getByRole('button',{name:/^Browser chat ·/}).click();await settle(a);
  assert.equal(await savedText.inputValue(),xss);assert.equal(postAttempts.length,1);
  let enterHistory,releaseHistory;
  const enteredHistory=new Promise(resolve=>{enterHistory=resolve}),resumeHistory=new Promise(resolve=>{releaseHistory=resolve});
  holdConfirmedHistory={token:[...sessions.keys()][0],enter:enterHistory,resume:resumeHistory};
  const headingLink=a.getByRole('link',{name:'VEYROST Studio',exact:true});
  try{
   await a.getByRole('button',{name:'Retry message',exact:true}).click();
   await a.waitForFunction(()=>document.querySelector('#discussion-post-announcement')?.textContent==='Posted to this discussion.');
   await enteredHistory;
   assert.equal(await liveReceipt.textContent(),'Posted to this discussion.');
   assert.equal(await liveReceiptNode.evaluate(n=>n===document.getElementById('discussion-post-announcement')),true);
   await headingLink.focus();
  }finally{releaseHistory()}
  await settle(a);
  assert.equal(await headingLink.evaluate(n=>n===document.activeElement),true);
  assert.equal(postAttempts.length,2);assert.deepEqual(postAttempts[0].value,postAttempts[1].value);
  assert.equal(await postStatus.textContent(),'Posted to this discussion.');
  assert.equal(await savedText.inputValue(),'');
  const initial=await store.run(actor,{action:'messages',channelId:channel.id,cursor:0,threadId:null});
  assert.equal(initial.messages.length,1);assert.equal(initial.messages[0].body,xss);
  assert.equal(await a.locator('img').count(),0);assert.equal(await a.evaluate(()=>window.discussionXss),undefined);
  const root=initial.messages[0];
  await b.getByRole('button',{name:'Refresh',exact:true}).click();await settle(b);
  await b.getByRole('button',{name:/^Browser chat ·/}).click();await settle(b);
  const beginReply=b.locator('#messages article').filter({hasText:xss}).getByRole('button',{name:'Reply',exact:true});
  const replyFocused=()=>b.waitForFunction(()=>document.activeElement===document.querySelector('#composer form textarea:not([disabled])')&&document.activeElement?.tagName==='TEXTAREA');
  await beginReply.focus();await beginReply.press('Enter');await settle(b);await replyFocused();
  const cancelReply=b.getByRole('button',{name:'Cancel reply',exact:true});
  await cancelReply.focus();await cancelReply.press('Enter');await settle(b);await replyFocused();
  assert.equal(await b.getByRole('group',{name:'New message',exact:true}).count(),1);
  await beginReply.focus();await beginReply.press('Enter');await settle(b);await replyFocused();
  const draft=a.locator('#composer textarea');
  await draft.fill('An unsent, private draft');await draft.focus();await draft.evaluate(n=>n.setSelectionRange(3,7));
  const initialUnreads=(await store.run(actor,{action:'channels',orgId})).channels.find(x=>x.id===channel.id).unread;
  const reply=b.getByRole('group',{name:'Reply in thread',exact:true});
  await reply.getByLabel('Message text',{exact:true}).fill('Reply from another authorized member');
  await reply.getByRole('button',{name:'Send message',exact:true}).click();await settle(b);
  // No click, refresh or hidden application page: the already-open channel receives the new post.
  await a.locator('#messages article pre').filter({hasText:'Reply from another authorized member'}).waitFor({timeout:30000});
  assert.equal(await draft.inputValue(),'An unsent, private draft');
  assert.deepEqual(await draft.evaluate(n=>[n===document.activeElement,n.selectionStart,n.selectionEnd]),[true,3,7]);
  assert.equal((await store.run(actor,{action:'channels',orgId})).channels.find(x=>x.id===channel.id).unread,initialUnreads+1);
  await a.getByRole('button',{name:'Automatic chat updates',exact:true}).click();
  assert.equal(await a.locator('#follow').getAttribute('aria-pressed'),'false');
  const ownerToken=[...sessions.keys()][0],pausedReads=reads.get(ownerToken);
  let posted=(await store.run(actor,{action:'messages',channelId:channel.id,cursor:0,threadId:null})).messages.find(x=>x.author===second.ownerId);
  assert.equal(posted.parentId,root.id);
  const edit=b.getByRole('group',{name:'Edit message',exact:true});
  await edit.getByLabel('Message text',{exact:true}).fill('Updated reply from second member');
  await edit.getByRole('button',{name:'Save edit',exact:true}).click();await settle(b);
  posted=(await store.run(actor,{action:'messages',channelId:channel.id,cursor:0,threadId:null})).messages.find(x=>x.author===second.ownerId);
  await new Promise(resolve=>setTimeout(resolve,5500));assert.equal(reads.get(ownerToken),pausedReads);
  assert.equal(await a.locator('#messages article pre').filter({hasText:'Updated reply from second member'}).count(),0);
  await a.getByRole('button',{name:'Automatic chat updates',exact:true}).click();
  await a.locator('#messages article pre').filter({hasText:'Updated reply from second member'}).waitFor({timeout:30000});
  assert.equal(await draft.inputValue(),'An unsent, private draft');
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
  // The visible thread determines where the ordinary composer posts, even without a separate Reply click.
  await a.setViewportSize({width:320,height:760});
  const rootCard=a.locator('#messages article').filter({has:a.locator('pre').filter({hasText:root.body})});
  await rootCard.getByRole('button',{name:'View thread',exact:true}).click();await settle(a);
  const threadText='Thread composer: a teammate should see this beneath the root.';
  await a.locator('#composer form textarea').fill(threadText);
  await a.getByRole('button',{name:'Send message',exact:true}).click();await settle(a);
  const checkParent=async(body,parentId)=>{
   const all=await store.run(second,{action:'messages',channelId:channel.id,cursor:0,threadId:null});
   const matches=all.messages.filter(m=>m.body===body);
   assert.equal(matches.length,1);assert.equal(matches[0].parentId,parentId,'Stored message parent must match the open conversation');
  };
  await checkParent(threadText,root.id);
  const inThread=await store.run(second,{action:'messages',channelId:channel.id,cursor:0,threadId:root.id});
  assert.equal(inThread.messages.filter(m=>m.body===threadText).length,1);
  assert.equal(await a.locator('#messages article pre').filter({hasText:threadText}).count(),1);
  for(const [lang,title] of [['ru','Ответ в ветке'],['tg','Ҷавоб дар ришта'],['en','Reply in thread']]){
   await a.locator('#language').selectOption(lang);
   assert.equal(await a.getByRole('group',{name:title,exact:true}).count(),1);
   assert.equal(await a.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  }
  await a.getByRole('button',{name:'Show all messages',exact:true}).click();await settle(a);
  const generalText='Channel composer: a separate top-level conversation.';
  await a.getByRole('group',{name:'New message',exact:true}).getByLabel('Message text',{exact:true}).fill(generalText);
  await a.getByRole('button',{name:'Send message',exact:true}).click();await settle(a);
  await checkParent(generalText,null);
  assert.equal((await store.run(second,{action:'messages',channelId:channel.id,cursor:0,threadId:root.id})).messages.some(m=>m.body===generalText),false);
  console.log('PASS 320px active thread sends exactly one persisted reply without extra Reply click; EN/RU/TG composer stays in thread; Show all restores channel posting');
  for(const [lang,heading] of [['ru','Приватные обсуждения'],['tg','Муҳокимаҳои хусусӣ'],['en','Private discussions']]){
   await a.locator('#language').selectOption(lang);await a.getByRole('heading',{level:1,name:heading,exact:true}).waitFor();
   assert.equal(await a.locator('html').getAttribute('lang'),lang);
   for(const width of [320,768,1440]){await a.setViewportSize({width,height:900});assert.equal(await a.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)}
  }
  assert.equal(await a.evaluate(()=>localStorage.length+sessionStorage.length),0);
  assert.equal(await a.evaluate(()=>[...document.querySelectorAll('input,textarea,select')].every(n=>n.labels.length>0||n.hasAttribute('aria-label'))),true);
  await a.keyboard.press('Tab');assert.equal(await a.evaluate(()=>document.activeElement!==document.body),true);
  admitted=false;assert.equal((await api(c,{action:'channels',orgId})).status,429);admitted=true;
  const aToken=[...sessions.keys()][0],sentBeforeRecovery=posts.get(aToken);
  await a.locator('#composer textarea').fill('Unsent text before revocation');
  active.delete(actor.sessionId);
  await a.getByText('Access changed. Reopen your available discussions.',{exact:true}).waitFor({timeout:30000});
  assert.equal(await a.locator('#messages').textContent(),'');assert.equal(await a.locator('#composer').textContent(),'');
  assert.equal(await a.locator('#identity').textContent(),'');
  assert.equal(await a.locator('#discussion-sign-in').getAttribute('href'),'/workspace-start#lang=en');
  assert.equal((await api(a,{action:'messages',channelId:channel.id,cursor:0,threadId:null})).status,403);active.add(actor.sessionId);
  const reopen=a.getByRole('button',{name:'Reopen discussions',exact:true});
  await reopen.click();await settle(a);
  assert.equal(await a.locator('#discussion-list-heading').evaluate(node=>node===document.activeElement),true);
  assert.equal(await a.locator('#messages').textContent(),'');
  await a.getByRole('button',{name:'Alpha',exact:true}).click();await settle(a);
  await a.getByRole('button',{name:/^Browser chat ·/}).click();await settle(a);
  assert.equal(await a.locator('#composer textarea').inputValue(),'');
  if((await a.locator('#follow').getAttribute('aria-pressed'))==='true')await a.locator('#follow').click();
  await a.locator('#composer textarea').fill('Unsent text before MFA freshness expired');
  actor.mfaAt=Date.now()-300001;
  await a.getByRole('button',{name:'Refresh',exact:true}).click();
  await a.getByText('Sign in again to open private discussions.',{exact:true}).waitFor();
  assert.equal(await a.locator('#discussion-recovery-heading').evaluate(node=>node===document.activeElement),true);
  assert.equal(await a.locator('#identity').textContent(),'');
  assert.equal(await a.locator('#composer').textContent(),'');
  assert.equal(await a.locator('#messages').textContent(),'');
  const beforePopup=recoveryVisits.length;
  await a.setViewportSize({width:320,height:790});
  for(const [lang,heading] of [['tg','Вуруд ба Studio лозим аст'],['ru','Требуется вход в Studio'],['en','Studio sign-in required']]){
   await a.locator('#language').selectOption(lang);
   assert.equal(await a.locator('#discussion-recovery-heading').textContent(),heading);
   assert.equal(await a.locator('#discussion-sign-in').getAttribute('href'),'/workspace-start#lang='+lang);
   assert.equal(await a.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  }
  assert.equal(recoveryVisits.length,beforePopup);
  const opened=a.context().waitForEvent('page');
  await a.locator('#discussion-sign-in').focus();await a.keyboard.press('Enter');
  const tab=await opened;await tab.locator('#sign-in').waitFor();
  assert.equal(new URL(tab.url()).pathname,'/workspace-start');assert.equal(new URL(tab.url()).hash,'#lang=en');
  assert.equal(await tab.locator('#sign-in').evaluate(node=>node.form.getAttribute('action')),'/auth/start');
  assert.equal(recoveryVisits.length,beforePopup+1);await tab.close();
  await reopen.click();
  await a.getByText('Sign in again to open private discussions.',{exact:true}).waitFor();
  assert.equal(posts.get(aToken),sentBeforeRecovery);
  actor.mfaAt=Date.now();actor.expiresAt=Date.now()+240000;
  await reopen.click();await settle(a);
  assert.equal(await a.locator('#discussion-recovery').isVisible(),false);
  assert.equal(await a.locator('#discussion-list-heading').evaluate(node=>node===document.activeElement),true);
  assert.equal(await a.locator('#messages').textContent(),'');
  await a.getByRole('button',{name:'Alpha',exact:true}).click();await settle(a);
  await a.getByRole('button',{name:/^Browser chat ·/}).click();await settle(a);
  assert.equal(await a.locator('#composer textarea').inputValue(),'');
  assert.equal(posts.get(aToken),sentBeforeRecovery);
  assert.equal(await a.evaluate(()=>localStorage.length+sessionStorage.length),0);
  const ackBody='Server confirmed this post before its history read failed';
  await composer.getByLabel('Message text',{exact:true}).fill(ackBody);
  failHistoryAfterAck=true;
  await composer.getByRole('button',{name:'Send message',exact:true}).click();
  await a.getByText('Message posted. Refresh the discussion to update its history.',{exact:true}).waitFor();
  assert.equal(await postStatus.textContent(),'Posted to this discussion. Refresh history to see it.');
  assert.equal(await savedText.inputValue(),'');
  assert.equal(await a.getByRole('button',{name:'Retry message',exact:true}).count(),0);
  const callsAfterAcknowledgment=posts.get(aToken);
  await composer.getByRole('button',{name:'Send message',exact:true}).click();
  assert.equal(posts.get(aToken),callsAfterAcknowledgment);
  // A colleague may start typing a different message before following the history-recovery prompt.
  const followup='Unsent follow-up: пас аз барқароршавии алоқа';
  await a.setViewportSize({width:320,height:790});
  await savedText.fill(followup);await savedText.evaluate(n=>n.setSelectionRange(7,13));
  await a.getByRole('button',{name:'Refresh',exact:true}).click();await settle(a);
  assert.equal(await savedText.inputValue(),followup,'Refresh after a confirmed post must not erase the new, unsubmitted message');
  assert.deepEqual(await savedText.evaluate(n=>[n.selectionStart,n.selectionEnd]),[7,13]);
  assert.equal(posts.get(aToken),callsAfterAcknowledgment);
  assert.equal(await postStatus.textContent(),'Posted to this discussion.');
  assert.equal(await a.locator('#messages article pre').filter({hasText:ackBody}).count(),1);
  await b.getByRole('button',{name:'Refresh',exact:true}).click();await settle(b);
  assert.equal(await b.locator('#messages article pre').filter({hasText:ackBody}).count(),1);
  assert.equal((await store.run(actor,{action:'messages',channelId:channel.id,cursor:0,threadId:null})).messages.filter(m=>m.body===ackBody).length,1);
  const unseen=(await store.run(second,{action:'messages',channelId:channel.id,cursor:0,threadId:null})).messages;
  assert.equal(unseen.some(m=>m.body===followup),false);assert.equal(await b.locator('#composer textarea').inputValue(),'');
  await a.getByRole('button',{name:/^Pagination archived ·/}).click();await settle(a);
  assert.equal(await a.locator('#composer textarea').count(),0);
  await a.getByRole('button',{name:/^Browser chat ·/}).click();await settle(a);
  assert.equal(await savedText.inputValue(),'','Switching destinations must not resurrect another draft');
  console.log('PASS following message survives same-discussion reconnect refresh with selection intact, not posted or shown to another member or channel');
  console.log('PASS weak network: sending and unconfirmed UI, untouched in-tab text across Refresh/language/scope, explicit identical retry, and acknowledged post with lost history never duplicates');
  console.log('PASS revoked/expired chat clears private content, opens localized canonical Studio sign-in on keyboard, and reopens only with fresh approval without replaying drafts');
  console.log('PASS foreground delivery: second member appears without refresh, same composer value/focus/selection, opt-out/in, edit reconciliation, no implicit read receipt, and revoked session clears private UI.');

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
  releasePost?.();releaseDelay?.();for(const context of contexts)await context.close();await browser?.close();await rm(scratch,{recursive:true,force:true});
 }
}
