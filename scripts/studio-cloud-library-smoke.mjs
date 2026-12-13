import assert from 'node:assert/strict';

// All provider traffic is intercepted. Fixtures contain no real account or project data.
export async function runCloudLibrarySmoke(browser,worker,origin){
 const sdk=String.raw`
 export function createClient(){
  const user={id:'00000000-0000-4000-8000-000000000001',email_confirmed_at:'2026-12-01',is_anonymous:false};
  const initial=[
   {slot:1,name:'Alpha API',updated_at:'2026-12-08T00:00:00Z'},
   {slot:2,name:'Beta API',updated_at:'2026-12-09T00:00:00Z'},
   {slot:3,name:'Лоиҳаи Нав',updated_at:'2026-12-10T00:00:00Z'}
  ].map(r=>({...r,revision:1,project_id:'00000000-0000-4000-8000-00000000000'+(r.slot+1)}));
  let rows=initial,mode='normal',writes=0,queries=[],pending=[];
  const copy=v=>JSON.parse(JSON.stringify(v));
  window.__cloudLibraryFixture={
   queries,pending,initial:copy(initial),setRows:value=>{rows=copy(value)},
   mode:value=>{mode=value},writes:()=>writes,
   resolve:(index,value)=>pending[index].resolve(copy(value)),
   reject:index=>pending[index].reject(new Error('fixture unavailable'))
  };
  return {auth:{
   onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),
   signInWithPassword:async()=>({error:null}),getUser:async()=>({data:{user},error:null}),
   mfa:{getAuthenticatorAssuranceLevel:async()=>({data:{currentLevel:'aal2'},error:null})},
   signOut:async()=>({error:null})
  },from:table=>({
   select:columns=>({eq:(column,owner)=>({order:order=>{
    queries.push({table,columns,column,owner,order});
    if(table!=='studio_projects'||column!=='owner_id'||owner!==user.id)throw new Error('fixture owner scope');
    if(mode==='deferred')return new Promise((resolve,reject)=>pending.push({resolve,reject}));
    if(mode==='failure')return Promise.resolve({data:null,error:{message:'fixture unavailable'}});
    return Promise.resolve({data:copy(rows),error:null});
   }})}),
   insert:payload=>({select:()=>({single:async()=>{
    writes++;
    const row={project_id:'00000000-0000-4000-8000-000000000009',slot:payload.slot,name:payload.name,revision:1,updated_at:payload.updated_at};
    rows=[...rows,row];return {data:row,error:null};
   }})})
  })};
 }
 `;
 for(const viewport of [{width:390,height:844},{width:1280,height:800}]){
  const context=await browser.newContext({viewport,hasTouch:viewport.width<500});
  try{
   const page=await context.newPage(),errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.origin==='https://cdn.jsdelivr.net'&&url.pathname.includes('@supabase/supabase-js'))return route.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:sdk});
    if(url.origin!==origin||req.method()!=='GET')return route.abort();
    const response=await worker.fetch(new Request(url.href),{});
    return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
   });
   await page.goto(origin+'/');
   await page.waitForFunction(()=>document.documentElement.dataset.studioReady==='true');
   await page.locator('#language').selectOption('en');
   const projects=()=>page.locator('.workspace-tabs [data-jump=projects]').click();
   const login=async()=>{
    await page.locator('#account-nav').click();
    await page.waitForFunction(()=>!document.getElementById('login-submit').disabled);
    await page.locator('#email').fill('fixture@example.invalid');
    await page.locator('#password').fill('fixture-only-password');
    await page.locator('#login-submit').click();
    await page.waitForFunction(()=>document.getElementById('auth-status').textContent.includes('MFA active'));
    await projects();
   };
   const count=async(expected)=>page.waitForFunction(expected=>document.getElementById('cloud-list-count').textContent.endsWith(expected),expected);
   const names=()=>page.locator('#cloud-list .project-row > span:first-child').evaluateAll(items=>items.map(el=>el.firstChild.textContent));
   const dbNames=()=>page.locator('#database-list .project-row > span:first-child').evaluateAll(items=>items.map(el=>el.firstChild.textContent));
   const queryCount=()=>page.evaluate(()=>window.__cloudLibraryFixture.queries.length);
   const pendingCount=n=>page.waitForFunction(n=>window.__cloudLibraryFixture.pending.length===n,n);
   const mode=value=>page.evaluate(value=>window.__cloudLibraryFixture.mode(value),value);
   assert.equal(await page.locator('#cloud-library-controls').isVisible(),false);
   await login();await count('3 / 3');
   assert.deepEqual(await names(),['Лоиҳаи Нав','Beta API','Alpha API']);
   const queries=await queryCount();
   await page.locator('#cloud-sort').selectOption('oldest');
   assert.deepEqual(await names(),['Alpha API','Beta API','Лоиҳаи Нав']);
   await page.locator('#cloud-sort').selectOption('name');
   assert.deepEqual((await names()).filter(n=>n.includes('API')),['Alpha API','Beta API']);
   await page.locator('#cloud-filter').fill('  API ALPHA  ');await count('1 / 3');
   assert.deepEqual(await names(),['Alpha API']);
   assert.equal((await dbNames()).length,3,'database list must remain unfiltered');
   await page.locator('#cloud-filter').fill('ЛОИҲАИ');await count('1 / 3');
   assert.deepEqual(await names(),['Лоиҳаи Нав']);
   await page.locator('#cloud-filter').fill('missing');await count('0 / 3');
   assert.match(await page.locator('#cloud-list').textContent(),/No matching projects/);
   for(const lang of ['tg','ru','en']){
    await page.locator('#language').selectOption(lang);
    assert.equal(await page.locator('html').getAttribute('lang'),lang);
    assert.ok((await page.locator('label[for=cloud-filter]').textContent()).trim());
    await count('0 / 3');
   }
   assert.equal(await queryCount(),queries,'local filtering must not query provider');
   await page.locator('#cloud-filter').fill('');await page.locator('#cloud-sort').selectOption('newest');
   await mode('failure');await page.locator('#reload-cloud').click();
   await page.waitForFunction(()=>document.getElementById('cloud-library-controls').hidden);
   assert.deepEqual(await names(),[]);assert.deepEqual(await dbNames(),[]);
   assert.match(await page.locator('#cloud-list').textContent(),/Cloud connection unavailable/);
   await mode('normal');await page.evaluate(()=>window.__cloudLibraryFixture.setRows([]));
   await page.locator('#reload-cloud').click();await count('0 / 0');
   assert.match(await page.locator('#cloud-list').textContent(),/No cloud projects/);
   await page.evaluate(()=>window.__cloudLibraryFixture.setRows(window.__cloudLibraryFixture.initial));
   await mode('deferred');await page.locator('#reload-cloud').click();await pendingCount(1);
   await page.locator('#reload-cloud').click();await pendingCount(2);
   await page.evaluate(()=>window.__cloudLibraryFixture.resolve(1,{data:window.__cloudLibraryFixture.initial,error:null}));
   await count('3 / 3');
   await page.evaluate(()=>window.__cloudLibraryFixture.resolve(0,{data:[],error:null}));
   assert.deepEqual(await names(),['Лоиҳаи Нав','Beta API','Alpha API']);
   // A save preflight locks manual refresh controls until the write has completed.
   await page.locator('#open-editor').click();await page.locator('#project-name').fill('Fixture save');
   await page.locator('#save-cloud').click();await pendingCount(3);
   assert.equal(await page.locator('#reload-cloud').isDisabled(),true);
   assert.equal(await page.locator('#db-refresh').isDisabled(),true);
   assert.equal(await page.locator('#check-integrations').isDisabled(),true);
   await page.evaluate(()=>{window.__cloudLibraryFixture.mode('normal');window.__cloudLibraryFixture.resolve(2,{data:window.__cloudLibraryFixture.initial,error:null})});
   await page.waitForFunction(()=>window.__cloudLibraryFixture.writes()===1&&!document.getElementById('reload-cloud').disabled);
   await projects();await count('4 / 4');
   await page.locator('#cloud-filter').fill('fixture');await page.locator('#cloud-sort').selectOption('oldest');
   await page.locator('#account-nav').click();
   page.on('dialog',dialog=>dialog.accept());
   await page.locator('#sign-out').click();
   await page.waitForFunction(()=>document.getElementById('sign-out').hidden);
   await projects();assert.equal(await page.locator('#cloud-library-controls').isVisible(),false);
   assert.deepEqual(await names(),[]);assert.deepEqual(await dbNames(),[]);
   assert.equal(await page.locator('#cloud-filter').inputValue(),'');
   assert.equal(await page.locator('#cloud-sort').inputValue(),'newest');
   await login();await count('4 / 4');
   assert.equal(await page.locator('#cloud-filter').inputValue(),'');
   assert.equal(await page.locator('#cloud-sort').inputValue(),'newest');
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),true);
   assert.deepEqual(errors,[]);
   console.log('PASS Studio authenticated mock cloud library, stale refresh and save isolation',viewport);
  }finally{await context.close()}
 }
}
