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
 let admitted=true,browserRequests=0,externalRequests=0,pendingResolve,releaseDelay,delayNext=false;
 let inviteFault=null,failRead=null,substituteRead=null;
 const tokens=[...sessions.keys()],cookie=(context,i)=>context.addCookies([
  {name:'__Host-studio-session',value:tokens[i],url:'https://studio.veyrost.com',secure:true,httpOnly:true,sameSite:'Lax'}
 ]);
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
    browserRequests++;const req=route.request();
    if(new URL(req.url()).origin!=='https://studio.veyrost.com'){externalRequests++;await route.abort();return}
    const post=req.postData(),action=post&&JSON.parse(post).action,headers=await req.allHeaders();
    const unavailable=()=>route.fulfill({status:503,headers:{'content-type':'application/json'},body:'{"error":"UNAVAILABLE"}'});
    if(failRead===context&&action==='list'){failRead=null;return unavailable()}
    if(substituteRead?.context===context&&action===substituteRead.action){
     headers.cookie='__Host-studio-session='+tokens[substituteRead.account];substituteRead=null;
    }
    const response=await app(new Request(req.url(),{method:req.method(),headers,
     ...(post!==null?{body:post}:{}),redirect:'manual'}));
    if(inviteFault?.context===context&&action==='invite'&&response.status===200){
     const mode=inviteFault.mode;inviteFault=null;
     if(mode==='lost-read')failRead=context;
     if(mode==='lost-reply')return unavailable();
     if(mode==='switch')await cookie(context,1);
    }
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
  assert.match(await a.locator('#my-organization-role').textContent(),/Your organization role: Owner/);
  assert.match(await a.locator('#ownership-recovery').textContent(),/only Owner.*Invite another person/);
  assert.equal(await a.getByRole('button',{name:'Leave organization',exact:true}).count(),0);
  assert.equal(await a.getByRole('button',{name:'Remove member',exact:true}).count(),0);
  assert.equal(await a.locator('img').count(),0);assert.equal(await a.evaluate(()=>window.collabXss),undefined);
  const org=(await store.run(actor,{action:'list'})).organizations.find(x=>x.slug==='browser-ui');
  assert.ok(org);
  assert.equal((await api(b,{action:'get',orgId:org.id})).status,403);
  assert.equal((await api(c,{action:'get',orgId:org.id})).status,403);
  // The owner may have several outstanding codes. The verified recipient and
  // scope must travel with the one-time field, even on a narrow screen.
  const copyLocale={
   tg:['Нусха гирифтани рамз','Рамз нусхабардорӣ шуд.','Рамз интихоб шуд. Дар дастгоҳ «Нусха гирифтан»-ро пахш кунед.'],
   ru:['Скопировать код','Код скопирован.','Код выделен. Нажмите «Копировать» на устройстве.'],
   en:['Copy code','Code copied.','Code selected. Use your device’s Copy command.']
  };
  await a.bringToFront();await a.context().grantPermissions(['clipboard-read','clipboard-write'],{origin:new URL(a.url()).origin});
  // Only a disposable headless context sees these synthetic codes. Successful writes use the real browser clipboard.
  await a.evaluate(()=>{
   const native=navigator.clipboard,write=native.writeText.bind(native);
   window.copyProbe={calls:0,mode:'native'};
   Object.defineProperty(native,'writeText',{configurable:true,value:value=>{
    const probe=window.copyProbe;probe.calls++;
    if(probe.mode==='denied')throw new DOMException('Denied','NotAllowedError');
    if(probe.mode==='hold')return new Promise((_,reject)=>{probe.finish=()=>reject(new DOMException('Denied','NotAllowedError'))});
    return write(value);
   }});
  });
  const receipt=async(recipient,role,created)=>{
   const pane=a.locator('#invitation-code'), field=pane.locator('input');
   const copy=await pane.innerText();
   for(const expected of [created,title,org.slug,recipient,role])assert.ok(copy.includes(expected),'missing owner receipt detail: '+expected);
   const described=await field.evaluate(n=>(n.getAttribute('aria-describedby')||'').split(/\s+/).filter(Boolean).map(id=>document.getElementById(id)?.textContent||'').join(' '));
   for(const expected of [title,org.slug,recipient,role])assert.ok(described.includes(expected),'missing spoken receipt context: '+expected);
   assert.equal(await field.evaluate(n=>document.activeElement===n),true);
   assert.ok(!copy.includes(await field.inputValue()),'the code itself is not in the live description');
   assert.ok(await pane.evaluate(n=>n.getBoundingClientRect().right<=innerWidth && document.documentElement.scrollWidth<=innerWidth));
   const [label,success,manual]=copyLocale[await a.locator('html').getAttribute('lang')];
   const action=pane.getByRole('button',{name:label,exact:true}),feedback=pane.getByRole('status');
   const network=browserRequests,attempts=await a.evaluate(()=>window.copyProbe.calls);
   assert.equal(await feedback.textContent(),'');
   await action.focus();await a.keyboard.press('Enter');
   await a.waitForFunction(text=>document.querySelector('#invitation-code [role=status]')?.textContent===text,success);
   assert.equal(await field.evaluate(async n=>await navigator.clipboard.readText()===n.value),true,'native clipboard matches entire one-time code exactly');
   assert.equal(await a.evaluate(()=>window.copyProbe.calls),attempts+1);
   for(const mode of ['denied','absent']){
    await a.evaluate(mode=>{if(mode==='absent')Object.defineProperty(navigator,'clipboard',{value:undefined,configurable:true});else window.copyProbe.mode=mode},mode);
    await action.click();assert.equal(await feedback.textContent(),manual);
    assert.equal(await field.evaluate(n=>document.activeElement===n&&n.selectionStart===0&&n.selectionEnd===n.value.length),true);
    assert.equal(await a.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   }
   await a.evaluate(()=>{delete navigator.clipboard;window.copyProbe.mode='native'});
   assert.equal(await a.evaluate(()=>window.copyProbe.calls),attempts+2,'no write attempted when clipboard is absent');
   assert.equal(await field.evaluate(n=>![location.href,JSON.stringify(localStorage),JSON.stringify(sessionStorage),document.documentElement.innerHTML].some(v=>v.includes(n.value))),true);
   assert.equal(browserRequests,network,'copy and manual fallback do not even read the network');

  };
  await a.setViewportSize({width:320,height:800});
  for(const [lang,created,role] of [['tg','Даъват сохта шуд','Барраскунанда'],['ru','Приглашение создано','Рецензент']]){
   await a.locator('#language').selectOption(lang);
   const f=a.locator('form').filter({has:a.locator('input[name=recipient]')});
   await f.locator('[name=recipient]').fill(users[2].ownerId);
   await f.locator('[name=role]').selectOption('reviewer');await f.locator('button[type=submit]').click();
   await a.locator('#invitation-code input').waitFor();
   assert.equal(await a.evaluate(()=>window.copyProbe.calls),lang==='tg'?0:3,'issuance does not auto-copy');
   await receipt(users[2].ownerId,role,created);
   // Clear while a clipboard permission decision is pending; its delayed rejection must not steal focus or announce a stale result.
   await a.evaluate(()=>{window.copyProbe.mode='hold'});
   const action=a.locator('#invitation-code').getByRole('button',{name:copyLocale[lang][0],exact:true});
   const old=await a.locator('#invitation-code input').elementHandle(),oldFeedback=await a.locator('#invitation-code [role=status]').elementHandle();
   const detached=await action.elementHandle();await action.click();
   if(lang==='ru'){
    // Creating B switches to it without going via the organization picker. Never retain A's invitation under B.
    const form=a.locator('#create-area form');
    await form.locator('[name=slug]').fill('receipt-other');await form.locator('[name=name]').fill('Other workspace');
    await form.locator('[type=submit]').click();await a.locator('#organization-heading').filter({hasText:'Other workspace'}).waitFor();
   }else await a.locator('#invitation-code button').last().click();
   assert.equal(await a.locator('#invitation-code').textContent(),'');
   assert.equal(await old.evaluate(n=>!n.isConnected&&n.value===''),true);
   await a.evaluate(()=>{window.copyProbe.finish();window.copyProbe.mode='native'});
   const count=await a.evaluate(()=>window.copyProbe.calls);
   await detached.evaluate(n=>n.click());assert.equal(await a.evaluate(()=>window.copyProbe.calls),count);
   assert.equal(await oldFeedback.evaluate(n=>n.textContent),'');
   await a.locator('#language').selectOption('en');
   if(lang==='ru'){await a.locator('#organizations button').filter({hasText:'browser-ui'}).click();await settle(a)}
   assert.equal(await a.locator('#invitation-code').textContent(),'');
   await a.getByRole('button',{name:'Revoke invitation',exact:true}).click();await settle(a);
  }
  const invite=a.getByRole('group',{name:'Invite an existing Account identity',exact:true});
  assert.match(await a.locator('#invite-account-hint').textContent(),/sign in to Studio first.*does not grant access to Studio sign-in/);
  await invite.getByLabel('Account identifier',{exact:true}).fill(second.ownerId);
  await invite.getByLabel('Role',{exact:true}).selectOption('developer');
  await invite.getByRole('button',{name:'Create invitation',exact:true}).click();await settle(a);
  const token=await a.locator('#invitation-code input').inputValue();assert.match(token,/^[0-9a-f-]{36}\.[A-Za-z0-9_-]{43}$/);
  assert.equal(await a.evaluate(()=>window.copyProbe.calls),6,'no implicit copy on organization changes or English issuance');
  await receipt(second.ownerId,'Developer','Invitation created');
  console.log('PASS 320px issued-code handoff: native clipboard exact bytes, keyboard, denied/unavailable selection, zero copy requests, cleared/stale/switch safety in EN/RU/TG');
  assert.equal((await api(c,{action:'accept',token})).status,403);
  await b.getByRole('button',{name:'Refresh',exact:true}).click();await settle(b);
  assert.equal(await b.locator('#inbox h3').textContent(),title);
  assert.equal(await b.locator('main').evaluate(node=>node.querySelector('.invite-entry').compareDocumentPosition(node.querySelector('#create-area'))&Node.DOCUMENT_POSITION_FOLLOWING),4);
  assert.equal(await b.locator('input[type=password]').inputValue(),'');
  const choose=b.getByRole('button',{name:'Enter invitation code',exact:true});
  await choose.focus();await b.keyboard.press('Enter');
  const accept=b.getByRole('group',{name:'Accept invitation',exact:true});
  const codeField=accept.getByLabel('One-time invitation code',{exact:true});
  assert.equal(await codeField.evaluate(node=>node===document.activeElement),true);
  assert.match(await b.locator('#invite-code-instructions').textContent(),/as Developer/);
  for(const [lang,role] of [['ru','Разработчик'],['tg','Таҳиягар'],['en','Developer']]){
   await b.locator('#language').selectOption(lang);
   assert.equal(await b.locator('html').getAttribute('lang'),lang);
   assert.ok((await b.locator('#invite-code-instructions').textContent()).includes(role));
   await b.setViewportSize({width:320,height:800});
   assert.equal(await b.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  }
  await codeField.fill('https://studio.example.invalid/organizations');
  await accept.getByRole('button',{name:'Accept',exact:true}).click();
  await b.getByText('Paste the complete invitation code, not a link.',{exact:true}).waitFor();
  const otherToken='11111111-1111-4111-8111-111111111111.'+'A'.repeat(43);
  await codeField.fill(otherToken);await accept.getByRole('button',{name:'Accept',exact:true}).click();
  await b.getByText(/That code is for a different invitation/).waitFor();
  const wrongToken=token.slice(0,-1)+(token.endsWith('A')?'B':'A');
  await codeField.fill(wrongToken);await accept.getByRole('button',{name:'Accept',exact:true}).click();
  await b.getByText(/This code could not be accepted/).waitFor();
  assert.match(await b.locator('#identity').textContent(),new RegExp(second.ownerId));
  assert.equal(await codeField.inputValue(),'');
  await codeField.fill(' '+token+' ');
  await accept.getByRole('button',{name:'Accept',exact:true}).click();await settle(b);
  await b.getByRole('heading',{level:2,name:title,exact:true}).waitFor();
  assert.equal(await b.locator('#join-confirmation').evaluate(node=>node===document.activeElement),true);
  assert.equal(await b.getByRole('link',{name:'Open shared projects',exact:true}).getAttribute('href'),'/projects#lang=en');
  assert.equal(await b.getByRole('link',{name:'Open discussions',exact:true}).getAttribute('href'),'/discussions#lang=en');
  assert.equal(await codeField.inputValue(),'');
  assert.equal(await b.evaluate(secret=>[location.href,document.documentElement.innerHTML].some(value=>value.includes(secret)),token),false);
  assert.match(await a.locator('#invitation-code').textContent(),/only to the invited person/);
  assert.equal((await api(b,{action:'accept',token})).status,403);
  assert.equal((await api(b,{action:'member_role',orgId:org.id,revision:(await store.run(actor,{action:'get',orgId:org.id})).organization.revision,
   subjectId:second.ownerId,role:'owner',confirmation:'browser-ui'})).status,403);
  await a.getByRole('button',{name:'Refresh',exact:true}).click();await settle(a);
  // Opening a membership from the keyboard should land on the verified
  // organization itself, not leave the user searching again from the page.
  const memberUrl=b.url().split('#')[0];
  await b.setViewportSize({width:320,height:700});
  for(const [lang,ready] of [['ru','Обновлено.'],['tg','Нав карда шуд.'],['en','Up to date.']]){
   await b.goto('about:blank');await b.goto(memberUrl+'#lang='+lang);await b.getByText(ready,{exact:true}).waitFor();
   assert.equal(await b.locator('#organization h2').count(),0,'no implicit organization selection');
   const choice=b.locator('#organizations button').filter({hasText:'browser-ui'});
   await choice.focus();await b.keyboard.press('Enter');
   const subject=b.locator('#organization h2');await subject.waitFor();
   await b.getByText(ready,{exact:true}).waitFor();
   assert.equal(await subject.textContent(),title);
   assert.equal(await subject.evaluate(n=>n===document.activeElement),true,'after choosing an organization, keyboard focus was '+await b.evaluate(()=>document.activeElement.tagName));
   const position=await subject.evaluate(n=>({top:n.getBoundingClientRect().top,bottom:n.getBoundingClientRect().bottom,height:innerHeight}));
   assert.ok(position.top>=0&&position.bottom<=position.height,'chosen heading must be visible: '+JSON.stringify(position));
   assert.equal(b.url(),memberUrl+'#lang='+lang);
   await b.keyboard.press('Tab');
   assert.ok(await b.locator('#organization').evaluate(n=>n.contains(document.activeElement)),'Tab continues within chosen organization');
  }
  console.log('PASS mobile organization selection: explicit Enter focuses the verified member view, Tab continues inside, EN/RU/TG at 320px');
  const createTeam=a.getByRole('group',{name:'Create team',exact:true});
  await createTeam.getByLabel('Namespace',{exact:true}).fill('web-team');
  await createTeam.getByLabel('Team name',{exact:true}).fill('Web team');
  await createTeam.getByRole('button',{name:'Create team',exact:true}).click();await settle(a);
  const membership=a.getByRole('group',{name:'Add or change team member',exact:true});
  await membership.getByLabel('Member',{exact:true}).selectOption(second.ownerId);
  await membership.getByLabel('Team role',{exact:true}).selectOption('maintainer');
  await membership.getByRole('button',{name:'Save',exact:true}).click();await settle(a);
  await membership.getByLabel('Member',{exact:true}).selectOption(second.ownerId);
  assert.equal(await membership.getByLabel('Team role',{exact:true}).inputValue(),'maintainer');
  const teamRevision=(await store.run(actor,{action:'get',orgId:org.id})).organization.revision;
  await membership.getByRole('button',{name:'Save',exact:true}).click();
  await a.getByText('This is already the member’s role. Choose a different role if you want to make a change.',{exact:true}).waitFor();
  assert.equal((await store.run(actor,{action:'get',orgId:org.id})).organization.revision,teamRevision);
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
  await a.getByRole('button',{name:'Refresh',exact:true}).click();await settle(a);
  await invite.getByLabel('Account identifier',{exact:true}).fill(second.ownerId);
  await invite.getByLabel('Role',{exact:true}).selectOption('reviewer');
  await invite.getByRole('button',{name:'Create invitation',exact:true}).click();await settle(a);
  const returningToken=await a.locator('#invitation-code input').inputValue();assert.notEqual(returningToken,token);
  await b.getByRole('button',{name:'Refresh',exact:true}).click();await settle(b);
  await b.getByRole('button',{name:'Enter invitation code',exact:true}).click();
  assert.match(await b.locator('#invite-code-instructions').textContent(),/as Reviewer/);
  await codeField.fill(returningToken);await accept.getByRole('button',{name:'Accept',exact:true}).click();await settle(b);
  assert.equal(await b.locator('#join-confirmation').textContent(),'Invitation accepted');
  const rejoined=await store.run(second,{action:'get',orgId:org.id});
  assert.equal(rejoined.organization.role,'reviewer');assert.equal(rejoined.teams[0].manage,false);assert.deepEqual(rejoined.teams[0].members,[]);
  assert.equal(await b.evaluate(()=>localStorage.length+sessionStorage.length),0);
  console.log('PASS invite-first mobile keyboard flow, verified audience and three locales, wrong-code recovery, secret-free links and revoked-member re-invitation without old team access');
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
  const selectOrg=page=>page.locator('#organizations button').filter({hasText:'browser-ui'}).click();
  await selectOrg(a);await settle(a);
  assert.match(await a.locator('#ownership-recovery').textContent(),/Change member role to make another active member an Owner/);
  const change=a.getByRole('group',{name:'Change member role',exact:true});
  const member=change.getByLabel('Member',{exact:true}),assign=change.getByLabel('Role',{exact:true}),confirmation=change.getByLabel(/Type the organization namespace/);
  await member.selectOption(second.ownerId);
  assert.equal(await assign.inputValue(),'reviewer');
  const beforeRole=(await store.run(actor,{action:'get',orgId:org.id})).organization.revision;
  await confirmation.fill('browser-ui');
  await change.getByRole('button',{name:'Save',exact:true}).click();
  await a.getByText(/This is already the member’s role/).waitFor();
  assert.equal((await store.run(actor,{action:'get',orgId:org.id})).organization.revision,beforeRole);
  await assign.selectOption('owner');
  assert.equal(await confirmation.inputValue(),'');
  assert.match(await a.locator('#member-role-hint').textContent(),/appoint other Owners/);
  await confirmation.fill('browser-ui');await change.getByRole('button',{name:'Save',exact:true}).click();await settle(a);
  assert.equal((await store.run(second,{action:'get',orgId:org.id})).organization.role,'owner');
  assert.equal(await a.locator('#ownership-recovery').count(),0);
  const leave=a.getByRole('button',{name:'Leave organization',exact:true});
  const swapAccount=i=>cookie(a.context(),i);
  const inviteThird=async mode=>{
   inviteFault={context:a.context(),mode};
   await invite.getByLabel('Account identifier',{exact:true}).fill(users[2].ownerId);
   await invite.getByRole('button',{name:'Create invitation',exact:true}).click();
  };
  const openOwnOrg=async()=>{
   await a.getByRole('button',{name:'Refresh',exact:true}).click();await settle(a);
   await selectOrg(a);await settle(a);
  };
  const pendingForC=async()=>(await store.run(users[2],{action:'inbox'})).invitations.find(i=>i.orgId===org.id);
  const revokeFromHistory=async()=>{
   assert.ok(await pendingForC());
   await a.getByRole('button',{name:'Revoke invitation',exact:true}).click();await settle(a);
   assert.equal(await pendingForC(),undefined);
  };
  await inviteThird('lost-read');
  await a.getByText(/Invitation created, but its code could not be shown safely/).waitFor();
  assert.equal(await a.locator('#invitation-code input').count(),0);
  assert.ok(await pendingForC());
  // Different, independently verified Accounts supplying list and inbox data
  // must never produce a single rendered panel, even with a valid pending row.
  substituteRead={context:a.context(),action:'inbox',account:2};
  await a.getByRole('button',{name:'Refresh',exact:true}).click();
  await a.getByText(/Access denied/).waitFor();
  for(const id of ['identity','inbox','organizations','organization','invitation-code'])
   assert.equal(await a.locator('#'+id).textContent(),'');
  await openOwnOrg();await revokeFromHistory();
  await inviteThird('lost-reply');
  await a.getByText(/Studio could not confirm whether the invitation was created/).waitFor();
  assert.equal(await a.locator('#invitation-code input').count(),0);
  await openOwnOrg();await revokeFromHistory();
  // Both A and B now are real Owners. Account B is installed only after A's
  // authenticated creation succeeds, but before the browser refreshes the view.
  await inviteThird('switch');
  await a.getByText(/Access denied/).waitFor();
  assert.equal((await api(a,{action:'list'})).value.subjectId,second.ownerId);
  assert.equal(await a.locator('#invitation-code input').count(),0);
  assert.ok(await pendingForC());
  await swapAccount(0);await openOwnOrg();await revokeFromHistory();
  // A separately authorized detail response under B is not A's detail.
  substituteRead={context:a.context(),action:'get',account:1};
  await selectOrg(a);await a.getByText(/Access denied/).waitFor();
  assert.equal(await a.locator('#organization').textContent(),'');
  await openOwnOrg();
  console.log('PASS owner invitation recovery: acknowledged/read loss, unknown reply, no code on post-commit Account switch, mixed inbox/detail fail closed and history revoke');
  await swapAccount(1);
  assert.equal((await api(a,{action:'list'})).value.subjectId,second.ownerId);
  await leave.click();await a.getByText(/Access denied/).waitFor();
  assert.equal((await store.run(second,{action:'get',orgId:org.id})).organization.role,'owner');
  await swapAccount(0);
  await a.getByRole('button',{name:'Refresh',exact:true}).click();await settle(a);
  await selectOrg(a);await settle(a);
  await leave.focus();await a.keyboard.press('Enter');await settle(a);
  assert.match(await a.locator('#left-organization').textContent(),/new invitation/);
  assert.equal(await a.locator('#left-organization').evaluate(node=>node===document.activeElement),true);
  assert.equal(await a.locator('#organization').textContent(),'');
  assert.equal((await api(a,{action:'get',orgId:org.id})).status,403);
  assert.equal((await store.run(second,{action:'get',orgId:org.id})).organization.role,'owner');
  await b.getByRole('button',{name:'Refresh',exact:true}).click();await settle(b);
  assert.match(await b.locator('#ownership-recovery').textContent(),/only Owner/);
  assert.equal(await b.getByRole('button',{name:'Leave organization',exact:true}).count(),0);
  assert.equal(externalRequests,0);
  console.log('PASS real two-phase owner handover, same-role no-op, stale-Account leave denial, keyboard leave, revoked access and surviving last-owner recovery');
  console.log('PASS real Chromium + PostgreSQL: three identities, invitations, shared team writes, revoked access, XSS, three locales, mobile reflow, late-response cleanup and persisted-page restoration');
 }finally{
  releaseDelay?.();for(const context of contexts)await context.close();await browser?.close();await rm(scratch,{recursive:true,force:true});
 }
}
