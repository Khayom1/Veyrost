import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const origin='https://studio.veyrost.com';
export async function verifyStudioOnboarding({backend,tokens,users,active,admin}){
 const browser=await chromium.launch({executablePath:process.env.STUDIO_CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
 let expireOnCompanySave=false,skipAccessProbe=false,probeCount=0,committed=null,finishDrop=null,blockCreate=false,blockFirst=false,dropProjectList=false,dropRecoveryRead=false,dropProfile=false,dropCompany=false,profileCreates=0,companyCreates=0,suppressProjectResult=false,writes=0,external=0,assertions=0;
 const errors=[],pass=(value,label)=>{assert.ok(value,label);assertions++};
 try{
  async function pageFor(token,locale='en-US'){
   const context=await browser.newContext({viewport:{width:320,height:820},locale});if(token)
    await context.addCookies([{name:'__Host-studio-session',value:token,url:origin,secure:true,httpOnly:true,sameSite:'Lax'}]);
   await context.route('**/*',async route=>{
    const r=route.request();if(new URL(r.url()).origin!==origin){external++;return route.abort()}
    const raw=r.postDataBuffer(),resource=new URL(r.url()).pathname;
    if(r.method()==='HEAD'&&resource==='/workspace-start'){
     probeCount++;if(skipAccessProbe){skipAccessProbe=false;return route.fulfill({status:503});}
    }
    if(raw&&new URL(r.url()).pathname==='/api/collaboration'){
     const action=JSON.parse(raw).action;
     if(blockCreate&&action==='create'){blockCreate=false;return route.abort();}
     if(dropRecoveryRead&&action==='list'){dropRecoveryRead=false;return route.abort();}
    }
    if(raw&&resource==='/api/projects'){
     const action=JSON.parse(raw).action;
     if(blockFirst&&action==='create_first'){blockFirst=false;return route.abort();}
     if(dropProjectList&&action==='list'){dropProjectList=false;return route.abort();}
    }
    const response=await backend.fetch(new Request(r.url(),{method:r.method(),headers:await r.allHeaders(),
     ...(raw?{body:raw}:{}),redirect:'manual'}));
    if(raw&&JSON.parse(raw).action==='create'){
     const service=new URL(r.url()).pathname;
     if(service==='/api/profile'){profileCreates++;if(dropProfile){assert.equal(response.status,200);dropProfile=false;return route.abort();}}
     if(service==='/api/collaboration'){companyCreates++;
      if(expireOnCompanySave){expireOnCompanySave=false;assert.equal(response.status,200);active.delete(users[1].sessionId);}
      if(dropCompany){assert.equal(response.status,200);dropCompany=false;if(committed){committed();await finishDrop;}return route.abort().catch(()=>{});}}
    }
    if(raw&&new URL(r.url()).pathname==='/api/projects'&&JSON.parse(raw).action==='create_first'){
     writes++;if(suppressProjectResult){assert.equal(response.status,200);suppressProjectResult=false;return route.abort()}
    }
    await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
   });
   const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));return page;
  }
  // Headless Chromium does not generate native visibility events when another
  // test tab is activated. Drive only the visibility signal; all service
  // reads, identity checks and committed fixture state are real.
  const visibility=(p,state)=>p.evaluate(state=>{
   Object.defineProperty(document,'visibilityState',{configurable:true,value:state});
   document.dispatchEvent(new Event('visibilitychange'));
  },state);
  const anon=await pageFor(null,'tg'),personal=await pageFor(tokens[0]),team=await pageFor(tokens[1]);
  const path='/workspace-start',h=(p,n)=>p.getByRole('heading',{level:1,name:n,exact:true});
  pass((await anon.goto(origin+path)).status()===401,'anonymous is gated');
  await anon.getByRole('button',{name:'Воридшавӣ бо VEYROST Account',exact:true}).waitFor();
  pass(await anon.locator('form').getAttribute('action')==='/auth/start','existing signed flow only');
  pass(await anon.locator('input').count()===0,'no anonymous credential or workspace form');
  await personal.goto(origin+'/workspace');
  await personal.getByRole('link',{name:'Get started in Studio',exact:true}).click();
  await h(personal,'What brings you to Studio?').waitFor();
  const localized=[['tg','Studio-ро барои чӣ истифода мебаред?'],['ru','Для чего вам Studio?'],['en','What brings you to Studio?']];
  for(const [locale,f] of localized){
   await personal.locator('#language').selectOption(locale);await h(personal,f).waitFor();
   pass(await personal.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'mobile layout '+locale);
  }
  await personal.getByRole('button',{name:/For my own work/}).click();
  await h(personal,'Your personal workspace').waitFor();
  pass(await personal.getByLabel('Company or team name').count()===0,'personal fields only');
  await personal.getByLabel('Display name').fill('Ситораи Озмоиш');
  await visibility(personal,'hidden');
  pass(await personal.locator('#content').innerText()===''&&await personal.locator('#content input').count()===0,'backgrounded signup tab contains no private draft DOM');
  dropRecoveryRead=true;await visibility(personal,'visible');
  await personal.waitForFunction(()=>document.querySelector('#status.error')&&document.querySelector('#content')?.getAttribute('aria-busy')==='false');
  pass(await personal.locator('#content').innerText().then(t=>!t.includes('Ситораи Озмоиш'))&&!await personal.getByLabel('Display name').count(),'failed revalidation never restores a private view or input');
  await personal.getByRole('button',{name:'Check again',exact:true}).click();await h(personal,'Your personal workspace').waitFor();
  pass(await personal.getByLabel('Display name').inputValue()==='Ситораи Озмоиш'&&profileCreates===0,'fresh same-account reads restore the local draft without a write');
  await personal.getByLabel('Username',{exact:true}).fill('1bad');
  await personal.getByRole('button',{name:'Create private profile',exact:true}).click();
  pass(await personal.getByLabel('Username',{exact:true}).getAttribute('aria-invalid')==='true','bad username rejected');
  const badUser=personal.getByLabel('Username',{exact:true}),badUserError=await badUser.getAttribute('aria-errormessage');
  pass(!!badUserError&&await personal.locator('form #'+badUserError).isVisible(),'identifier error is visible inside the relevant form');
  await personal.getByLabel('Display name').fill('Fixture corrected');await personal.getByLabel('Display name').fill('Ситораи Озмоиш');
  pass(await personal.locator('form #'+badUserError).innerText()==='Use the format described below.'&&await badUser.inputValue()==='1bad'&&profileCreates===0,
   'editing a different field preserves identifier guidance and values without saving');
  // A person may switch languages specifically to understand an identifier error.
  for(const [lang,message] of [['tg','Формати дар поён бударо истифода баред.'],['ru','Используйте указанный ниже формат.'],['en','Use the format described below.']]){
   await personal.locator('#language').focus();await personal.locator('#language').selectOption(lang);
   const outcome=await personal.evaluate(()=>{
    const input=document.getElementById('onboarding-username');
    return [input.value,input.getAttribute('aria-invalid'),document.getElementById(input.getAttribute('aria-errormessage'))?.textContent,
     document.getElementById('onboarding-display').value,document.activeElement?.id];
   });
   pass(outcome[0]==='1bad'&&outcome[1]==='true'&&outcome[2]===message&&outcome[3]==='Ситораи Озмоиш'&&outcome[4]==='language'&&profileCreates===0,
    'switching language keeps invalid username and translates its inline guidance: '+lang);
  }
  await badUser.fill('fixture-personal-start');
  pass(await badUser.getAttribute('aria-invalid')===null&&await badUser.getAttribute('aria-errormessage')===null&&await personal.locator('#'+badUserError).count()===0,
   'correcting the offending field removes the old error and its reference');dropProfile=true;
  await personal.getByRole('button',{name:'Create private profile',exact:true}).click();
  await h(personal,'Check the previous request').waitFor();
  pass(await personal.getByRole('button',{name:'Create private profile',exact:true}).count()===0,'no unconfirmed profile re-submit');
  await personal.getByRole('button',{name:'Check again',exact:true}).click();
  await personal.getByRole('heading',{level:2,name:'Ситораи Озмоиш'}).waitFor();
  pass(profileCreates===1,'lost profile response reconciled with a read, not a second creation');
  const profile=(await admin.query('select username,published from studio_profile_private.profiles where subject_id=$1',[users[0].ownerId])).rows[0];
  pass(profile?.username==='fixture-personal-start'&&!profile.published,'private PostgreSQL profile persisted');
  pass((await admin.query('select 1 from studio_collab_private.organizations where created_by=$1',[users[0].ownerId])).rowCount===0,'personal onboarding did not create an organization');
  await personal.getByRole('link',{name:'Open private repositories',exact:true}).click();
  pass(new URL(personal.url()).pathname==='/git-repositories','personal points to established private repositories');
  await personal.goto(origin+path);await personal.getByRole('button',{name:/For my own work/}).click();
  await personal.getByRole('heading',{level:2,name:'Ситораи Озмоиш'}).waitFor();
  pass(await personal.getByLabel('Display name').count()===0,'personal revisit loads persisted profile');
  const reply=await backend.fetch(new Request(origin+'/repositories'));
  pass(reply.status===303&&reply.headers.get('location')===origin+path,'Account callback alias offers onboarding');
  await team.goto(reply.headers.get('location'));
  await team.getByRole('button',{name:/For a company or team/}).click();
  await h(team,'Your organization workspace').waitFor();
  pass(await team.getByLabel('Display name').count()===0,'organization fields only');
  await team.getByLabel('Company or team name').fill('Дастаи Озмоиш');
  await team.getByLabel('Organization namespace').fill('fixture-studio-onboarding');
  blockCreate=true;await team.getByRole('button',{name:'Create private organization',exact:true}).click();
  await h(team,'Check the previous request').waitFor();
  dropRecoveryRead=true;await team.getByRole('button',{name:'Check again',exact:true}).click();
  await team.waitForFunction(()=>document.querySelector('#status.error')&&document.querySelector('#content')?.getAttribute('aria-busy')==='false');
  pass(await team.getByRole('button',{name:'Create private organization',exact:true}).count()===0,'another failed read still cannot re-submit the unknown write');
  await team.getByRole('button',{name:'Check again',exact:true}).click();await h(team,'Your organization workspace').waitFor();
  pass(companyCreates===0&&await team.getByLabel('Organization namespace').inputValue()==='fixture-studio-onboarding','authoritative empty membership read restores unsent form without sending it');
  let release;const createdAtServer=new Promise(resolve=>{committed=resolve});
  finishDrop=new Promise(resolve=>{release=resolve});
  dropCompany=true;await team.getByRole('button',{name:'Create private organization',exact:true}).click();await createdAtServer;
  await visibility(team,'hidden');pass(await team.locator('#content').innerText()==='','an in-flight setup write leaves no private content in the background tab');
  release();await visibility(team,'visible');
  await h(team,'Check the previous request').waitFor();
  pass(await team.getByRole('button',{name:'Create private organization',exact:true}).count()===0,'no duplicate organization creation after ambiguous result');
  await team.getByRole('button',{name:'Check again',exact:true}).focus();await team.keyboard.press('Enter');
  await h(team,'Дастаи Озмоиш').waitFor();
  pass(companyCreates===1,'the verified existing owner workspace opens without a second create');
  const org=(await admin.query('select o.id,m.role from studio_collab_private.organizations o join studio_collab_private.memberships m on m.org_id=o.id where o.slug=$1 and m.subject_id=$2',['fixture-studio-onboarding',users[1].ownerId])).rows[0];
  pass(org?.role==='owner','real organization and owner persisted');
  await team.getByRole('button',{name:'Create project',exact:true}).click();
  await team.locator('#language').focus();await team.locator('#language').selectOption('tg');
  pass(await team.locator('#onboarding-project[aria-invalid="true"]').count()===1&&await team.locator('#status.error').textContent()==='Номро аз 1 то 80 аломат ворид кунед.'&&writes===0,
   'rejected empty project retains the localized error without creating a project');
  await team.locator('#language').selectOption('en');
  const projectName=team.getByLabel('Project name'),checkTeam=team.getByRole('button',{name:'Check again',exact:true});
  await projectName.fill('Долони аввал');blockFirst=true;
  await team.getByRole('button',{name:'Create project',exact:true}).click();
  await team.getByText(/^The service could not confirm the result/).waitFor();
  pass(await projectName.count()===0&&writes===0,'blocked first submission cannot be replayed blindly');
  dropProjectList=true;await checkTeam.click();
  await team.waitForFunction(()=>document.querySelector('#status.error')&&document.querySelector('#content')?.getAttribute('aria-busy')==='false');
  pass(await projectName.count()===0&&writes===0,'a failed verification read does not reopen the form');
  await checkTeam.click();await projectName.waitFor();
  pass(await projectName.inputValue()==='Долони аввал'&&writes===0,'empty authoritative read restores the unsent same-team first-project name without writing');
  pass((await admin.query('select 1 from studio_project_private.projects where org_id=$1',[org.id])).rowCount===0,'no project until explicit retry');
  suppressProjectResult=true;
  await team.getByRole('button',{name:'Create project',exact:true}).click();
  await team.getByText(/^The service could not confirm the result/).waitFor();
  pass(await team.getByRole('button',{name:'Create project'}).count()===0,'no blind retry after lost response');
  await team.getByRole('button',{name:'Check again',exact:true}).click();
  await team.getByText('Долони аввал',{exact:true}).waitFor();
  pass(writes===1&&await projectName.count()===0,'confirmed creation removes the input; check again only reads after missed response');
  const replay=await team.evaluate(async id=>{
   const post=async(action,name)=>{
    const response=await fetch('/api/projects',{method:'POST',headers:{'Content-Type':'application/json',
     'X-Studio-Onboarding':document.querySelector('meta[name=studio-onboarding]').content},
     body:JSON.stringify({action,orgId:id,name,description:''})});
    return {status:response.status,data:response.ok?await response.json():null};
   };
   const same=await Promise.all([post('create_first','Долони аввал'),post('create_first','Долони аввал')]);
   return {same,other:await post('create_first','Duplicate first'),second:await post('create','Regular second')};
  },org.id);
  pass(replay.same.every(r=>r.status===200)&&replay.same[0].data.projectId===replay.same[1].data.projectId,'concurrent same actor replay returns same first project');
  pass(replay.other.status===409&&replay.second.status===200,'different first conflicts; canonical regular add still works');
  pass((await admin.query('select 1 from studio_project_private.projects where org_id=$1 and name=$2',[org.id,'Долони аввал'])).rowCount===1,'one real first project and no duplicate');
  pass((await admin.query('select 1 from studio_project_private.events where project_id=$1',[replay.same[0].data.projectId])).rowCount===1,'retry did not add audit events');
  pass(await team.getByRole('link',{name:'Manage members and invitations'}).getAttribute('href')==='/organizations','existing invitation management, no email');
  await team.reload();await team.getByRole('button',{name:/For a company or team/}).click();
  await team.getByRole('button',{name:/Дастаи Озмоиш/}).click();await team.getByText('Долони аввал',{exact:true}).waitFor();
  // The dashboard reads a real board only when the person opens a project.
  // Seed as the member through the API, not by inserting mock DOM or DB rows.
  const id=replay.same[0].data.projectId;
  const writeFixture=await team.evaluate(async({orgId,projectId})=>{
   const request=body=>fetch('/api/projects',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json',
    'X-Studio-Onboarding':document.querySelector('meta[name=studio-onboarding]').content},body:JSON.stringify(body)});
   const board=await (await request({action:'board',orgId,projectId,after:0,query:'',status:''})).json();
   const result=await request({action:'create_issue',orgId,projectId,revision:board.project.revision,title:'<b>Ship a real project</b>',body:'',
    status:'active',priority:'normal',assignee:null,milestoneId:null,labelIds:[]});
   return result.status;
  },{orgId:org.id,projectId:id});
  pass(writeFixture===200,'authorized user seeded a task via the existing private project API');
  await team.getByRole('button',{name:'Долони аввал',exact:true}).click();
  await team.getByRole('heading',{name:'Долони аввал',level:3}).waitFor();
  pass(await team.locator('.project-overview .issue-list').innerText().then(x=>x.includes('#1')&&x.includes('In progress')&&x.includes('<b>Ship a real project</b>')),'dashboard shows real issue number, title and status');
  pass(await team.locator('.issue-list b').count()===0,'issue title rendered literally');
  pass(await team.getByRole('link',{name:'Team discussions',exact:true}).getAttribute('href')==='/discussions','private discussion hub navigation');
  pass(await team.getByRole('link',{name:'Open projects and tasks',exact:true}).getAttribute('href')==='/projects','private project board hub navigation');
  for(const [lc,state] of [['tg','Дар иҷро'],['ru','В работе'],['en','In progress']]){
   await team.locator('#language').selectOption(lc);
   pass(await team.locator('.issue-list .pill').innerText()===state,'localized task status '+lc);
   pass(await team.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'team dashboard fits mobile '+lc);
  }
  pass(await team.locator('button[aria-pressed=true]').innerText()==='Долони аввал','active project selectable by keyboard and announced');
  await team.getByRole('button',{name:'Regular second',exact:true}).click();
  await team.getByRole('heading',{name:'Regular second',level:3}).waitFor();
  pass(await team.locator('.project-overview').innerText().then(x=>x.includes('No tasks yet.')&&!x.includes('Ship a real project')),'switch project clears previous task list');
  await personal.reload();await personal.getByRole('button',{name:/For a company or team/}).click();
  await h(personal,'Your organization workspace').waitFor();
  pass(await personal.getByRole('button',{name:/Дастаи Озмоиш/}).count()===0,'unrelated account cannot discover org');
  const other=await personal.evaluate(async ({id})=>{
   const post=(url,v)=>fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(v)});
   return (await post('/api/projects',{action:'list',orgId:id})).status;
  },{id:org.id});
  pass(other===403,'unrelated account cannot read project list');
  // Choose only fresh memberships; no names, IDs or credentials in portable browser state.
  const scope=p=>p.locator('#switch-workspace');
  await scope(team).focus();await team.keyboard.press('Enter');await h(team,'Open a workspace').waitFor();
  pass(await team.evaluate(()=>document.activeElement?.tagName==='H1'),'switcher keyboard focus lands at its heading');
  pass(await team.locator('.scope-row').count()===2,'account sees its own and one authorized team scope');
  pass(await team.locator('.scope-row').filter({hasText:'Дастаи Озмоиш'}).innerText().then(v=>v.includes('Owner')),'authorized role is visible');
  await team.locator('.scope-row').filter({hasText:'Дастаи Озмоиш'}).click();await h(team,'Дастаи Озмоиш').waitFor();
  const mark=await team.evaluate(()=>history.state?.studioScope);
  pass(/^[a-f0-9]{64}$/.test(mark),'explicit selection uses an opaque history-entry preference');
  pass(await team.evaluate(()=>Object.keys(history.state).length===1&&Object.keys(sessionStorage).every(k=>k==='studio.locale')&&!localStorage.length),'no scope details stored on disk or in URLs');
  await team.reload();await h(team,'Дастаи Озмоиш').waitFor();pass(true,'restored own company after fresh membership and project reads');
  await team.locator('#language').selectOption('ru');
  pass((await team.getByRole('link',{name:'Мои события'}).getAttribute('href'))==='/inbox#lang=ru','private activity shortcut carries only locale');
  await team.getByRole('link',{name:'Мои события'}).click();
  await team.getByRole('heading',{name:'Личная лента активности'}).waitFor();
  await team.getByRole('button',{name:'Дастаи Озмоиш',exact:true}).waitFor();
  pass(await team.locator('html').getAttribute('lang')==='ru','actual authorized activity inbox opens in Russian');
  await team.goBack();await h(team,'Дастаи Озмоиш').waitFor();await team.locator('#language').selectOption('en');
  await scope(team).click();await team.locator('.scope-row').filter({hasText:'Last opened in this tab'}).waitFor();
  await team.locator('.scope-row').first().click();await h(team,'Your personal workspace').waitFor();
  pass(await team.locator('.project-overview').count()===0&&!await team.getByText('Дастаи Озмоиш',{exact:true}).count(),'switch to personal clears team content');
  await team.reload();await h(team,'Your personal workspace').waitFor();pass(true,'personal choice survives same-tab refresh');
  await scope(personal).click();await h(personal,'Open a workspace').waitFor();
  pass(await personal.locator('.scope-row').count()===1&&!!await personal.getByText('You are not a member of any organization yet.').count(),'unrelated account sees only its own space and an honest empty state');
  pass(await personal.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'320px switcher fits without horizontal scroll');
  await scope(team).click();await h(team,'Open a workspace').waitFor();await team.locator('.scope-row').filter({hasText:'Дастаи Озмоиш'}).click();
  await h(team,'Дастаи Озмоиш').waitFor();
  const createEarlier=await team.evaluate(async()=>{
   const r=await fetch('/api/collaboration',{method:'POST',headers:{'Content-Type':'application/json','X-Studio-Onboarding':document.querySelector('meta[name=studio-onboarding]').content},
    body:JSON.stringify({action:'create',name:'Aardvark',slug:'aardvark-earlier',description:''})});return r.status;
  });
  pass(createEarlier===200,'second real authorized company created and sorted before the intended company');
  // Enter through the ordinary company list, not the workspace switcher. Back and reload should
  // revalidate that explicit choice, without opening the first company in sorted order.
  await team.getByRole('button',{name:'Change purpose',exact:true}).click();
  await team.getByRole('button',{name:/For a company or team/}).click();
  const namedCompany=team.getByRole('button',{name:'Дастаи Озмоиш · @fixture-studio-onboarding',exact:true});
  await namedCompany.focus();await team.keyboard.press('Enter');await h(team,'Дастаи Озмоиш').waitFor();
  await team.waitForFunction(()=>document.querySelector('#content').getAttribute('aria-busy')==='false');
  pass(await team.evaluate(()=>/^[a-f0-9]{64}$/.test(history.state?.studioScope)&&Object.keys(history.state).length===1),'named company choice stores only an opaque entry hint');
  await team.getByRole('link',{name:'My activity inbox',exact:true}).click();await team.waitForURL('**/inbox*');
  await team.goBack();await h(team,'Дастаи Озмоиш').waitFor();
  await team.goForward();await team.waitForURL('**/inbox*');
  await team.goBack();await h(team,'Дастаи Озмоиш').waitFor();
  await team.reload();await h(team,'Дастаи Озмоиш').waitFor();
  pass(await team.evaluate(()=>document.activeElement?.tagName==='H1'&&!location.search),'named company returns to its focused heading after history navigation and reload');
  await team.getByRole('link',{name:'Open projects and tasks',exact:true}).click();
  await team.getByRole('button',{name:'Долони аввал',exact:true}).waitFor();
  pass(await team.locator('#organization-select option:checked').innerText()==='Дастаи Озмоиш','private Project board opens intentionally selected non-first company');
  pass(await team.evaluate(()=>sessionStorage.getItem('studio.scope.projects.v1')===null&&!location.search&&!location.hash),'one-use cross-route context removed and no names or IDs in URL');
  await team.reload();await team.locator('#organization-select option:checked').waitFor({state:'attached'});
  pass(await team.locator('#organization-select').inputValue()===''&&!await team.getByRole('button',{name:'Долони аввал',exact:true}).count(),'direct reload with two companies asks where to work rather than guessing');
  await team.goBack();await h(team,'Дастаи Озмоиш').waitFor();
  const formerToken=tokens[0],otherToken=tokens[1];
  const cookie=value=>({name:'__Host-studio-session',value,url:origin,secure:true,httpOnly:true,sameSite:'Lax'});
  await personal.context().addCookies([cookie(otherToken)]);
  const switched=await personal.evaluate(async ()=>{
   const res=await fetch('/api/profile',{method:'POST',headers:{'Content-Type':'application/json',
    'X-Studio-Onboarding':document.querySelector('meta[name=studio-onboarding]').content},body:JSON.stringify({action:'create',
    username:'must-not-write-after-switch',displayName:'Must not write',biography:''})});
   return res.status;
  });
  pass(switched===403,'document bound to former Account cannot write under switched cookie');
  pass(!(await admin.query('select 1 from studio_profile_private.profiles where subject_id=$1',[users[1].ownerId])).rowCount,'account switch did not write profile');
  // A stale authenticated page must drop its private workspace view and drafts.
  await visibility(team,'hidden');
  pass(await team.locator('#content').innerText()===''&&!await team.locator('.project-overview').count(),'organization dashboard also disappears when tab backgrounds');
  await team.context().addCookies([cookie(formerToken)]);await visibility(team,'visible');
  await team.getByRole('link',{name:'Reload workspace',exact:true}).waitFor();
  pass(await team.getByText('Дастаи Озмоиш',{exact:true}).count()===0&&await team.locator('.project-overview').count()===0,'returning to a tab after switching accounts never shows the former private workspace');
  await team.getByText('This document no longer has access.').waitFor();
  pass(await team.locator('form[action="/auth/start"]').count()===0,'fresh authenticated account mismatch offers reloading, not duplicate sign-in');
  await team.context().addCookies([cookie(otherToken)]);
  await personal.reload();await scope(personal).click();await h(personal,'Open a workspace').waitFor();
  await personal.locator('.scope-row').filter({hasText:'Дастаи Озмоиш'}).click();await h(personal,'Дастаи Озмоиш').waitFor();
  await personal.context().addCookies([cookie(formerToken)]);await personal.reload();await h(personal,'Open a workspace').waitFor();
  pass(await personal.locator('.scope-row').count()===1&&await personal.evaluate(()=>!history.state?.studioScope),'reused browser with switched account cannot restore previous organization');

  await personal.context().addCookies([cookie(formerToken)]);
  await team.reload();await team.getByRole('button',{name:/For a company or team/}).click();
  await team.getByLabel('Company or team name').fill('A verified pre-expiry company');
  await team.getByLabel('Organization namespace').fill('before-session-expiry');
  const createsBeforeExpiry=companyCreates,beforeProbe=probeCount;
  expireOnCompanySave=true;skipAccessProbe=true;
  await team.getByRole('button',{name:'Create private organization',exact:true}).click();
  try{
   await team.getByText('Studio couldn’t check your session.').waitFor();
   pass(probeCount===beforeProbe+1&&!await team.locator('form[action="/auth/start"]').count(),'temporarily unavailable probe is not mistaken for an expired session');
   pass(!await team.getByText('A verified pre-expiry company',{exact:true}).count()&&!await team.getByLabel('Organization namespace').count(),'failed reconciliation drops private form and name');
   await team.getByRole('button',{name:'Check again',exact:true}).click();
   await h(team,'Sign in again to continue').waitFor();
   pass(probeCount===beforeProbe+2&&companyCreates===createsBeforeExpiry+1,'explicit recheck is read-only; no blind company creation');
   const recovery=team.getByRole('link',{name:'Sign in with VEYROST Account',exact:true});
   pass(await recovery.getAttribute('href')==='/workspace-start'&&!await team.locator('form[action="/auth/start"]').count(),'expired signed document shows fixed recovery link without a native POST');
   await team.locator('#language').selectOption('tg');await h(team,'Барои идома аз нав ворид шавед').waitFor();
   const next=team.getByRole('link',{name:'Воридшавӣ бо VEYROST Account',exact:true});
   pass(await next.count()===1,'expiry recovery respects active Tajik language');
   const fresh=team.waitForResponse(r=>new URL(r.url()).pathname==='/workspace-start'&&r.request().isNavigationRequest());
   await next.click();
   const response=await fresh;await team.getByRole('button',{name:'Воридшавӣ бо VEYROST Account',exact:true}).waitFor();
   pass(response.status()===401,'fresh anonymous document supplies the localized sign-in form after entry');
  }finally{active.add(users[1].sessionId)}
  // Re-enable only the synthetic fixture Account; the page still must perform
  // a real authorized read and must not resend the expired document's form.
  await team.reload();await team.locator('#language').selectOption('en');
  await team.getByRole('button',{name:/For a company or team/}).click();
  await team.getByRole('button',{name:'A verified pre-expiry company · @before-session-expiry'}).waitFor();
  pass(companyCreates===createsBeforeExpiry+1&&(await admin.query("select 1 from studio_collab_private.organizations where slug='before-session-expiry'")).rowCount===1,'existing company can be found after fresh sign-in, with one committed create');
  pass(external===0,'no external network calls');assert.deepEqual(errors,[]);assertions++;
  console.log('PASS '+assertions+' authenticated onboarding browser assertions: real PostgreSQL profile, organization and projects with synthetic Account sessions');
 }finally{await browser.close()}
}
