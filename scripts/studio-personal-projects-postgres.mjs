import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {userInfo} from 'node:os';
import {randomBytes,randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {buildStandalonePlan} from './studio-standalone-postgres-plan.mjs';
import {createPersonalProjectsBackend} from '../studio/personal-projects-app.mjs';
import {workspaceOnboardingPage} from '../studio/workspace-onboarding.mjs';
const require=createRequire(import.meta.url),{Pool}=require('pg'),{chromium}=require('playwright');
const [root,port]=process.argv.slice(2);
assert.match(root,/^\/tmp\/studio-personal-pg\.[A-Za-z0-9]{8}$/);assert.match(port,/^\d{4,5}$/);
const ca=readFileSync(root+'/data/server.crt','utf8'),origin='https://studio.veyrost.com';
const base={host:'127.0.0.1',port:Number(port),ssl:{ca,rejectUnauthorized:true,servername:'localhost'},enableChannelBinding:true,max:1};
const adminConfig={...base,user:userInfo().username,password:readFileSync(root+'/admin','utf8').trim()};
const bootstrap=new Pool({...adminConfig,database:'postgres'});
try{
 assert.equal((await bootstrap.query("select current_setting('cluster_name') name")).rows[0].name,'studio-personal-fixture');
 await bootstrap.query('create database veyrost_studio');
}finally{await bootstrap.end();}
const db=new Pool({...adminConfig,database:'veyrost_studio'});
let pool,browser;
let checks=0;
const same=(actual,wanted,reason)=>{assert.deepEqual(actual,wanted,reason);checks++;};
const applies=async name=>db.query(readFileSync('studio/'+name+'.sql','utf8'));
const href=path=>origin+path;
try{
 await db.query(buildStandalonePlan('veyrost_studio'));
 await applies('collaboration-schema');
 await applies('personal-projects-schema');
 const password=randomBytes(32).toString('hex');
 await db.query("alter role studio_collab_runtime_backend login password '"+password+"'");
 const config={...base,database:'veyrost_studio',user:'studio_collab_runtime_backend',password,
  max:2,connectionTimeoutMillis:5000,statement_timeout:5000,query_timeout:6500,options:'-c search_path=pg_catalog'};
 pool=new Pool(config);
 const make=()=>({ownerId:randomUUID(),sessionId:randomUUID(),mfaAt:Date.now(),expiresAt:Date.now()+240000,aal:'aal2',anonymous:false,revoked:false});
 const users=[make(),make()],tokens=users.map(()=>randomBytes(32).toString('base64url'));
 const issuer='https://personal-test.invalid/auth/v1',active=new Set(users.map(i=>i.sessionId));
 await db.query('insert into studio_identity_private.authority(issuer) values($1)',[issuer]);
 for(const u of users)await db.query('insert into studio_identity_private.subjects(id,issuer) values($1,$2)',[u.ownerId,issuer]);
 const uid=h=>tokens.indexOf(/^__Host-studio-session=([A-Za-z0-9_-]{43})$/.exec(h||'')?.[1]);
 let admitted=true,revocationRace=null,liveCalls=0;
 const gateway={
  async verifyBrowserSession(cookie){const user=users[uid(cookie)];return user&&active.has(user.sessionId)?user:null;},
  async verifyLiveSession(c,i){
   if(!active.has(i.sessionId))return false;
   if(i.sessionId===revocationRace&&++liveCalls===2){active.delete(i.sessionId);return false;}
   return (await c.query("select current_setting('studio_repo.owner_id',true)=$1 and current_setting('studio_collab.session_id',true)=$2 bound",
    [i.ownerId,i.sessionId])).rows[0].bound===true;
  }
 };
 const fixture={enabled:true,pool,gateway,admit:async(_req,scope)=>{same(scope.scope,'private-personal-projects','private admission scope');return admitted;},origin};
 const backend=createPersonalProjectsBackend(fixture);
 const cookie=i=>'__Host-studio-session='+tokens[i];
 const checkShell=async i=>{
  const r=await backend.fetch(new Request(href('/personal-projects'),{headers:{cookie:cookie(i)}}));
  same(r.status,200,'signed private page');same(r.headers.get('cache-control'),'private, no-store','no private cache');
  const shell=await r.text();const proof=/<meta name="studio-personal" content="([0-9a-f]{64})">/.exec(shell)?.[1];assert.ok(proof);return proof;
 };
 const proofs=[await checkShell(0),await checkShell(1)];assert.notEqual(...proofs);
 const raw=(i,value,over={})=>backend.fetch(new Request(href('/api/personal-projects'),{method:'POST',
  headers:{'content-type':'application/json',origin, ...(i===null?{}:{cookie:cookie(i),'x-studio-personal':proofs[i]}),...over},body:JSON.stringify(value)}));
 async function rpc(i,value,expected=200,over={}){
  const r=await raw(i,value,over);same(r.status,expected,value.action+' => '+expected);
  return await r.json();
 }
 same((await createPersonalProjectsBackend().fetch(new Request(href('/personal-projects')))).status,404,'default gate off');
 same((await backend.fetch(new Request(href('/personal-projects')))).status,401,'guest shell');
 same((await backend.fetch(new Request(href('/personal-projects?user=foo')))).status,404,'queries refused');
 same((await backend.fetch(new Request(href('/personal-projects/x')))).status,404,'unknown path');
 same((await backend.fetch(new Request(href('/api/personal-projects')))).status,403,'no GET API');
 await rpc(null,{action:'list'},401);
 await rpc(0,{action:'list'},403,{origin:'https://invalid.example'});
 await rpc(0,{action:'list'},403,{'sec-fetch-site':'cross-site'});
 await rpc(0,{action:'list'},403,{authorization:'Bearer fixture'});
 await rpc(1,{action:'list'},403,{'x-studio-personal':proofs[0]});
 await rpc(0,{action:'list'},400,{'content-encoding':'gzip'});
 await rpc(0,{action:'list'},400,{'content-type':'text/plain'});
 await rpc(0,{action:'list',ownerId:users[1].ownerId},400);
 admitted=false;await rpc(0,{action:'list'},429);admitted=true;
 same(await rpc(0,{action:'list'}),{projects:[]},'A starts empty');
 same(await rpc(1,{action:'list'}),{projects:[]},'B starts empty');
 const projectId=randomUUID(),taskId=randomUUID(),project={action:'create',projectId,name:'Лоиҳаи маҳрамона ҒӢҚӮҲҶ',description:'Ин маълумот хусусӣ аст'};
 const written=await Promise.all([rpc(0,project),rpc(0,project)]);
 same(written[0],written[1],'concurrent exact create idempotent');
 same(written[0].project.revision,1,'initial revision');
 same((await rpc(0,{action:'list'})).projects.length,1,'single created project');
 same(await rpc(1,{action:'list'}),{projects:[]},'B cannot list A');
 const forbidden={action:'get',projectId};
 const foreign=await rpc(1,forbidden,403),missing=await rpc(1,{action:'get',projectId:randomUUID()},403);
 same(foreign,missing,'foreign and nonexistent respond equivalently');
 await rpc(1,{action:'update',projectId,revision:1,name:'Intruder rename',description:''},403);
 const added={action:'addTask',projectId,taskId,title:'Private first task'};
 await rpc(1,added,403);
 const a=await rpc(0,added);same(a.project.tasks.length,1,'added private task');
 same(await rpc(0,added),a,'exact task retry idempotent');
 await rpc(0,{...added,title:'Changed duplicate'},409);
 await rpc(1,{action:'setTask',projectId,taskId,revision:1,done:true},403);
 same((await rpc(0,{action:'setTask',projectId,taskId,revision:1,done:true})).project.tasks[0].done,true,'stored done');
 await rpc(0,{action:'setTask',projectId,taskId,revision:1,done:false},409);
 await rpc(0,{action:'update',projectId,revision:1,name:'Updated title',description:'Updated private notes'});
 await rpc(0,{action:'update',projectId,revision:1,name:'Stale title',description:''},409);
 const sameIdB=await rpc(1,{...project,name:'Independent B',description:''});
 same(sameIdB.project.tasks,[],'identical request ID in separate tenant reveals nothing');
 same((await rpc(0,forbidden)).project.name,'Updated title','B cannot overwrite A');
 await rpc(0,{...project,subjectId:users[1].ownerId},400);
 const result=await db.query("select (select count(*)::int from studio_collab_private.organizations) as orgs,(select count(*)::int from studio_collab_private.memberships) as members,(select count(*)::int from pg_class where relnamespace = 'studio_personal_private'::regnamespace and relkind='r' and relrowsecurity and relforcerowsecurity) as rls");
 same(result.rows[0],{orgs:0,members:0,rls:3},'no organization/membership side effects; forced RLS');
 const owner=db;await owner.query('begin');
 try{
  await owner.query('set local role studio_collab_owner');
  await owner.query("select set_config('studio_collab.subject_id',$1,true)",[users[1].ownerId]);
  same((await owner.query("select name from studio_personal_private.projects order by name")).rows,[{name:'Independent B'}],'DB policy itself isolates B');
  same((await owner.query("select title from studio_personal_private.tasks")).rows,[],'DB policy itself isolates tasks');
 }finally{await owner.query('rollback');}
 const c=await pool.connect();
 try{
  await c.query('begin');
  await c.query('set local role studio_collab_runtime');
  await assert.rejects(()=>c.query('select * from studio_personal_private.projects'),{code:'42501'});checks++;
  await c.query('rollback');
  await assert.rejects(()=>c.query("select studio_personal_private.command('list','{}')"),{code:'42501'});checks++;
 }finally{c.release();}
 await db.query('grant select on studio_personal_private.projects to studio_collab_runtime');
 try{await rpc(0,{action:'list'},403);}finally{await db.query('revoke select on studio_personal_private.projects from studio_collab_runtime');}
 revocationRace=users[0].sessionId;
 await rpc(0,{action:'addTask',projectId,taskId:randomUUID(),title:'Revoked in flight'},403);
 revocationRace=null;active.add(users[0].sessionId);
 same((await rpc(0,forbidden)).project.tasks.map(t=>t.title),['Private first task'],'revoked in-flight write rolled back');
 same((await db.query('select projects,tasks from studio_personal_private.budget')).rows[0],{projects:2,tasks:1},'budget rollback and idempotency');
 console.log('PASS PostgreSQL/API: '+checks+' assertions including two-person isolation and rollback');

 browser=await chromium.launch({headless:true,executablePath:process.env.STUDIO_CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 const ctx=await browser.newContext({viewport:{width:320,height:720},hasTouch:true,isMobile:true,locale:'en'});
 let browserActor=0;
 await ctx.route('https://studio.veyrost.com/**',async route=>{
  const q=route.request(),u=new URL(q.url()),body=q.postDataBuffer(),h={...await q.allHeaders(),cookie:cookie(browserActor)};
  const request=new Request(origin+u.pathname+u.search,{method:q.method(),headers:h,...(body?{body}:{})});
  let res;
  if(['/workspace-start','/workspace-start.js','/workspace-start.css'].includes(u.pathname)){
   res=workspaceOnboardingPage(request,{binding:'a'.repeat(64),nativeGit:false,personalProjects:true,teamLocale:true});
  }else if(u.pathname==='/api/profile'){
   res=Response.json({profile:null});
  }else res=await backend.fetch(request);
  await route.fulfill({status:res.status,headers:Object.fromEntries(res.headers),body:Buffer.from(await res.arrayBuffer())});
 });
 const page=await ctx.newPage();
 const wait=(l,t)=>l.filter({hasText:t}).waitFor();
 await page.goto(href('/workspace-start#lang=tg'));
 await page.getByRole('button',{name:/Барои кори худам/}).click();
 same(await page.getByRole('link',{name:'Кушодани лоиҳаҳои шахсӣ'}).getAttribute('href'),'/personal-projects#lang=tg','personal shortcut works before profile');
 await page.getByRole('link',{name:'Кушодани лоиҳаҳои шахсӣ'}).click();
 await page.getByRole('heading',{name:'Лоиҳаҳои шумо'}).waitFor();
 same(await page.locator('html').getAttribute('lang'),'tg','fragment locale retained');
 await page.getByLabel('Номи лоиҳа',{exact:true}).fill('Барномаи Сомон ҒӢҚӮҲҶ');
 await page.getByLabel('Тавсифи кӯтоҳ (ихтиёрӣ)',{exact:true}).fill('Санҷиши телефони хурд');
 await page.getByRole('button',{name:'Сохтани лоиҳаи хусусӣ'}).click();
 await wait(page.locator('#project-title'),'Барномаи Сомон');
 await page.getByLabel('Номи вазифа',{exact:true}).fill('Санҷидани лоиҳа');
 await page.getByRole('button',{name:'Иловаи вазифа'}).click();
 await page.getByRole('checkbox',{name:'Санҷидани лоиҳа'}).check();
 await wait(page.locator('.list-button[aria-current=true]'),'1 / 1');
 same(await page.locator('main').evaluate(el=>el.scrollWidth<=window.innerWidth),true,'320px no horizontal clipping');
 const axe=await page.evaluate(require('axe-core').source+';axe.run(document,{runOnly:{type:"tag",values:["wcag2a","wcag2aa","wcag21a","wcag21aa"]}})');
 same(axe.violations.map(v=>v.id),[],'axe WCAG level A/AA scan');
 await page.getByRole('combobox',{name:'Забон'}).selectOption('ru');
 await page.getByRole('button',{name:'Изменить сведения о проекте'}).click();
 await page.getByLabel('Название проекта',{exact:true}).last().fill('Приложение Сомон');
 // Chromium headless has no OS app switcher. Drive only visibility; the entry
 // page, reads, revision and later explicit save use the actual PG-backed app.
 const visibility=state=>page.evaluate(state=>{
  Object.defineProperty(document,'visibilityState',{configurable:true,value:state});
  document.dispatchEvent(new Event('visibilitychange'));
 },state);
 const settled=()=>page.waitForFunction(()=>document.querySelector('#contents').getAttribute('aria-busy')==='false');
 const savedName='Барномаи Сомон ҒӢҚӮҲҶ',saveLabel='Сохранить изменения';
 const second=(await rpc(0,{action:'list'})).projects.find(x=>x.name===savedName).id;
 await page.locator('#entry-editDescription').fill('Локальный черновик, не сохранён');
 await visibility('hidden');same(await page.locator('#contents').innerText(),'','hidden editor removed');
 await visibility('visible');await settled();
 same(await page.getByRole('button',{name:saveLabel}).count(),1,'unchanged owner project reopens its unsaved detail editor');
 same(await page.locator('#entry-editName').inputValue(),'Приложение Сомон','draft name survives temporary hide');
 same(await page.locator('#entry-editDescription').inputValue(),'Локальный черновик, не сохранён','draft description survives temporary hide');
 same((await rpc(0,{action:'get',projectId:second})).project.name,savedName,'returning to app does not write the draft');
 const persisted=await page.evaluate(()=>[...Object.values(sessionStorage),...Object.values(localStorage)].join(' '));
 same(persisted.includes('Локальный черновик'),false,'draft is not saved to browser storage');
 await page.getByRole('button',{name:saveLabel}).click();
 await wait(page.locator('#project-title'),'Приложение Сомон');
 await page.goto(href('/personal-projects#lang=en'));
 await page.getByRole('button',{name:/Приложение Сомон/}).click();
 same(await page.getByRole('checkbox',{name:'Санҷидани лоиҳа'}).isChecked(),true,'stored checkbox survives navigation');
 same(await page.locator('html').getAttribute('lang'),'en','explicit fragment beats previous language');
 await page.getByRole('button',{name:'Edit project details'}).click();
 await page.locator('#entry-editName').fill('Unsaved older name');await visibility('hidden');
 const rev=(await rpc(0,{action:'get',projectId:second})).project.revision;
 await rpc(0,{action:'update',projectId:second,revision:rev,name:'Приложение Сомон',description:'Newer confirmed edit'});
 await visibility('visible');await settled();
 same(await page.locator('#entry-editName').count(),0,'a concurrently updated revision does not reopen the old editor');
 same(await page.locator('#status').textContent(),'This project changed while you were away. The latest details are shown; your draft was not saved.','a changed revision explains the discarded draft');
 await page.getByText('Newer confirmed edit',{exact:true}).waitFor();
 await page.getByRole('button',{name:'Edit project details'}).click();
 same(await page.locator('#entry-editName').inputValue(),'Приложение Сомон','fresh edit starts from confirmed version');
 await page.locator('#entry-editName').fill('Cancelled draft');
 await page.getByRole('button',{name:'Cancel',exact:true}).click();await visibility('hidden');await visibility('visible');await settled();
 same(await page.locator('#entry-editName').count(),0,'explicit cancel is not reopened');
 await page.getByRole('button',{name:'Edit project details'}).click();
 await page.locator('#entry-editName').fill('Only the selected project');
 await page.getByRole('button',{name:/Updated title/}).click();await settled();
 await page.getByRole('button',{name:'Edit project details'}).click();
 same(await page.locator('#entry-editName').inputValue(),'Updated title','selecting a different project starts its own editor');
 await page.locator('#entry-editName').fill('Page-local draft');await page.reload();
 await page.getByRole('button',{name:/Updated title/}).click();await page.getByRole('button',{name:'Edit project details'}).click();
 same(await page.locator('#entry-editName').inputValue(),'Updated title','full page reload does not retain the draft');
 await page.getByRole('button',{name:'Cancel',exact:true}).click();
 await page.getByRole('button',{name:/Приложение Сомон/}).click();await settled();
 browserActor=1;
 await page.getByRole('button',{name:'Refresh projects'}).click();
 await page.getByText(/Your account changed/).waitFor();
 same(await page.getByText('Приложение Сомон',{exact:true}).count(),0,'old account removed from document');
 same(await page.getByText('Independent B',{exact:true}).count(),0,'stale page does not reveal new account');
 await page.reload();await page.getByRole('button',{name:/Independent B/}).waitFor();
 same(await page.getByText('Приложение Сомон',{exact:true}).count(),0,'new browser account sees only its own project');
 await page.getByRole('button',{name:/Independent B/}).click();
 await page.getByRole('button',{name:'Edit project details'}).click();
 await page.locator('#entry-editDescription').fill('Unsaved B-only details');
 await visibility('hidden');browserActor=0;await visibility('visible');
 await page.getByText(/Your account changed/).waitFor();
 same(await page.locator('#entry-editDescription').count(),0,'no editor on return to a changed Account');
 same(await page.locator('#contents').innerText(),'Sign in with VEYROST Account','return reveals no prior draft or new-account data');
 for(const [width,language] of [[360,'tg'],[412,'ru']]){
  const fresh=make();browserActor=users.length;users.push(fresh);tokens.push(randomBytes(32).toString('base64url'));active.add(fresh.sessionId);
  await db.query('insert into studio_identity_private.subjects(id,issuer) values($1,$2)',[fresh.ownerId,issuer]);
  await page.setViewportSize({width,height:740});await page.goto('about:blank');await page.goto(href('/personal-projects#lang='+language));
  const copy=language==='tg'?['Лоиҳаи аввалро оғоз кунед','Номи лоиҳа','Сохтани лоиҳаи хусусӣ','Номи вазифа']:
    ['Начните первый проект','Название проекта','Создать частный проект','Название задачи'];
  await page.getByRole('heading',{name:copy[0],exact:true}).waitFor();
  same(await page.locator('#contents .panel:visible').count(),1,'one authorized first-project panel at '+width);
  same(await page.locator('#project-title').count(),0,'no duplicate placeholder panel at '+width);
  const name='Phone fixture '+width;await page.getByLabel(copy[1],{exact:true}).fill(name);
  same((await db.query('select 1 from studio_personal_private.projects where subject_id=$1',[fresh.ownerId])).rowCount,0,'typing alone writes nothing at '+width);
  if(width===360){await page.getByRole('button',{name:copy[2],exact:true}).focus();await page.keyboard.press('Enter');}
  else await page.getByRole('button',{name:copy[2],exact:true}).tap();
  await wait(page.locator('#project-title'),name);await page.waitForFunction(()=>document.activeElement.id==='project-title');
  same((await db.query('select name from studio_personal_private.projects where subject_id=$1',[fresh.ownerId])).rows.map(x=>x.name),[name],'explicit create saves exactly one private project at '+width);
  await page.keyboard.press('Tab');
  same(await page.getByLabel(copy[3],{exact:true}).evaluate(el=>el===document.activeElement),true,'the first keyboard step adds a task instead of editing metadata at '+width);
  same(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'no horizontal clipping at '+width);
 }
 await ctx.close();
 console.log('PASS phone-size Chromium journey, language, axe, restore, auth switch; '+checks+' assertions total');
}finally{await browser?.close();await pool?.end();await db.end();}
