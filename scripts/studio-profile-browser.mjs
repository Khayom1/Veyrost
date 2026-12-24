import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import assert from 'node:assert/strict';
import {createStudioProfileBackend} from '../studio/profile-app.mjs';
const require=createRequire(import.meta.url),{chromium}=require('playwright');
export async function profileBrowserAcceptance({pool,verify,users,active}){
 const tokens=users.map(()=>randomBytes(32).toString('base64url')),sessions=new Map(tokens.map((t,i)=>[t,users[i]]));
 let admitted=true,external=0,hold=null,privateGets=0;
 const gateway={verifyLiveSession:verify,verifyBrowserSession:async cookie=>{
  const match=/^__Host-studio-session=([A-Za-z0-9_-]{43})$/.exec(cookie||''),user=match?sessions.get(match[1]):null;
  return user&&active.has(user.sessionId)?user:null;
 }};
 const app=createStudioProfileBackend({enabled:true,publicEnabled:true,pool,gateway,admit:async()=>admitted});
 const blocked=createStudioProfileBackend({enabled:true,pool,gateway,admit:async()=>true});
 const noPublication=await blocked.fetch(new Request('https://studio.veyrost.com/api/profile',{method:'POST',
  headers:{origin:'https://studio.veyrost.com','content-type':'application/json',cookie:'__Host-studio-session='+tokens[0]},
  body:JSON.stringify({action:'publish',revision:1,confirmation:'PUBLISH developer-one'})}));
 assert.equal(noPublication.status,503);
 assert.equal((await blocked.fetch(new Request('https://studio.veyrost.com/api/developers/developer-one'))).status,503);
 const browser=await chromium.launch({headless:true,executablePath:process.env.STUDIO_CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
 const contexts=[],pages=[],errors=[],axe=readFileSync(require.resolve('axe-core/axe.min.js'),'utf8');
 const idle=page=>page.waitForFunction(()=>document.getElementById('status').textContent==='Up to date.');
 try{
  for(const token of [...tokens,null]){
   const context=await browser.newContext({viewport:{width:360,height:850},locale:'en-US'});contexts.push(context);
   await context.addInitScript({content:axe});
   if(token)await context.addCookies([{name:'__Host-studio-session',value:token,url:'https://studio.veyrost.com',secure:true,httpOnly:true,sameSite:'Lax'}]);
   await context.route('**/*',async route=>{
    const request=route.request();
    if(new URL(request.url()).origin!=='https://studio.veyrost.com'){external++;return route.abort()}
    const raw=request.postDataBuffer(),input=raw?JSON.parse(raw):null;
    const response=await app.fetch(new Request(request.url(),{method:request.method(),headers:await request.allHeaders(),...(raw?{body:raw}:{}),redirect:'manual'}));
    const body=Buffer.from(await response.arrayBuffer());
    if(new URL(request.url()).pathname==='/api/profile'&&input?.action==='get'){
     privateGets++;
     if(hold){const pending=hold;hold=null;pending.enter();await pending.gate}
    }
    try{await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body})}catch{}
   });
   const page=await context.newPage();pages.push(page);page.on('pageerror',e=>errors.push(e.message));
   const response=await page.goto('https://studio.veyrost.com'+(token?'/profile':'/developers'));
   assert.match(response.headers()['content-security-policy'],/script-src 'self'/);
   assert.equal(response.headers()['content-security-policy'].includes('unsafe-inline'),false);
   await idle(page);
  }
  const [a,b,c,anon]=pages,maximumUsername='maximum-'+'x'.repeat(24);assert.equal(maximumUsername.length,32);
  assert.match(await a.locator('#content').textContent(),/@developer-one/);
  assert.match(await b.locator('#content').textContent(),/@developer-two/);
  // A language change is a presentation action, not a save, publish, or discard.
  async function keepPrivateTyping(page,fields,editing){
   await page.setViewportSize({width:320,height:780});
   const captured=[],listen=req=>captured.push(req.url());page.on('request',listen);
   await page.locator('#language').focus();
   try{
    for(const lang of ['tg','ru','en']){
     await page.locator('#language').selectOption(lang);
     const form=page.locator('#content form').first();
     for(const [key,expected] of Object.entries(fields))assert.equal(await form.locator('[name="'+key+'"]').inputValue(),expected,'typed '+key+' survives '+lang);
     assert.equal(await page.evaluate(()=>document.activeElement.id),'language');
     if(editing){
      assert.equal(await page.locator('#publish-submit').isDisabled(),true);
      assert.equal(await page.locator('input[name="confirmation"]').inputValue(),'');
      assert.equal(await page.locator('#publication-preview pre').textContent()===fields.biography,false);
     }
    }
    assert.deepEqual(captured,[]);
    assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
   }finally{page.off('request',listen)}
  }
  const create=c.getByRole('group',{name:'Create private profile',exact:true});
  await create.getByLabel(/Permanent username/).fill(maximumUsername);
  await create.getByLabel('Display name',{exact:true}).fill('Third developer');
  await create.getByLabel('Biography',{exact:true}).fill('Private third profile');
  await keepPrivateTyping(c,{username:maximumUsername,displayName:'Third developer',biography:'Private third profile'},false);
  assert.equal((await app.store.run(users[2],{action:'get'})).profile,null);
  await create.getByRole('button',{name:'Create private profile',exact:true}).click();await idle(c);
  assert.ok((await c.locator('#content').textContent()).includes('@'+maximumUsername));
  assert.match(await anon.locator('#content').textContent(),/No published profiles/);
  const publicFetch=(page,path)=>page.evaluate(async path=>{const r=await fetch(path,{credentials:'omit',cache:'no-store'});return {status:r.status,body:await r.json(),cache:r.headers.get('cache-control')}},path);
  const hidden=await publicFetch(anon,'/api/developers/developer-one'),missing=await publicFetch(anon,'/api/developers/unknown-person');
  assert.deepEqual(hidden,missing);assert.equal(hidden.status,404);assert.match(hidden.cache,/no-store/);
  const maximumConsent=c.getByRole('group',{name:'Publish saved profile',exact:true});
  await maximumConsent.getByLabel('Type exactly: PUBLISH '+maximumUsername,{exact:true}).fill('PUBLISH '+maximumUsername);
  assert.equal(await maximumConsent.locator('input').inputValue(),'PUBLISH '+maximumUsername);
  await maximumConsent.getByRole('button',{name:'Publish saved profile',exact:true}).click();await idle(c);
  assert.equal((await publicFetch(anon,'/api/developers/'+maximumUsername)).body.profile.username,maximumUsername);
  await c.getByRole('button',{name:'Withdraw profile',exact:true}).click();await idle(c);
  assert.equal((await publicFetch(anon,'/api/developers/'+maximumUsername)).status,404);
  console.log('PASS maximum 32-character username and exact 40-character typed publication through Chromium and PostgreSQL');


  const unchangedDraft=(await app.store.run(users[0],{action:'get'})).profile;
  const editor=a.getByRole('group',{name:'Edit private draft',exact:true});
  await editor.getByLabel('Display name',{exact:true}).fill('Public <img src=x onerror=window.profileXss=1>');
  await editor.getByLabel('Biography',{exact:true}).fill('Published literal <script>window.profileXss=1</script>');
  assert.equal(await a.locator('#publish-submit').isDisabled(),true);
  // Never restore a confirmation with the editable draft fields.
  await a.locator('input[name="confirmation"]').fill('PUBLISH developer-one');
  await keepPrivateTyping(a,{displayName:await editor.getByLabel('Display name',{exact:true}).inputValue(),biography:await editor.getByLabel('Biography',{exact:true}).inputValue()},true);
  assert.deepEqual((await app.store.run(users[0],{action:'get'})).profile,unchangedDraft);
  console.log('PASS 320px private profile: create/edit typing retained through TG/RU/EN; keyboard focus and dirty guard preserved, no requests/storage, saved data unchanged');
  await editor.getByRole('button',{name:'Save private draft',exact:true}).click();await idle(a);
  assert.equal(await a.locator('#publication-preview img,#publication-preview script').count(),0);
  const publish=a.getByRole('group',{name:'Publish saved profile',exact:true});
  await publish.getByLabel('Type exactly: PUBLISH developer-one',{exact:true}).fill('PUBLISH developer-one');
  await publish.getByRole('button',{name:'Publish saved profile',exact:true}).focus();await a.keyboard.press('Enter');await idle(a);
  await anon.getByRole('button',{name:'Refresh',exact:true}).click();await idle(anon);
  await anon.getByRole('link',{name:'Open profile',exact:true}).click();await idle(anon);
  assert.match(await anon.locator('#content').textContent(),/Published literal/);
  assert.equal(await anon.locator('#content script,#content img').count(),0);
  assert.equal(await anon.evaluate(()=>window.profileXss),undefined);
  const published=(await publicFetch(anon,'/api/developers/developer-one')).body;
  assert.deepEqual(Object.keys(published.profile).sort(),['biography','displayName','username']);
  assert.equal(JSON.stringify(published).includes(users[0].ownerId),false);

  await a.getByRole('group',{name:'Edit private draft',exact:true}).getByLabel('Display name',{exact:true}).fill('Private next name');
  await a.getByRole('group',{name:'Edit private draft',exact:true}).getByLabel('Biography',{exact:true}).fill('Private next draft fixture@example.invalid');
  await a.getByRole('group',{name:'Edit private draft',exact:true}).getByRole('button',{name:'Save private draft',exact:true}).click();await idle(a);
  await anon.getByRole('button',{name:'Refresh',exact:true}).click();await idle(anon);
  assert.equal((await anon.locator('#content').textContent()).includes('Private next'),false);
  assert.deepEqual((await publicFetch(anon,'/api/developers/developer-one')).body,published);
  // A second real session edit changes the revision; the stale UI cannot publish
  // a new snapshot while claiming consent for the old one.
  const actor=app.store,old=(await actor.run(users[0],{action:'get'})).profile;
  await actor.run(users[0],{action:'save',revision:old.revision,expectedUsername:old.username,displayName:old.displayName,biography:'Concurrent private edit'});
  await a.getByRole('group',{name:'Publish saved profile',exact:true}).getByLabel('Type exactly: PUBLISH developer-one',{exact:true}).fill('PUBLISH developer-one');
  await a.locator('#publish-submit').click();
  await a.waitForFunction(()=>document.getElementById('status').textContent.includes('profile or username changed'));
  assert.deepEqual((await publicFetch(anon,'/api/developers/developer-one')).body,published);
  await a.getByRole('button',{name:'Refresh',exact:true}).click();await idle(a);
  assert.equal(await a.locator('header a').getAttribute('href'),'/');
  const viewedA=(await actor.run(users[0],{action:'get'})).profile;
  let viewedB=(await actor.run(users[1],{action:'get'})).profile;
  assert.ok(viewedB.revision<viewedA.revision);
  while(viewedB.revision<viewedA.revision-1){
   viewedB=(await actor.run(users[1],{action:'save',revision:viewedB.revision,expectedUsername:viewedB.username,
    displayName:viewedB.displayName,biography:viewedB.biography})).profile;
  }
  viewedB=(await actor.run(users[1],{action:'publish',revision:viewedB.revision,confirmation:'PUBLISH '+viewedB.username})).profile;
  assert.equal(viewedB.revision,viewedA.revision);assert.equal(viewedB.published,true);
  const switchCookie=token=>contexts[0].addCookies([{name:'__Host-studio-session',value:token,url:'https://studio.veyrost.com',secure:true,httpOnly:true,sameSite:'Lax'}]);
  await switchCookie(tokens[1]);
  await a.getByRole('group',{name:'Edit private draft',exact:true}).getByLabel('Biography',{exact:true}).fill('WRONG-ACTOR-DRAFT must not replace profile B');
  await a.getByRole('group',{name:'Edit private draft',exact:true}).getByRole('button',{name:'Save private draft',exact:true}).click();
  await a.waitForFunction(()=>document.getElementById('status').textContent.includes('profile or username changed'));
  assert.deepEqual((await actor.run(users[1],{action:'get'})).profile,viewedB);
  await a.getByRole('button',{name:'Withdraw profile',exact:true}).click();
  await a.waitForFunction(()=>document.getElementById('status').textContent.includes('profile or username changed'));
  assert.deepEqual((await actor.run(users[1],{action:'get'})).profile,viewedB);
  assert.deepEqual((await publicFetch(anon,'/api/developers/'+viewedB.username)).body.profile,viewedB.publicProfile);
  await switchCookie(tokens[0]);
  await actor.run(users[1],{action:'withdraw',revision:viewedB.revision,expectedUsername:viewedB.username});
  await a.getByRole('button',{name:'Refresh',exact:true}).click();await idle(a);
  assert.deepEqual((await actor.run(users[0],{action:'get'})).profile,viewedA);
  console.log('PASS equal-revision cross-tab Account cookie switch cannot overwrite or withdraw another viewed profile');
  await a.getByRole('button',{name:'Withdraw profile',exact:true}).click();await idle(a);
  assert.equal((await publicFetch(anon,'/api/developers/developer-one')).status,404);
  await anon.getByRole('button',{name:'Refresh',exact:true}).click();
  await anon.waitForFunction(()=>document.getElementById('status').textContent.includes('profile is unavailable'));
  assert.equal(await anon.locator('#content').textContent(),'');
  console.log('PASS actual Chromium/PostgreSQL private creation, typed publication, saved-only snapshot, stale-consent denial, anonymous allowlist and withdrawal');

  for(const lang of ['tg','ru','en']){
   await a.locator('#language').selectOption(lang);
   assert.equal(await a.locator('html').getAttribute('lang'),lang);
   for(const width of [320,390,768,1280]){await a.setViewportSize({width,height:900});assert.equal(await a.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)}
   const audit=await a.evaluate(()=>axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}}));
   assert.deepEqual(audit.violations.map(v=>({id:v.id,nodes:v.nodes.length})),[]);
  }
  assert.equal(await a.evaluate(()=>localStorage.length+sessionStorage.length),0);
  let enter,release;const entered=new Promise(r=>{enter=r}),gate=new Promise(r=>{release=r});hold={enter,gate};
  const gets=privateGets;await a.getByRole('button',{name:'Refresh',exact:true}).click();await entered;
  await a.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide')));
  assert.equal(await a.locator('#content').textContent(),'');
  await a.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
  await idle(a);assert.ok(privateGets>=gets+2);
  release();await a.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  assert.equal(await a.getByRole('button',{name:'Refresh',exact:true}).isEnabled(),true);
  active.delete(users[1].sessionId);await b.getByRole('button',{name:'Refresh',exact:true}).click();
  await b.waitForFunction(()=>document.getElementById('status').textContent.includes('Access denied'));
  assert.equal(await b.locator('#content').textContent(),'');active.add(users[1].sessionId);
  admitted=false;assert.equal((await publicFetch(anon,'/api/developers?query=&after=')).status,429);admitted=true;
  assert.equal(external,0);assert.deepEqual(errors,[]);
  console.log('PASS profiles TG/RU/EN, four widths, axe, keyboard, late-response restoration, revoked session and separate public admission');
 }finally{for(const context of contexts)await context.close();await browser.close()}
}
