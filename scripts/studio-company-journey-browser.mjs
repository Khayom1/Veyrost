// Full customer lifecycle on one composed backend with independent browser cookie jars.
// Only the Account identity issuer is a synthetic fixture; no production traffic.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import guestWorker from '../studio/ide-worker.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const origin='https://studio.veyrost.com';
export async function verifyStudioCompanyJourney({backend,tokens,users,admin,slim=false,guestEntry=false,betweenSteps=null}){
 const browser=await chromium.launch({executablePath:process.env.STUDIO_CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
 const errors=[],contexts=[],traffic=[],external=[],guestAssets=[];let checks=0,observeDiscussion=null;
 const legacyGuestAssets=new Set([
  'https://veyrost.com/assets/veyrost-emblem.svg',
  'https://veyrost.com/assets/veyrost-emblem.png',
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm'
 ]);
 const yes=(actual,what)=>{assert.ok(actual,what);checks++};
 async function open(token){
  const context=await browser.newContext({viewport:{width:360,height:800},locale:'en-US',serviceWorkers:'block'});contexts.push(context);
  if(token)await context.addCookies([{name:'__Host-studio-session',value:token,url:origin,secure:true,httpOnly:true,sameSite:'Lax'}]);
  await context.route('**/*', async route=>{
   const q=route.request(),url=new URL(q.url());
   if(url.origin!==origin){
    let source;try{source=new URL(q.frame().url());}catch{}
    // The unchanged public editor loads only these existing GET assets. Record
    // but block all of them (as well as unknown requests) in this offline fixture.
    const log=[url.origin+url.pathname,q.method(),q.resourceType(),source?.pathname];
    if(guestEntry&&q.method()==='GET'&&legacyGuestAssets.has(q.url())&&source?.origin===origin&&source.pathname==='/')
     guestAssets.push(log);
    else external.push(log);
    return route.abort();
   }
   const body=q.postDataBuffer();
   const resp=await backend.fetch(new Request(q.url(),{method:q.method(),headers:await q.allHeaders(),...(body?{body}:{})}));
   traffic.push([new URL(q.url()).pathname,q.method(),resp.status]);
   const bytes=Buffer.from(await resp.arrayBuffer());
   if(observeDiscussion&&url.pathname==='/api/discussions'&&q.method()==='POST'&&resp.status===200)
    observeDiscussion(context,q.postDataJSON(),resp.status,JSON.parse(bytes.toString('utf8')));
   await route.fulfill({status:resp.status,headers:Object.fromEntries(resp.headers),body:bytes});
  });
  const p=await context.newPage();p.setDefaultTimeout(15000);p.on('pageerror',e=>errors.push(e.message));
  p.on('dialog',d=>void d.accept());return p;
 }
 const button=(p,name)=>p.getByRole('button',{name,exact:true});
 const group=(p,name)=>p.getByRole('group',{name,exact:true});
 const goto=(p,path)=>p.goto(origin+path);
 const post=(p,path,data)=>p.evaluate(async({path,data})=>{
  const r=await fetch(path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)});
  return {status:r.status,data:await r.json()};
 },{path,data});
 const denied=async(p,path,data,label)=>{const r=await post(p,path,data);yes(r.status===403,label);return r};
 const co='/api/collaboration',proj='/api/projects',chat='/api/discussions';
 const orgName='Ravzan Studio',projectName='Ravzan launch',subject='Prepare first release',message='The first company release is ready for QA.';
 try{
  const guest=await guestWorker.fetch(new Request(origin+'/'));
  yes(guest.status===200&&/<!doctype html>/i.test(await guest.text()),'public guest editor remains available');
  const g=await open();yes((await goto(g,'/workspace-start')).status()===401,'anonymous private onboarding returns sign-in only');
  yes(await g.locator('form[action="/auth/start"]').count()===1&&await g.locator('input').count()===0,'private gate does not collect credentials');
  const [a,b,c]=await Promise.all(tokens.map((token,i)=>open(guestEntry&&i===0?null:token)));
  let guestDraft;
  if(slim){
   const entry=await backend.fetch(new Request(origin+'/workspace'));
   yes(entry.status===303&&entry.headers.get('location')===origin+'/workspace-start','slim workspace goes to private onboarding');
  }
  if(guestEntry){
   await a.setViewportSize({width:320,height:680});
   yes((await goto(a,'/')).status()===200,'composed guest root remains public');
   await a.waitForFunction(()=>document.documentElement.dataset.studioReady==='true');
   await a.keyboard.press('Tab');
   yes(await a.evaluate(()=>document.activeElement?.id)==='studio-entry-skip','keyboard finds the new choice on a narrow phone without blocking the guest editor');
   await a.keyboard.press('Enter');
   yes(await a.evaluate(()=>document.activeElement?.id)==='studio-private-entry','skip link focuses the workspace card');
   await a.locator('#open-editor').click();await a.locator('#project-name').fill('Local vehicle draft only');
   const editorDraft=()=>a.evaluate(()=>Object.fromEntries(Object.entries(sessionStorage).filter(([,value])=>value.includes('Local vehicle draft only'))));
   guestDraft=await editorDraft();yes(Object.keys(guestDraft).length>0,'original guest editor still saves a local draft');
   await goto(a,'/');await a.waitForFunction(()=>document.documentElement.dataset.studioReady==='true');
   const cta=a.locator('#studio-private-open');
   yes(await cta.getAttribute('href')==='/workspace-start#lang=tg','guest entry points only to fixed private URL and language');
   await cta.focus();await a.keyboard.press('Enter');await a.locator('#sign-in').waitFor();
   yes(await a.evaluate(()=>document.documentElement.lang==='tg'&&sessionStorage.getItem('studio.locale')==='tg'),'English browser remembers explicit Tajik from guarded sign-in screen');
   const expired=await goto(a,'/auth/callback?code=fixture-opaque');
   yes(expired.status()===403,'failed callback retains the underlying fixture admission status over TLS');
   const retry=a.getByRole('link',{name:'Бозгашт ба Studio',exact:true});
   await retry.waitFor();
   yes(await retry.getAttribute('href')==='/workspace-start#lang=tg'&&!(await a.locator('body').textContent()).includes('fixture-opaque'),'recovery links only to Studio and never reflects callback values');
   await retry.focus();await a.keyboard.press('Enter');await a.locator('#sign-in').waitFor();
   yes(await a.locator('html').getAttribute('lang')==='tg','retry returns to Tajik Studio sign-in by keyboard');
   // Only the external account issuer is synthetic. The fragment-free return,
   // private route, session authorization and all following database writes are real.
   await a.context().addCookies([{name:'__Host-studio-session',value:tokens[0],url:origin,secure:true,httpOnly:true,sameSite:'Lax'}]);
   await goto(a,'/workspace-start');await a.locator('button.choice').first().waitFor();
   yes(await a.locator('html').getAttribute('lang')==='tg','selected Tajik survives same-account, fragment-less return on an English device');
  }else if(slim){
   await goto(a,'/workspace-start');
  }else{
   await goto(a,'/workspace');
   await a.getByRole('link',{name:'Get started in Studio',exact:true}).focus();await a.keyboard.press('Enter');
  }
  for(const lang of ['tg','ru','en']){
   await a.locator('#language').selectOption(lang);
   await a.waitForFunction(l=>document.documentElement.lang===l,lang);await a.setViewportSize({width:320,height:800});
   yes(await a.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'mobile onboarding fits '+lang);
  }
  await a.getByRole('button',{name:/For my own work/}).click();
  await a.getByLabel('Display name').fill('Ravzan developer');await a.getByLabel('Username',{exact:true}).fill('ravzan-fixture-founder');
  await button(a,'Create private profile').click();await a.getByRole('heading',{level:2,name:'Ravzan developer'}).waitFor();
  if(slim)yes(!await a.locator('a[href="/git-repositories"]').count(),'slim personal screen does not advertise native Git');
  yes((await admin.query('select 1 from studio_profile_private.profiles where subject_id=$1 and not published',[users[0].ownerId])).rowCount===1,'private personal profile survived write');
  const personal=slim&&process.env.STUDIO_TEST_PERSONAL==='1';
  let personalId;
  if(personal){
   const personalName='Шуълаи хусусӣ',personalTask='Омода кардани нақша';
   await a.locator('#language').selectOption('tg');
   const own=a.getByRole('link',{name:/Кушодани лоиҳаҳои шахсӣ/});
   yes(await own.getAttribute('href')==='/personal-projects#lang=tg','authenticated personal shortcut includes only the chosen language');
   await own.click();await a.getByRole('heading',{name:'Лоиҳаҳои шумо'}).waitFor();
   yes(await a.locator('html').getAttribute('lang')==='tg','Tajik is retained in real private project UI on English-browser device');
   await a.getByLabel('Номи лоиҳа',{exact:true}).fill(personalName);await button(a,'Сохтани лоиҳаи хусусӣ').click();
   await a.locator('#project-title').filter({hasText:personalName}).waitFor();
   await a.getByLabel('Номи вазифа',{exact:true}).fill(personalTask);await button(a,'Иловаи вазифа').click();
   await a.getByRole('checkbox',{name:personalTask}).check();
   await a.locator('.list-button[aria-current=true]').filter({hasText:'1 / 1'}).waitFor();
   const saved=await admin.query('select p.id,t.done from studio_personal_private.projects p join studio_personal_private.tasks t on (p.id,p.subject_id)=(t.project_id,t.subject_id) where p.subject_id=$1 and p.name=$2 and t.title=$3',[users[0].ownerId,personalName,personalTask]);
   yes(saved.rowCount===1&&saved.rows[0].done,'own project and checked task saved under real owner identity');personalId=saved.rows[0].id;
   await a.locator('#language').selectOption('ru');await a.locator('#brand').click();
   yes(await a.locator('html').getAttribute('lang')==='ru','explicit Russian switch survives real return from personal project to onboarding');
   await a.locator('#language').selectOption('en');
  }
  if(betweenSteps)await betweenSteps();
  await goto(a,'/workspace-start');await a.getByRole('button',{name:/For a company or team/}).click();
  await a.getByLabel('Company or team name').fill(orgName);await a.getByLabel('Organization namespace').fill('ravzan-journey');
  await button(a,'Create private organization').click();await a.getByRole('heading',{level:1,name:orgName,exact:true}).waitFor();
  await a.getByLabel('Project name').fill(projectName);await button(a,'Create project').click();await a.getByText(projectName,{exact:true}).waitFor();
  const org=(await admin.query('select id from studio_collab_private.organizations where slug=$1',['ravzan-journey'])).rows[0].id;
  const pid=(await admin.query('select id from studio_project_private.projects where org_id=$1 and name=$2',[org,projectName])).rows[0].id;
  yes((await admin.query('select role from studio_collab_private.memberships where org_id=$1 and subject_id=$2',[org,users[0].ownerId])).rows[0].role==='owner','same personal actor owns org and real first project');
  if(personal){
   await a.locator('#language').selectOption('tg');
   const manages=a.locator('a[href="/organizations#lang=tg"]');
   yes(await manages.count()===1,'onboarding attaches only Tajik locale to company management');
   await manages.click();await a.waitForFunction(()=>document.documentElement.lang==='tg');
   yes(await a.locator('#language').inputValue()==='tg','actual company team page honors Tajik on English device');
   await a.locator('#language').selectOption('ru');
   await a.waitForFunction(()=>location.hash==='#lang=ru');
   const back=new URL(await a.locator('header a').getAttribute('href'),origin);
   yes(back.pathname==='/workspace'&&back.hash==='#lang=ru'&&!back.search,'Russian return carries only locale into canonical workspace');
   const redirect=await backend.fetch(new Request(origin+back.pathname));
   yes(redirect.status===303&&redirect.headers.get('location')===origin+'/workspace-start','real TLS return resolves to exact private onboarding');
   await goto(a,'/workspace-start'+back.hash);await a.waitForFunction(()=>document.documentElement.lang==='ru');
   yes(await a.locator('#language').inputValue()==='ru','onboarding displays returned Russian preference');
   await goto(a,'/organizations#lang=en');
  }else   await a.getByRole('link',{name:/^Manage members and invitations/}).click();
  // Dashboard may open the organization directly; both are legitimate ways to reach manage members.
  await a.locator('#organizations button').filter({hasText:orgName}).waitFor();
  if(!await group(a,'Invite an existing Account identity').count()) await a.locator('#organizations button').filter({hasText:orgName}).click();
  await goto(b,'/organizations');
  // The label is rendered before its two authenticated reads complete. Wait for the
  // expected recipient, not a label that can still lack the returned identifier.
  await b.locator('#identity').filter({hasText:users[1].ownerId}).waitFor();
  yes((await b.locator('#identity').textContent()).includes(users[1].ownerId),'invitation uses recipient own existing Account identity');
  const inv=group(a,'Invite an existing Account identity');
  await inv.getByLabel('Account identifier').fill(users[1].ownerId);await inv.getByLabel('Role',{exact:true}).selectOption('developer');
  await button(inv,'Create invitation').click();const code=await a.locator('#invitation-code input').inputValue();
  await goto(c,'/organizations');await denied(c,co,{action:'accept',token:code},'unrelated Account cannot claim invite');
  const accept=group(b,'Accept invitation');await accept.getByLabel('One-time invitation code').fill(code);await button(accept,'Accept').click();
  await b.getByRole('heading',{level:2,name:orgName,exact:true}).waitFor();await denied(b,co,{action:'accept',token:code},'single-use invitation cannot replay');
  yes((await admin.query('select role from studio_collab_private.memberships where org_id=$1 and subject_id=$2',[org,users[1].ownerId])).rows[0].role==='developer','accepted role persisted in PostgreSQL');
  if(personal){
   await goto(b,'/personal-projects#lang=en');await b.getByRole('heading',{name:'Your projects'}).waitFor();
   const ownList=await b.evaluate(async id=>{
    const ask=async data=>{const r=await fetch('/api/personal-projects',{method:'POST',headers:{'content-type':'application/json','x-studio-personal':document.querySelector('meta[name="studio-personal"]').content},body:JSON.stringify(data)});return {status:r.status,body:await r.json()};};
    return {mine:await ask({action:'list'}),other:await ask({action:'get',projectId:id})};
   },personalId);
   yes(ownList.mine.status===200&&ownList.mine.body.projects.length===0,'active company member cannot list founder private projects');
   yes(ownList.other.status===403||ownList.other.status===404,'active company member cannot open known private project');
  }
  if(betweenSteps)await betweenSteps();
  await goto(b,'/projects');await button(b,projectName).focus();await b.keyboard.press('Enter');
  const issue=group(b,'New issue');await issue.getByLabel('Title',{exact:true}).fill(subject);
  await issue.getByLabel('Description',{exact:true}).fill('Three-account isolated acceptance');
  await issue.getByLabel('Status',{exact:true}).selectOption('active');await issue.getByLabel('Assignee',{exact:true}).selectOption(users[1].ownerId);
  await button(issue,'Save').click();await b.locator('#issue h2').filter({hasText:subject}).waitFor();
  const issueId=(await admin.query('select id from studio_project_private.issues where project_id=$1 and title=$2',[pid,subject])).rows[0].id;
  yes((await post(a,proj,{action:'issue',orgId:org,projectId:pid,issueId,after:0})).data.issue.assignee===users[1].ownerId,'owner sees assignment saved by developer');
  await denied(c,proj,{action:'issue',orgId:org,projectId:pid,issueId,after:0},'unrelated Account cannot read shared task');
  let helpId;
  if(process.env.STUDIO_QA_TEAM_HELP==='1'){
   const title='Check Tajik build setup',body='The second build fails. I cleaned the cache and verified the lockfile. Can someone review the configuration?',reply='Use the SDK version in the cache key.';
   const ask=b.getByText('Ask for help',{exact:true});await ask.focus();await b.keyboard.press('Enter');
   const req=group(b,'Help request');
   const titleField=()=>group(b,'Help request').getByLabel('What are you stuck on?',{exact:true});
   const details=()=>group(b,'Help request').getByLabel('What happened, what have you tried, and what would help?',{exact:true});
   yes((await b.locator('#help-audience').textContent()).includes(orgName+' with access to '+projectName),'help form discloses actual restricted audience');
   await titleField().fill(title);await details().fill(body);
   const latest=await post(a,proj,{action:'board',orgId:org,projectId:pid,after:0,query:'',status:''});
   const concurrent=await post(a,proj,{action:'create_issue',orgId:org,projectId:pid,revision:latest.data.project.revision,title:'Owner updates board',body:'',status:'backlog',priority:'normal',assignee:null,milestoneId:null,labelIds:[]});
   yes(concurrent.status===200,'owner updates the same real project while member drafts a help request');
   await button(req,'Post to this project').click();
   await b.getByText(/Another member changed this project/).waitFor();
   yes((await admin.query('select 1 from studio_project_private.issues where org_id=$1 and project_id=$2 and title=$3',[org,pid,'[Help] '+title])).rowCount===0,'optimistic conflict did not write any help request');
   await button(b,'Refresh').click();await req.waitFor();
   yes(await titleField().inputValue()===title&&await details().inputValue()===body,'normal conflict-recovery refresh retains the draft without retyping');
   await b.locator('#language').selectOption('ru');await b.getByRole('group',{name:'Просьба о помощи',exact:true}).waitFor();
   await b.locator('#language').selectOption('en');await req.waitFor();
   yes(await titleField().inputValue()===title&&await details().inputValue()===body,'mobile language change retains the draft in the same project');
   await button(req,'Post to this project').focus();await b.keyboard.press('Enter');
   await b.locator('#issue .project-help-badge').waitFor();
   const saved=await admin.query('select id,author,body from studio_project_private.issues where org_id=$1 and project_id=$2 and title=$3',[org,pid,'[Help] '+title]);
   yes(saved.rowCount===1&&saved.rows[0].author===users[1].ownerId&&saved.rows[0].body===body,'help is saved once with the actual developer and original body');helpId=saved.rows[0].id;
   await goto(a,'/projects#lang=en');await button(a,projectName).click();
   await a.locator('.column article').filter({hasText:title}).getByRole('button').click();
   const comments=group(a,'Add comment');await comments.getByLabel('Comment',{exact:true}).fill(reply);
   await button(comments,'Post comment').click();await a.locator('#issue').getByText(reply,{exact:true}).waitFor();
   const edit=group(a,'Edit issue');await edit.getByLabel('Status',{exact:true}).selectOption('done');
   await button(edit,'Save').click();
   await a.waitForFunction(()=>document.querySelector('#status').textContent.toLowerCase().includes('up to date'));
   const resolved=await post(b,proj,{action:'issue',orgId:org,projectId:pid,issueId:helpId,after:0});
   yes(resolved.data.issue.status==='done'&&resolved.data.comments.some(row=>row.body===reply&&row.author===users[0].ownerId),'owner reply and resolution appear in the actual member record');
   await denied(c,proj,{action:'issue',orgId:org,projectId:pid,issueId:helpId,after:0},'unrelated member cannot read persisted help or reply');

   // Account switching in a different tab must never submit the old actor's
   // draft as the newly active, still otherwise authorized actor.
   await button(b,'Refresh').click();
   await b.waitForFunction(()=>document.querySelector('#status').textContent.toLowerCase().includes('up to date'));
   await b.getByText('Ask for help',{exact:true}).click();
   const accountDraft='Do not transfer this help draft';
   await titleField().fill(accountDraft);await details().fill('Only intended for the developer session.');
   const setActor=async token=>b.context().addCookies([{name:'__Host-studio-session',value:token,url:origin,secure:true,httpOnly:true,sameSite:'Lax'}]);
   await setActor(tokens[0]);
   try{
    const actualOwner=await post(b,proj,{action:'list',orgId:org});
    yes(actualOwner.status===200&&actualOwner.data.subjectId===users[0].ownerId,'rotated cookie really authenticates as the other eligible owner');
    await button(req,'Post to this project').click();await b.getByText(/Access denied/).waitFor();
    yes(await b.locator('.project-help').count()===0,'switching to another authorized actor clears stale draft after denial');
    yes((await admin.query('select 1 from studio_project_private.issues where org_id=$1 and project_id=$2 and title=$3',[org,pid,'[Help] '+accountDraft])).rowCount===0,'stale developer draft was not posted as owner');
   }finally{await setActor(tokens[1]);}

  }

  if(betweenSteps)await betweenSteps();
  await goto(a,'/discussions');await button(a,orgName).click();
  const form=group(a,'Create channel');await form.getByLabel('Unique namespace').fill('release-review');await form.getByLabel('Channel name').fill('Release review');await button(form,'Create').click();
  await group(a,'New message').waitFor();
  const ch=(await post(a,chat,{action:'channels',orgId:org})).data.channels.find(v=>v.slug==='release-review').id;
  await goto(b,'/discussions');await button(b,orgName).click();await b.getByRole('button',{name:/^Release review ·/}).click();
  const compose=group(b,'New message'),live=process.env.STUDIO_QA_EXPECT_LIVE_CHAT==='1';
  let receipt=null;const peerIds=new Set();
  // Observe the actual transport before sending. A peer may already have received
  // the automatic update before the sender has redrawn its own history.
  if(live)observeDiscussion=(context,cmd,status,data)=>{
   if(status!==200||cmd.channelId!==ch)return;
   if(context===b.context()&&cmd.action==='post'&&cmd.parentId===null&&cmd.body===message&&data.subjectId===users[1].ownerId)
    receipt=data.messageId;
   if(context===a.context()&&cmd.action==='messages'&&cmd.threadId===null&&data.channelId===ch&&data.subjectId===users[0].ownerId)
    for(const m of data.messages||[])if(m.author===users[1].ownerId&&m.body===message)peerIds.add(m.id);
  };
  try{
   await compose.getByLabel('Message text').fill(message);await button(compose,'Send message').click();
   await b.locator('#messages article pre').filter({hasText:message}).waitFor();
   if(live){
    assert.match(receipt,/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i);
    const row=p=>p.locator('#messages article[data-message-id="'+receipt+'"] pre').filter({hasText:message});
    assert.equal(await row(b).count(),1,'sender history matches the successful post receipt');
    await a.bringToFront();
    yes(await button(a,'Automatic chat updates').getAttribute('aria-pressed')==='true','new company channel enables automatic updates');
    // Idle automatic updates can take 20s before the next read plus up to 10s
    // for its bounded response. The focused discussion suite uses the same window.
    await row(a).waitFor({timeout:30000});
    yes(peerIds.has(receipt),'scoped automatic peer history and both screens agree with the original post receipt');
   }else{
    await button(a,'Refresh').click();await a.locator('#messages article pre').filter({hasText:message}).waitFor();
   }
  }finally{if(live)observeDiscussion=null}
  yes((await post(a,chat,{action:'messages',channelId:ch,cursor:0,threadId:null})).data.messages.some(v=>v.body===message&&v.author===users[1].ownerId),'owner receives persisted member message');
  await denied(c,chat,{action:'messages',channelId:ch,cursor:0,threadId:null},'unrelated Account cannot read discussion');
  // These are two valid ways for an open discussion to learn about removal.
  // Select the mode *before* revocation; a live poll may otherwise remove the
  // Refresh button between a successful removal and the next browser action.
  const liveRemoval=slim||process.env.STUDIO_QA_EXPECT_LIVE_CHAT==='1';
  const follow=button(b,'Automatic chat updates');
  if(!liveRemoval)await follow.click();
  yes(await follow.getAttribute('aria-pressed')===String(liveRemoval),'member selected the intended chat update mode before removal');
  if(betweenSteps)await betweenSteps();
  await goto(a,'/organizations');await a.locator('#organizations button').filter({hasText:orgName}).click();
  await a.locator('#organization > ul > li').filter({hasText:users[1].ownerId}).getByRole('button',{name:'Remove member',exact:true}).click();
  await a.waitForFunction(id=>!document.querySelector('#organization > ul')?.textContent.includes(id),users[1].ownerId);
  await denied(b,co,{action:'get',orgId:org},'former member cannot read org');
  await denied(b,proj,{action:'issue',orgId:org,projectId:pid,issueId,after:0},'former member cannot read task');
  if(helpId)await denied(b,proj,{action:'issue',orgId:org,projectId:pid,issueId:helpId,after:0},'former member cannot read their old private help history');
  await denied(b,chat,{action:'messages',channelId:ch,cursor:0,threadId:null},'former member cannot read discussion');
  if(liveRemoval){
   await b.bringToFront();
   await b.getByRole('heading',{name:'Discussion access changed',exact:true}).waitFor({timeout:35000});
   yes(await button(b,'Reopen discussions').isVisible()&&!await button(b,'Refresh').isVisible(),'live removal shows recovery without manual refresh');
  }else{
   await button(b,'Refresh').click();
   await b.getByRole('heading',{name:'Organizations',exact:true}).waitFor();
  }
  await b.waitForFunction(()=>document.querySelector('#messages').textContent==='');
  yes(!(await b.locator('#messages').textContent()).includes(message)&&await b.locator('#composer textarea').count()===0,'membership removal clears stale conversation and composer');
  const retained=(await post(a,proj,{action:'issue',orgId:org,projectId:pid,issueId,after:0})).data.issue;
  yes(retained.title===subject&&retained.assignee===users[1].ownerId,'membership revocation retains historical task');
  yes((await post(a,chat,{action:'messages',channelId:ch,cursor:0,threadId:null})).data.messages.some(m=>m.body===message),'membership revocation retains authorized history');
  if(guestEntry){
   await goto(a,'/');await a.waitForFunction(()=>document.documentElement.dataset.studioReady==='true');
   const restored=await a.evaluate(()=>Object.fromEntries(Object.entries(sessionStorage).filter(([,value])=>value.includes('Local vehicle draft only'))));
   yes(JSON.stringify(restored)===JSON.stringify(guestDraft),'private workspace use never transfers or rewrites the original guest draft');
   yes(!(await a.locator('body').textContent()).includes(projectName),'public editor never renders private project records');
  }
  yes(!external.length&&!errors.length,'no unexpected/offline private external attempts or browser errors');
  console.log('PASS '+checks+' cross-module company lifecycle checks; four Chromium contexts and actual PostgreSQL, no real persons or outbound network; '+guestAssets.length+' existing public asset attempts blocked');
 }catch(error){
  console.error('JOURNEY DIAGNOSTIC',JSON.stringify({checks,errors,external,guestAssets,traffic:traffic.slice(-24),pages:await Promise.all(contexts.flatMap(ctx=>ctx.pages()).map(async p=>({url:p.url(),title:await p.title(),status:await p.locator('[role=status]').allTextContents()})))}));
  throw error;
 }finally{await Promise.all(contexts.map(ctx=>ctx.close()));await browser.close()}
}
