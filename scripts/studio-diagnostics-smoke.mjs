import assert from 'node:assert/strict';
export async function runStudioDiagnosticsSmoke(browser,worker,origin){
 for(const viewport of [{width:390,height:844},{width:1280,height:800}]){
  const context=await browser.newContext({viewport});try{
   const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/*',async route=>{const r=route.request(),u=new URL(r.url());if(u.origin!==origin||r.method()!=='GET')return route.abort();const response=await worker.fetch(new Request(u.href),{});return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())})});
   await page.goto(origin+'/');await page.waitForFunction(()=>document.documentElement.dataset.studioReady==='true');await page.locator('#language').selectOption('en');await page.locator('#open-editor').click();
   await page.locator('#source').fill('first\n<<<<<<< source\nlast \n');
  if(await page.locator('#toggle-explorer').getAttribute('aria-expanded')==='false')await page.locator('#toggle-explorer').click();
   await page.locator('#file-diagnostics summary').click();await page.locator('#diagnostics-refresh').click();
   const marker=page.locator('#diagnostics-list button').filter({hasText:'Possible merge conflict marker'});await marker.waitFor();await marker.click();assert.equal(await page.locator('#source').evaluate(e=>e.selectionStart),6);
   await page.locator('#source').fill('clean\n');assert.equal(await page.locator('#diagnostics-list button').count(),0);await page.locator('#diagnostics-refresh').click();assert.match(await page.locator('#diagnostics-status').textContent(),/No findings/);assert.deepEqual(errors,[]);
   console.log('PASS Studio local diagnostics and stale result invalidation',viewport)
  }finally{await context.close()}
 }
}
