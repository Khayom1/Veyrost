// Exact presentation modules with synthetic read-only responses: no DB, accounts, or outbound access.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {createProjectApp} from '../studio/project-app.mjs';
import {createDiscussionApp} from '../studio/discussion-app.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const base='https://studio.veyrost.com',id=x=>x.repeat(8)+'-'+x.repeat(4)+'-4'+x.repeat(3)+'-8'+x.repeat(3)+'-'+x.repeat(12);
const person=id('1'),now=Date.now(),fixture={ownerId:person,sessionId:id('2'),mfaAt:now,expiresAt:now+240000,aal:'aal2',anonymous:false,revoked:false};
const team={id:id('3'),name:'Ravzan Studio',slug:'ravzan-studio',role:'developer'};
const alternate={id:id('4'),name:'Atlas Studio',slug:'atlas-studio',role:'developer'};
const board={id:id('5'),name:'Ravzan build',orgId:team.id,description:'Synthetic project',archived:false,revision:1};
const channel={id:id('6'),name:'Welcome desk',orgId:team.id,slug:'welcome-desk',archived:false,writable:true,manage:false,unread:0,latestSeq:0};
const t={
 en:['Working…','Create or join a team from your Studio workspace to see shared projects here.','Ask a team manager to create the first shared project.','No tasks yet. Use New issue below to add the first one.','No tasks match this search or status.','Create or join a team from your Studio workspace to see its discussions here.','No channels are available to you in this company or team yet.','No messages yet. Send a message below to start the conversation.','No messages match this search.','No messages yet.','Messages'],
 tg:['Иҷро мешавад…','Дар фазои кории Studio даста созед ё ба даста ҳамроҳ шавед, то лоиҳаҳои муштаракро дар ин ҷо бинед.','Аз роҳбари даста хоҳиш кунед, ки лоиҳаи аввалини муштаракро созад.','Ҳанӯз вазифае нест. Бо «Масъалаи нав» вазифаи аввалро илова кунед.','Ягон вазифа ба ин ҷустуҷӯ ё ҳолат мувофиқ нест.','Дар фазои кории Studio даста созед ё ба даста ҳамроҳ шавед, то муҳокимаҳои онро дар ин ҷо бинед.','Дар ин ширкат ё даста ҳанӯз канали дастраси шумо нест.','Ҳанӯз паёме нест. Барои оғози суҳбат дар поён паём фиристед.','Ягон паём ба ин ҷустуҷӯ мувофиқ нест.','Ҳанӯз паёме нест.','Паёмҳо'],
 ru:['Выполняется…','Создайте команду или вступите в неё в рабочем пространстве Studio, чтобы увидеть здесь общие проекты.','Попросите руководителя команды создать первый общий проект.','Задач пока нет. Воспользуйтесь формой «Новая задача» ниже.','Нет задач, подходящих под этот поиск или статус.','Создайте команду или вступите в неё в рабочем пространстве Studio, чтобы увидеть здесь её обсуждения.','В этой компании или команде пока нет доступных вам каналов.','Сообщений пока нет. Отправьте сообщение ниже, чтобы начать обсуждение.','По этому запросу сообщений не найдено.','Сообщений пока нет.','Сообщения']
};
const capture=process.env.STUDIO_FIRST_USE_CAPTURE_DIR;
if(capture)await mkdir(capture,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.STUDIO_CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
const reports=[];
try{
 for(const [lang,x] of Object.entries(t)){
  if(process.env.STUDIO_FIRST_USE_LANG&&process.env.STUDIO_FIRST_USE_LANG!==lang)continue;
  const width=lang==='ru'?360:320;
  const ctx=await browser.newContext({locale:'en-US',viewport:{width,height:780},isMobile:true,hasTouch:true,serviceWorkers:'block'});
  const page=await ctx.newPage(),errors=[],traffic=[];
  page.setDefaultTimeout(16000);page.on('pageerror',e=>errors.push(e.message));
  let mode,gate,external=0;
  const orgs={async run(_,v){
   if(v.action==='list')return {subjectId:person,organizations:mode==='none'?[]:mode==='two'?[team,alternate]:[team]};
   if(v.action==='get')return {organization:team,members:[],teams:[]};
   throw Error('Unexpected workspace read');
  }};
  const options={enabled:true,verifyBrowserSession:async()=>fixture,admit:async()=>true};
  const tasks=createProjectApp({...options,store:{async run(_,v){
   if(v.action==='list')return {subjectId:person,orgId:v.orgId,role:'developer',projects:mode==='projectless'?[]:[board]};
   if(v.action==='board')return {subjectId:person,role:'developer',project:board,issues:[],labels:[],milestones:[],members:[],events:[]};
   throw Error('Unexpected Tasks read');
  }}});
  const chat=createDiscussionApp({...options,organizations:orgs,store:{async run(_,v){
   let payload;
   if(v.action==='channels')payload={channels:mode==='channelless'?[]:[{...channel,writable:mode!=='readonly',archived:mode==='readonly'}]};
   if(v.action==='blocks')payload={blocks:[]};
   if(v.action==='reports')payload={reports:[],nextCursor:0,more:false};
   if(v.action==='messages'||v.action==='search')payload={channelId:channel.id,messages:[],nextCursor:0,latestSeq:0};
   if(!payload)throw Error('Unexpected Discussions read');
   return {subjectId:person,...payload};
  }}});
  await ctx.route('**/*',async route=>{
   const q=route.request(),u=new URL(q.url()),body=q.postData(),v=body?JSON.parse(body):null;
   if(u.origin!==base){external++;return route.abort();}
   if(v)traffic.push([u.pathname,v.action]);
   if(gate&&u.pathname===gate.path&&v?.action===gate.action){const wait=gate.promise;gate=null;await wait;}
   const r=new Request(u,{method:q.method(),headers:await q.allHeaders(),...(body?{body}:{})});
   const out=u.pathname==='/api/collaboration'?Response.json(await orgs.run(fixture,v)):
    u.pathname.startsWith('/project')||u.pathname==='/api/projects'?await tasks(r):await chat(r);
   await route.fulfill({status:out.status,headers:Object.fromEntries(out.headers),body:Buffer.from(await out.arrayBuffer())});
  });
  const focus=()=>page.evaluate(()=>document.activeElement?.id);
  const shown=text=>page.getByText(text,{exact:true}).count();
  const pick=async target=>{await target.focus();await page.keyboard.press('Enter');};
  const complete=()=>page.waitForFunction(()=>!document.querySelector('#refresh')?.disabled&&document.querySelector('#status')?.textContent);
  const go=(path,state)=>{mode=state;const dest=base+path+'#lang='+lang;return page.url()===dest?page.reload():page.goto(dest);};
  const report={lang,width,states:[],focus:{},fits:[]};
  const shot=async stem=>{
   report.fits.push(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   if(capture)await page.screenshot({path:join(capture,lang+'-'+stem+'.png'),animations:'disabled'});
  };
  const opening=async(path,api,action,noTeam)=>{
   let release;const promise=new Promise(resolve=>{release=resolve;});
   gate={path:api,action,promise};
   try{await go(path,'none');await page.getByText(x[0],{exact:true}).waitFor();
    assert.equal(await page.locator('#status').getAttribute('role'),'status');
    assert.equal(await shown(noTeam),0,'empty-state guidance must wait for the first successful read');
   }finally{release();}
   await complete();
  };
  const orgButton=()=>page.getByRole('button',{name:team.name,exact:true});
  const channelButton=()=>page.getByRole('button',{name:/^Welcome desk ·/});
  try{
   await opening('/projects','/api/collaboration','list',x[1]);report.states.push(await shown(x[1]));await shot('01-not-on-a-team');
   await go('/projects','projectless');await complete();report.states.push(await shown(x[2]));await shot('02-no-projects');
   await go('/projects','two');await complete();const selector=page.locator('#organization-select');
   await selector.focus();await selector.selectOption(team.id);await complete();report.focus.company=await focus();
   await pick(page.getByRole('button',{name:board.name,exact:true}));await complete();report.focus.project=await focus();
   report.states.push(await shown(x[3]));await shot('03-no-tasks');
   await page.locator('#project input[name=query]').fill('synthetic query');
   await page.locator('#project input[name=query]').press('Enter');await complete();
   report.states.push(await shown(x[4]));report.oldTasksHintDuringSearch=await shown(x[3]);
   await opening('/discussions','/api/discussions','organizations',x[5]);report.states.push(await shown(x[5]));await shot('04-no-discussion-teams');
   await go('/discussions','channelless');await complete();await pick(orgButton());await complete();
   report.focus.channels=await focus();report.states.push(await shown(x[6]));await shot('05-no-channels');
   await go('/discussions','open');await complete();await pick(orgButton());await complete();await pick(channelButton());await complete();
   report.focus.channel=await focus();report.focusOutsideFeed=await page.locator('#messages').evaluate(el=>!el.contains(document.activeElement));
   report.label=await page.locator('#messages').getAttribute('aria-label');report.states.push(await shown(x[7]));await shot('06-no-messages');
   await page.locator('#search input[name=query]').fill('synthetic query');
   await page.locator('#search input[name=query]').press('Enter');await complete();
   report.states.push(await shown(x[8]));report.oldChatHintDuringSearch=await shown(x[7]);
   await go('/discussions','readonly');await complete();await pick(orgButton());await complete();await pick(channelButton());await complete();
   report.states.push(await shown(x[9]));report.readOnlyPrompt=await shown(x[7]);
   assert.deepEqual(errors,[]);assert.equal(external,0);assert.ok(report.fits.every(Boolean),'no horizontal overflow');
   assert.ok(traffic.every(([,a])=>['list','board','organization','organizations','channels','blocks','messages','reports','search'].includes(a)),'UI fixture issued no writes');
   reports.push(report);
  }catch(error){console.error(JSON.stringify({report,status:await page.locator('#status').allTextContents(),traffic:traffic.slice(-8),errors}));throw error;}
  finally{await ctx.close();}
 }
 console.log(JSON.stringify({synthetic:true,reports},null,2));
 if(process.env.STUDIO_QA_REQUIRE_FIRST_USE==='1')for(const report of reports){
  assert.deepEqual(report.states,[1,1,1,1,1,1,1,1,1],report.lang+' state guidance');
  assert.deepEqual(report.focus,{company:'organization-select',project:'project-heading',channels:'discussion-channels-title',channel:'discussion-channel-title'});
  assert.ok(report.focusOutsideFeed,'focused heading must not inhibit background feed updates');
  assert.equal(report.label,t[report.lang][10],'translated accessible feed name');
  assert.deepEqual([report.oldTasksHintDuringSearch,report.oldChatHintDuringSearch,report.readOnlyPrompt],[0,0,0]);
 }
}finally{await browser.close();}
