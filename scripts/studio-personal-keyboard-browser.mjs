// Browser-only interaction regression. Request fixtures are in memory; database
// and permission acceptance is covered by studio-personal-projects-postgres.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {personalProjectsHtml,personalProjectsCss,personalProjectsClient} from '../studio/personal-projects-ui.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const origin='https://studio.veyrost.com',browser=await chromium.launch({headless:true,
 executablePath:process.env.STUDIO_CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
const bind='d'.repeat(64),id='1d6e888b-ab0f-4580-831f-cbb5109fb001';
const controls=['checkbox','task-input','add-task','edit-details'],runs=[];
try{
 for(const width of [360,412]){
  const project={id,name:'First private project',description:'An existing personal project',revision:1,tasks:[
   {id:'1d6e888b-ab0f-4580-831f-cbb5109fb002',title:'First task',done:false,revision:1}]};
  const context=await browser.newContext({viewport:{width,height:740},hasTouch:true,isMobile:true,locale:'en'}),errors=[],actions=[];
  try{
   await context.route('**/*',async route=>{
    const request=route.request(),url=new URL(request.url());assert.equal(url.origin,origin);
    if(url.pathname==='/personal-projects')return route.fulfill({contentType:'text/html',body:personalProjectsHtml(bind)});
    if(url.pathname==='/personal-projects.css')return route.fulfill({contentType:'text/css',body:personalProjectsCss});
    if(url.pathname==='/personal-projects.js')return route.fulfill({contentType:'text/javascript',body:'('+personalProjectsClient.toString()+')();'});
    assert.equal(url.pathname,'/api/personal-projects');assert.equal(request.method(),'POST');assert.equal(request.headers()['x-studio-personal'],bind);
    const value=request.postDataJSON();
    const list=()=>[{id,name:project.name,done:project.tasks.filter(x=>x.done).length,total:project.tasks.length}];
    actions.push(value.action);
    if(value.action==='list')return route.fulfill({json:{projects:list()}});
    assert.equal(value.projectId,id);
    if(value.action==='addTask'){
     assert.equal(value.title,'Second task');
     project.tasks.push({id:value.taskId,title:value.title,done:false,revision:1});
    }else assert.equal(value.action,'get');
    return route.fulfill({json:{project,projects:list()}});
   });
   const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
   await page.goto(origin+'/personal-projects#lang=en');
   const opened=page.getByRole('button',{name:/First private project/});await opened.focus();await page.keyboard.press('Enter');
   await page.waitForFunction(()=>document.activeElement.id==='project-title');
   const order=[];
   for(let i=0;i<controls.length;i++){
    await page.keyboard.press('Tab');
    order.push(await page.evaluate(()=>{
     const el=document.activeElement;return el.type==='checkbox'?'checkbox':el.id==='entry-taskMemo'?'task-input':
      el.id==='edit-details'?'edit-details':el.id||el.textContent.trim().startsWith('Add task')&&'add-task'||'other';
    }));
   }
   const field=page.getByLabel('Task name',{exact:true});
   await field.fill('Second task');await field.focus();await page.keyboard.press('Enter');
   await page.getByRole('checkbox',{name:'Second task',exact:true}).waitFor();
   await page.waitForFunction(()=>document.activeElement.id==='entry-taskMemo'&&document.getElementById('status').textContent==='Saved.');
   assert.deepEqual(actions,['list','get','addTask']);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);assert.deepEqual(errors,[]);
   runs.push({width,order,afterSave:'Saved. → task name'});
  }finally{await context.close();}
 }
 console.log(JSON.stringify(runs));
 for(const run of runs)assert.deepEqual(run.order,controls,run.width+'px: checklist and task entry before project metadata');
}finally{await browser.close();}
