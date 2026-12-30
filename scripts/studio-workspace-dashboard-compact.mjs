// Browser presentation contract only. Real authorization and SQL acceptance are separate.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {workspaceOnboardingPage} from '../studio/workspace-onboarding.mjs';
const require=createRequire(import.meta.url), {chromium}=require('playwright');
const browser=await chromium.launch({executablePath:process.env.STUDIO_CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
const origin='https://studio.veyrost.com',cases=[['tg',320,false],['ru',360,false],['en',1280,true]];
let total=0;const check=(x,m)=>{assert.ok(x,m);total++};
try{
 for(const [locale,width,nativeGit] of cases){
  const ctx=await browser.newContext({viewport:{width,height:850},locale}),pg=await ctx.newPage(),errors=[];
  pg.on('pageerror',e=>errors.push(e.message));
  const synthetic='С'.repeat(80),profile={displayName:'Н'.repeat(80),username:'p'.repeat(32)},orgId='example',projectId='proj';
  const org={id:orgId,name:synthetic,slug:'a'.repeat(40),role:'readonly'};
  await ctx.route('**/*',async route=>{
   const req=route.request(),u=new URL(req.url());if(u.origin!==origin)throw Error('External request');
   if(u.pathname.startsWith('/api/')){
    check(req.method()==='POST'&&!!req.headers()['x-studio-onboarding'],'bound dashboard reads');
    const v=req.postDataJSON();let data;
    if(u.pathname==='/api/profile'&&v.action==='get')data={profile};
    if(u.pathname==='/api/collaboration'&&v.action==='list')data={organizations:[org]};
    if(u.pathname==='/api/projects'&&v.action==='list'&&v.orgId===orgId)data={orgId,role:'readonly',projects:[{id:projectId,name:'П'.repeat(80),archived:false}]};
    if(u.pathname==='/api/projects'&&v.action==='board'&&v.orgId===orgId&&v.projectId===projectId)
     data={project:{id:projectId,orgId,name:'П'.repeat(80),archived:false},issues:[{number:1,title:'Т'.repeat(160),status:'active'}],role:'readonly'};
    assert.ok(data,'unexpected request');return route.fulfill({json:data});
   }
   const response=workspaceOnboardingPage(new Request(req.url()),{binding:'d'.repeat(64),nativeGit});
   return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
  });
  await pg.goto(origin+'/workspace-start');
  const fits=()=>pg.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);
  check(await fits(),'purpose screen fits');check(await pg.locator('html').getAttribute('lang')===locale,'preferred locale applied');
  await pg.locator('.choice').first().click();await pg.locator('a[href="/profile"]').waitFor();
  check(await pg.locator('a[href="/git-repositories"]').count()===(nativeGit?1:0),'only available repository tool advertised');
  check(await fits(),'long personal profile fits');
  await pg.getByRole('button').last().click();await pg.locator('.choice').last().click();
  await pg.getByRole('button',{name:new RegExp(synthetic)}).click();
  await pg.locator('.project-pick').click();await pg.locator('.issue-list').waitFor();
  check(await pg.locator('a[href="/discussions"]').count()===1,'member can find discussions');
  check(await pg.locator('a[href="/organizations"]').count()===0,'no role-inappropriate invitation management');
  check(await fits(),'long company, project and task fit');
  check(await pg.locator('.issue-list').innerText().then(t=>t.includes('Т'.repeat(160))),'full title preserved');
  check(await pg.evaluate(()=>document.activeElement.id)==='board-heading','focus lands on expanded project');
  check(!await pg.evaluate(()=>localStorage.length||sessionStorage.length),'no project IDs or content written to browser storage');
  const result=await pg.evaluate(require('axe-core').source+'; axe.run(document,{runOnly:{type:"tag",values:["wcag2a","wcag2aa","wcag21aa"]}})');
  assert.deepEqual(result.violations.map(x=>x.id),[],'WCAG A/AA scan');total++;assert.deepEqual(errors,[]);total++;
  await ctx.close();
 }
 console.log('PASS '+total+' workspace dashboard presentation assertions');
}finally{await browser.close()}
