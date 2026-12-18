import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
export async function runStudioDependencySmoke(browser,worker,origin){
 for(const viewport of [{width:390,height:844},{width:1280,height:800}]){
  const context=await browser.newContext({viewport});
  try{
   const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/*',async route=>{const request=route.request(),url=new URL(request.url());if(url.origin!==origin||request.method()!=='GET')return route.abort();const response=await worker.fetch(new Request(url.href),{});return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())})});
   await page.goto(origin+'/');await page.waitForFunction(()=>document.documentElement.dataset.studioReady==='true');await page.locator('#language').selectOption('en');
   const manifest={dependencies:{demo:'^1.0.0'}},lock={lockfileVersion:3,packages:{'':manifest,'node_modules/demo':{version:'1.0.0',resolved:'https://registry.example.invalid/demo.tgz',integrity:'sha512-YQ=='}}};
   const workspace={name:'Dependency fixture',active:'package.json',files:[{path:'package.json',source:JSON.stringify(manifest)},{path:'package-lock.json',source:JSON.stringify(lock)}]};
   await page.locator('#backup-options summary').click();page.on('dialog',d=>d.accept());await page.locator('#restore').setInputFiles({name:'npm.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(workspace))});
   await page.waitForFunction(()=>document.getElementById('project-stat').textContent==='Dependency fixture');
   const openTools=async()=>{if(await page.locator('#menu').isVisible())await page.locator('#menu').click();await page.locator('#nav button[data-page=tools]').click()};
   await openTools();await page.locator('#npm-inventory-scan').click();
   assert.match(await page.locator('#npm-inventory-status').textContent(),/inspected · 1 declared · 1 locked/);
   assert.match(await page.locator('#npm-inventory-result').textContent(),/demo@1.0.0/);
   const event=page.waitForEvent('download');await page.locator('#npm-inventory-export').click();const file=await event;
   const report=JSON.parse(await readFile(await file.path(),'utf8'));assert.equal(report.packages[0].name,'demo');assert.equal(report.packages[0].version,'1.0.0');assert.equal(JSON.stringify(report).includes('registry.example.invalid'),false);
   const bomEvent=page.waitForEvent('download');await page.locator('#npm-sbom').click();const bomFile=await bomEvent;
   assert.equal(bomFile.suggestedFilename(),'veyrost-sbom.cdx.json');
   const bom=JSON.parse(await readFile(await bomFile.path(),'utf8'));
   assert.equal(bom.bomFormat,'CycloneDX');assert.equal(bom.specVersion,'1.7');
   const root=bom.metadata.component['bom-ref'];
   assert.deepEqual(bom.dependencies,[{ref:root,dependsOn:['pkg:npm/demo@1.0.0']}]);
   assert.deepEqual(bom.compositions,[{aggregate:'incomplete',dependencies:[root]}]);
   assert.doesNotMatch(JSON.stringify(bom),/registry.example.invalid|Dependency fixture|sha512|\^1/);
   await page.locator('.workspace-tabs [data-jump=editor]').click();await page.locator('#source').fill('{"dependencies":{"other":"1.0.0"}}');
   await openTools();assert.equal(await page.locator('#npm-inventory-export').isDisabled(),true);assert.equal(await page.locator('#npm-inventory-result').isVisible(),false);assert.equal(await page.locator('#npm-sbom').isDisabled(),true);
   await page.locator('#npm-inventory-scan').click();assert.match(await page.locator('#npm-inventory-result').textContent(),/manifest-lock-declaration-mismatch/);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);assert.deepEqual(errors,[]);
   console.log('PASS Studio local npm dependency inventory, CycloneDX direct-root graph and stale-state guard',viewport);
  }finally{await context.close()}
 }
}
