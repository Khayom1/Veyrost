import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const origin='https://studio.veyrost.com';
export async function verifyStudioOnboarding({backend,tokens,users,active,admin}){
 const browser=await chromium.launch({executablePath:process.env.STUDIO_CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
 let suppressProjectResult=false,writes=0,external=0,assertions=0;
 const errors=[],pass=(value,label)=>{assert.ok(value,label);assertions++};
 try{
  async function pageFor(token,locale='en-US'){
   const context=await browser.newContext({viewport:{width:320,height:820},locale});if(token)
    await context.addCookies([{name:'__Host-studio-session',value:token,url:origin,secure:true,httpOnly:true,sameSite:'Lax'}]);
   await context.route('**/*',async route=>{
    const r=route.request();if(new URL(r.url()).origin!==origin){external++;return route.abort()}
    const raw=r.postDataBuffer(),response=await backend.fetch(new Request(r.url(),{method:r.method(),headers:await r.allHeaders(),
     ...(raw?{body:raw}:{}),redirect:'manual'}));
    if(raw&&new URL(r.url()).pathname==='/api/projects'&&JSON.parse(raw).action==='create_first'){
     writes++;if(suppressProjectResult){assert.equal(response.status,200);suppressProjectResult=false;return route.abort()}
    }
    await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
   });
   const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));return page;
  }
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
  await personal.getByLabel('Username',{exact:true}).fill('1bad');
  await personal.getByRole('button',{name:'Create private profile',exact:true}).click();
  pass(await personal.getByLabel('Username',{exact:true}).getAttribute('aria-invalid')==='true','bad username rejected');
  await personal.getByLabel('Username',{exact:true}).fill('fixture-personal-start');
  await personal.getByRole('button',{name:'Create private profile',exact:true}).click();
  await personal.getByRole('heading',{level:2,name:'Ситораи Озмоиш'}).waitFor();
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
  await team.getByRole('button',{name:'Create private organization',exact:true}).click();await h(team,'Дастаи Озмоиш').waitFor();
  const org=(await admin.query('select o.id,m.role from studio_collab_private.organizations o join studio_collab_private.memberships m on m.org_id=o.id where o.slug=$1 and m.subject_id=$2',['fixture-studio-onboarding',users[1].ownerId])).rows[0];
  pass(org?.role==='owner','real organization and owner persisted');
  suppressProjectResult=true;
  await team.getByLabel('Project name').fill('Долони аввал');
  await team.getByRole('button',{name:'Create project',exact:true}).click();
  await team.getByText(/^The service could not confirm the result/).waitFor();
  pass(await team.getByRole('button',{name:'Create project'}).count()===0,'no blind retry after lost response');
  await team.getByRole('button',{name:'Check again',exact:true}).click();
  await team.getByText('Долони аввал',{exact:true}).waitFor();
  pass(writes===1,'check again only reads after missed response');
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
  await team.context().addCookies([cookie(formerToken)]);
  await team.getByRole('button',{name:'Check again',exact:true}).click();
  await team.getByRole('link',{name:'Reload workspace',exact:true}).waitFor();
  pass(await team.getByText('Дастаи Озмоиш',{exact:true}).count()===0&&await team.locator('.project-overview').count()===0,'stale private dashboard clears immediately after access denial');
  await team.context().addCookies([cookie(otherToken)]);

  await personal.context().addCookies([cookie(formerToken)]);
  active.delete(users[1].sessionId);
  try{pass((await team.reload()).status()===401,'revoked Account session cannot enter onboarding');}
  finally{active.add(users[1].sessionId)}
  pass(external===0,'no external network calls');assert.deepEqual(errors,[]);assertions++;
  console.log('PASS '+assertions+' authenticated onboarding browser assertions: real PostgreSQL profile, organization and projects with synthetic Account sessions');
 }finally{await browser.close()}
}
