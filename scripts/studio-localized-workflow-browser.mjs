// UI-only coverage for normal product flows using synthetic responses. No live data or authentication.
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const module=n=>import(pathToFileURL(resolve(process.env.STUDIO_UI_SOURCE||process.cwd(),'studio',n)));
const [{workspaceOnboardingPage},{personalProjectsHtml,personalProjectsCss,personalProjectsClient},{createProjectApp},{createDiscussionApp}]=await Promise.all([
 module('workspace-onboarding.mjs'),module('personal-projects-ui.mjs'),module('project-app.mjs'),module('discussion-app.mjs')
]);
const url='https://studio.veyrost.com',uid=n=>n.repeat(8)+'-'+n.repeat(4)+'-4'+n.repeat(3)+'-8'+n.repeat(3)+'-'+n.repeat(12);
const now=Date.now(),person=uid('1'),fixture={ownerId:person,sessionId:uid('2'),aal:'aal2',mfaAt:now,expiresAt:now+240000,anonymous:false,revoked:false};
const org={id:uid('3'),slug:'ravzan-sample',name:'Ravzan Studio',role:'developer',description:''};
const project={id:uid('4'),orgId:org.id,name:'Ravzan build',description:'Project for ordinary UI checks',archived:false,revision:1};
const channel={id:uid('5'),name:'Welcome',slug:'welcome',archived:false,writable:true,manage:false,unread:0,latestSeq:0};
const words={
 en:['For my own work','Open personal projects','You don’t have any personal projects yet.','Loading…','Project name','Create private project','Task name','Add task','Open projects and tasks','Team discussions','New issue','Title','Save','Message text','Send message','Working…','Could not confirm the operation. Refresh before retrying.','Up to date.','Saved and up to date.'],
 tg:['Барои кори худам','Кушодани лоиҳаҳои шахсӣ','Ҳанӯз лоиҳаи шахсӣ надоред.','Дар ҳоли боргирӣ…','Номи лоиҳа','Сохтани лоиҳаи хусусӣ','Номи вазифа','Иловаи вазифа','Кушодани лоиҳаҳо ва вазифаҳо','Гуфтугӯҳои даста','Масъалаи нав','Сарлавҳа','Захира кардан','Матни паём','Фиристодани паём','Иҷро мешавад…','Амал тасдиқ нашуд. Пеш аз такрор нав кунед.','Нав карда шуд.','Захира ва нав карда шуд.'],
 ru:['Для личной работы','Открыть личные проекты','У вас пока нет личных проектов.','Загрузка…','Название проекта','Создать частный проект','Название задачи','Добавить задачу','Открыть проекты и задачи','Обсуждения команды','Новая задача','Заголовок','Сохранить','Текст сообщения','Отправить сообщение','Выполняется…','Не удалось подтвердить операцию. Обновите перед повтором.','Обновлено.','Сохранено и обновлено.']
};
const unavailable=()=>Object.assign(new Error('Temporary fixture response'),{code:'UNAVAILABLE'});
const captureAt=process.env.STUDIO_UI_CAPTURE_DIR;
if(captureAt)await mkdir(captureAt,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.STUDIO_CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
const results=[];
try{
 for(const [locale,x] of Object.entries(words)){
  const width=locale==='ru'?360:320;
  const context=await browser.newContext({locale:'en-US',viewport:{width,height:780},isMobile:true,hasTouch:true,serviceWorkers:'block'});
  const p=await context.newPage();p.setDefaultTimeout(10000);
  let personal,issue,firstList=true,failBoard=false,unexpected=0;
  const posts=[],writes=[],errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  const organizations={async run(_identity,v){
   if(v.action==='list')return {subjectId:person,organizations:[org]};
   if(v.action==='get')return {subjectId:person,organization:org,members:[],teams:[]};
   throw unavailable();
  }};
  const config={enabled:true,admit:async()=>true,verifyBrowserSession:async()=>fixture};
  const projectApp=createProjectApp({...config,store:{async run(_identity,v){
   if(v.action==='list')return {subjectId:person,orgId:org.id,role:org.role,projects:[project]};
   if(v.action==='board'){
    if(failBoard){failBoard=false;await delay(380);throw unavailable();}
    return {subjectId:person,role:org.role,project,issues:issue?[issue]:[],labels:[],milestones:[],members:[],events:[]};
   }
   if(v.action==='create_issue'){writes.push(v.title);issue={...v,id:uid('6'),number:1,revision:1,author:person};return {issueId:issue.id};}
   if(v.action==='issue')return {subjectId:person,issue,comments:[]};
   throw unavailable();
  }}});
  const discussion=createDiscussionApp({...config,organizations,store:{async run(_identity,v){
   let data;
   if(v.action==='channels')data={channels:[{...channel,latestSeq:posts.length}]};
   if(v.action==='blocks')data={blocks:[]};
   if(v.action==='reports')data={reports:[],nextCursor:0,more:false};
   if(v.action==='messages')data={messages:posts,nextCursor:posts.length,latestSeq:posts.length};
   if(v.action==='post'){posts.push({id:uid('7'),author:person,seq:1,at:now,body:v.body,parentId:null,deleted:false,editable:false,removable:false});data={messageId:uid('7')};}
   if(!data)throw unavailable();
   return {subjectId:person,...data};
  }}});
  async function own(v){
   if(v.action==='list'){if(firstList){firstList=false;await delay(650);}return {projects:[]};}
   if(v.action==='create'){personal={id:v.projectId,name:v.name,description:v.description,revision:1,tasks:[]};return {project:personal};}
   if(v.action==='get')return {project:personal};
   if(v.action==='addTask'){personal.tasks.push({id:v.taskId,title:v.title,done:false,revision:1});return {project:personal};}
   throw unavailable();
  }
  const content=(body,type)=>new Response(body,{headers:{'content-type':type+'; charset=utf-8'}});
  await context.route('**/*',async route=>{
   const q=route.request(),u=new URL(q.url());
   if(u.origin!==url){unexpected++;return route.abort();}
   const body=q.postData(),v=body?JSON.parse(body):null;
   const req=new Request(u,{method:q.method(),headers:await q.allHeaders(),...(body?{body}:{})});
   const path=u.pathname;
   let r;
   if(path.startsWith('/workspace-start'))r=workspaceOnboardingPage(req,{binding:'b'.repeat(64),nativeGit:false,personalProjects:true,teamLocale:true});
   else if(path==='/api/profile')r=Response.json({profile:{displayName:'QA Persona',username:'qa-persona',published:false}});
   else if(path==='/api/collaboration')r=Response.json(await organizations.run(fixture,v));
   else if(path==='/api/personal-projects')r=Response.json(await own(v));
   else if(path==='/personal-projects')r=content(personalProjectsHtml('a'.repeat(64)),'text/html');
   else if(path==='/personal-projects.js')r=content('('+personalProjectsClient.toString()+')();','text/javascript');
   else if(path==='/personal-projects.css')r=content(personalProjectsCss,'text/css');
   else if(path.startsWith('/project')||path==='/api/projects')r=await projectApp(req);
   else r=await discussion(req);
   await route.fulfill({status:r.status,headers:Object.fromEntries(r.headers),body:Buffer.from(await r.arrayBuffer())});
  });
  const report={locale,width,checks:0,projectStatus:{},fits:[]};
  const verify=(a,b,what)=>{assert.deepEqual(a,b,locale+' '+what);report.checks++;};
  const goto=path=>p.goto(url+path+'#lang='+locale);
  const enter=async target=>{await target.focus();await p.keyboard.press('Enter');};
  const named=(role,name)=>p.getByRole(role,{name,exact:true});
  const txt=name=>p.getByText(name,{exact:true});
  const status=()=>p.locator('#status').textContent();
  const active=()=>p.evaluate(()=>document.activeElement?.id);
  const take=async stage=>{report.fits.push(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));if(captureAt)await p.screenshot({path:join(captureAt,locale+'-'+stage+'.png')});};
  try{
   await goto('/workspace-start');const ownChoice=p.locator('button.choice').first().filter({hasText:x[0]});await ownChoice.waitFor();
   verify(await p.locator('html').getAttribute('lang'),locale,'locale');await take('01-onboarding');
   await enter(ownChoice);await named('link',x[1]).waitFor();
   verify(await p.evaluate(()=>document.activeElement?.tagName),'H1','personal choice moves focus');
   await enter(named('link',x[1]));await txt(x[3]).waitFor();
   verify(await p.locator('#status').getAttribute('role'),'status','localized loading announced');
   await txt(x[2]).waitFor();await take('02-personal-empty');
   await p.getByLabel(x[4],{exact:true}).fill('Notebook '+locale);
   await enter(named('button',x[5]));await p.locator('#project-title').filter({hasText:'Notebook '+locale}).waitFor();
   verify(await active(),'project-title','new personal project focuses its heading');
   await p.getByLabel(x[6],{exact:true}).fill('First private task');await enter(named('button',x[7]));
   await named('checkbox','First private task').waitFor();verify(await active(),'entry-taskMemo','ready for another task');
   await goto('/workspace-start');const row=p.locator('.scope-row').filter({hasText:org.name});
   await p.waitForFunction(()=>document.querySelector('.scope-row')||document.querySelector('#switch-workspace'));
   if(!await row.count())await enter(p.locator('#switch-workspace'));
   await row.waitFor();await take('03-switch-workspace');await enter(row);
   const projects=named('link',x[8]),chat=named('link',x[9]);await projects.waitFor();const chatHref=await chat.getAttribute('href');
   verify(await p.evaluate(()=>document.activeElement?.tagName),'H1','company choice moves focus');
   await enter(projects);
   const selector=p.locator('#organization-select');await selector.waitFor();
   report.projectsSelectedCompany=await selector.inputValue()===org.id;
   if(!report.projectsSelectedCompany)await selector.selectOption(org.id);
   const pick=named('button',project.name);await pick.waitFor();
   report.projectStatus.list=await status();verify(writes.length,0,'reading never saves');
   await enter(pick);await p.locator('#project-heading').waitFor();
   verify(await active(),'project-heading','keyboard focuses the shared project heading');
   report.projectStatus.board=await status();await take('04-shared-board');
   failBoard=true;await p.locator('#refresh').click();await txt(x[15]).waitFor();await txt(x[16]).waitFor();
   report.projectStatus.error=await status();
   const normal=named('group',x[10]);await normal.getByLabel(x[11],{exact:true}).fill('First shared task');
   await enter(normal.getByRole('button',{name:x[12],exact:true}));
   await p.locator('#issue-heading').filter({hasText:'First shared task'}).waitFor();await txt(x[18]).waitFor();
   verify(writes,['First shared task'],'shared task written once');report.projectStatus.write=await status();report.taskFocus=await active();await take('05-first-shared-task');
   await p.goto(url+chatHref);await enter(named('button',org.name));
   await enter(p.getByRole('button',{name:/^Welcome · /}));await p.getByLabel(x[13],{exact:true}).waitFor();
   report.chatEmpty=await p.locator('#messages').textContent();report.chatAreaLabel=await p.locator('#messages').getAttribute('aria-label');await p.locator('#messages').scrollIntoViewIfNeeded();await take('06-chat-empty');
   await p.getByLabel(x[13],{exact:true}).fill('First team message');await enter(named('button',x[14]));
   await p.locator('#messages pre').filter({hasText:'First team message'}).waitFor();
   verify(posts.length,1,'keyboard sends one team message');await take('07-chat-message');
   verify(unexpected,0,'offline only');verify(errors,[],'no page errors');verify(report.fits.every(Boolean),true,'all views fit');
   results.push(report);
  }catch(error){console.error(JSON.stringify({report,errors,status:await p.locator('#status').allTextContents(),h1:await p.getByRole('heading',{level:1}).allTextContents()}));throw error;}
  finally{await context.close();}
 }
 console.log(JSON.stringify({fixture:'synthetic',results},null,2));
 if(process.env.STUDIO_UI_REQUIRE_TRUTHFUL_STATUS==='1'){
  assert.ok(results.every(r=>r.projectStatus.list===words[r.locale][17]&&r.projectStatus.board===words[r.locale][17]),'read must not claim a save');
  assert.ok(results.every(r=>r.taskFocus==='issue-heading'),'first task save returns focus to the newly displayed issue');
 }
}finally{await browser.close();}
