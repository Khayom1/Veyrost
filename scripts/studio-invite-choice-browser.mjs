// Offline browser regression for choosing between two ordinary workspace invitations.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createCollaborationApp} from '../studio/collaboration-app.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const origin='https://studio.veyrost.com';
const app=createCollaborationApp({enabled:true,store:{run:async()=>{throw Error('Fixture API only')}},admit:async()=>false,verifyBrowserSession:async()=>null});
const browser=await chromium.launch({executablePath:process.env.STUDIO_CHROMIUM_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--blink-settings=minimumFontSize=32']});
const uid=n=>n.repeat(8)+'-'+n.repeat(4)+'-4'+n.repeat(3)+'-8'+n.repeat(3)+'-'+n.repeat(12);
const invites=[['1','3','Atlas Lab','developer'],['2','4','Маркази таҳияи нармафзори «Ҳамкорони байналмилалии Тоҷикистон»','reviewer']].map(([i,o,name,role])=>({id:uid(i),orgId:uid(o),name,role,expiresAt:'2030-02-14T10:30:00Z'}));
const actor=uid('5'),sampleCode=invites[1].id+'.'+'A'.repeat(43);
// Compare to the requested width, not innerWidth: Chromium may expand
// a mobile layout viewport to fit overflowing content at large text sizes.
async function verifyNarrowControls(page,lang,state){
 for(const width of [768,320,240]){
  await page.setViewportSize({width,height:740});
  const layout=await page.evaluate(()=>{
   const actionable=[...document.querySelectorAll('button,#language,.join-next a')].filter(el=>el.getClientRects().length);
   const card=document.querySelector('.join-next'),cardRect=card?.getBoundingClientRect(),cardStyle=card&&getComputedStyle(card);
   return {page:document.documentElement.scrollWidth,controls:actionable.map(el=>{
    const r=el.getBoundingClientRect();return {name:el.id||el.textContent.slice(0,42),
     left:r.left,right:r.right,contentFits:el.scrollWidth<=el.clientWidth+1,
     fitsJoinCard:!card?.contains(el)||(r.left>=cardRect.left+parseFloat(cardStyle.borderLeftWidth)+parseFloat(cardStyle.paddingLeft)-1
      &&r.right<=cardRect.right-parseFloat(cardStyle.borderRightWidth)-parseFloat(cardStyle.paddingRight)+1)};
   })};
  });
  assert.ok(layout.page<=width && layout.controls.every(el=>el.left>=0 && el.right<=width+1 && el.contentFits && el.fitsJoinCard),
   lang+' '+state+' at '+width+' CSS px: '+JSON.stringify(layout));
 }
 await page.setViewportSize({width:320,height:740});
}
try{
 for(const [lang,chooseLabel,declineLabel,role1,role2] of [
   ['en','Enter invitation code','Decline','Developer','Reviewer'],['ru','Ввести код приглашения','Отклонить','Разработчик','Рецензент'],['tg','Рамзи даъватро гузоштан','Рад кардан','Таҳиягар','Барраскунанда']
 ]){
  const context=await browser.newContext({viewport:{width:320,height:740},hasTouch:true,isMobile:true,locale:lang}),page=await context.newPage();
  const actions=[],faults=[];let accepted=false;
  page.on('pageerror',e=>faults.push(e.message));
  const org={id:invites[1].orgId,name:invites[1].name,slug:'internationalizationlaboratory',role:invites[1].role,revision:1,description:''};
  await page.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url());
   if(url.origin!==origin)return route.abort();
   if(url.pathname!=='/api/collaboration'){
    const result=await app(new Request(origin+url.pathname));return route.fulfill({status:result.status,headers:Object.fromEntries(result.headers),body:Buffer.from(await result.arrayBuffer())});
   }
   const body=req.postDataJSON();let result;
   if(body.action==='list')result={subjectId:actor,organizations:accepted?[org]:[]};
   else if(body.action==='inbox')result={subjectId:actor,invitations:accepted?[invites[0]]:invites};
   else if(body.action==='get'&&accepted&&body.orgId===org.id)result={subjectId:actor,organization:org,permissions:{manage:false,owners:false},members:[],teams:[],invitations:[],audit:[]};
   else if(body.action==='accept'&&!accepted&&body.token===sampleCode){actions.push('accept');accepted=true;result={orgId:org.id};}
   else {faults.push('Unexpected '+body.action);return route.fulfill({status:400,json:{}});}
   return route.fulfill({status:200,json:result});
  });
  try{
   await page.goto(origin+'/organizations#lang='+lang);
   await page.locator('#inbox article h3').nth(1).waitFor();
   await verifyNarrowControls(page,lang,'incoming invitation');
   const cdp=await context.newCDPSession(page),ax=await cdp.send('Accessibility.getFullAXTree');await cdp.detach();
   for(const label of [chooseLabel,declineLabel]){
    const choices=ax.nodes.filter(n=>!n.ignored&&n.role?.value==='button'&&n.name?.value===label);
    assert.equal(choices.length,2);
    for(const [i,role] of [role1,role2].entries()){
     const desc=choices[i].description?.value||'';
     assert.ok(desc.includes(invites[i].name)&&desc.includes(role),lang+': '+label+' lacks its invitation name and role ('+i+')');
     assert.ok(!desc.includes(invites[1-i].name));
    }
   }
   const buttons=page.getByRole('button',{name:chooseLabel,exact:true});await buttons.first().focus();await page.keyboard.press('Tab');await page.keyboard.press('Tab');
   assert.equal(await buttons.nth(1).evaluate(el=>document.activeElement===el),true);
   await page.keyboard.press('Enter');const code=page.locator('input[name=token]');
   assert.equal(await code.evaluate(el=>document.activeElement===el),true);
   assert.ok((await page.locator('#invite-code-instructions').textContent()).includes(org.name));
   await code.fill(sampleCode);await page.keyboard.press('Enter');
   await page.locator('#join-confirmation').waitFor();assert.equal(await page.locator('#join-confirmation').evaluate(el=>el===document.activeElement),true);
   await page.keyboard.press('Tab');assert.equal(await page.evaluate(()=>document.activeElement.getAttribute('href')),'/projects#lang='+lang);
   assert.deepEqual(actions,['accept']);assert.deepEqual(faults,[]);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   const picker=page.locator('#organizations button').filter({hasText:org.slug});
   await picker.waitFor();
   assert.ok((await picker.textContent()).includes(org.name));
   await verifyNarrowControls(page,lang,'organization picker');
   assert.equal(await page.evaluate(()=>document.activeElement.getAttribute('href')),'/projects#lang='+lang);
   console.log('PASS '+lang+': two invitation choices and declines have distinct context; keyboard joined the second and reached projects.');
  }finally{await context.close();}
 }
}finally{await browser.close();}
