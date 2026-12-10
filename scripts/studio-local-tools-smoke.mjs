import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
export async function runStudioLocalToolsSmoke(browser,worker,origin){
 for(const viewport of [{width:390,height:844},{width:1280,height:800}]){
 const context=await browser.newContext({viewport});try{
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',async route=>{const r=route.request(),u=new URL(r.url());if(u.origin!==origin||r.method()!=='GET')return route.abort();const response=await worker.fetch(new Request(u.href),{});return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())})});
 await page.goto(origin+'/');await page.waitForFunction(()=>document.documentElement.dataset.studioReady==='true');await page.locator('#language').selectOption('en');await page.locator('#open-editor').click();
 const manifest={dependencies:{demo:'1.0.0'}},lock={lockfileVersion:3,packages:{'':manifest,'node_modules/demo':{version:'1.0.0'}}};
 const workspace={name:'Local tools fixture',active:'main.sql',files:[{path:'main.sql',source:"select ';';\nselect 2;"},{path:'README.md',source:'# Heading\n<img src=x>'},{path:'package.json',source:JSON.stringify(manifest)},{path:'package-lock.json',source:JSON.stringify(lock)}]};
 page.on('dialog',d=>d.accept());await page.locator('#backup-options summary').click();await page.locator('#restore').setInputFiles({name:'tools.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(workspace))});await page.waitForFunction(()=>document.getElementById('project-stat').textContent==='Local tools fixture');
 await page.locator('#syntax-panel summary').click();assert.equal(await page.locator('#syntax-source').textContent(),workspace.files[0].source);assert.ok(await page.locator('#syntax-source .syntax-keyword').count()>0);
 await page.locator('#sql-panel summary').click();await page.locator('#sql-list button').last().click();assert.equal(await page.locator('#source').evaluate(x=>x.selectionStart),12);
 await page.locator('#file-list button').filter({hasText:'README.md'}).click();await page.locator('#run-preview').click();assert.equal(await page.locator('#preview-content h1').textContent(),'Heading');assert.equal(await page.locator('#preview-content img').count(),0);
 const tools=async()=>{if(await page.locator('#menu').isVisible())await page.locator('#menu').click();await page.locator('#nav button[data-page=tools]').click()};
 await tools();await page.locator('#secret-scan').click();assert.match(await page.locator('#secret-status').textContent(),/No matches/);
 await page.locator('#npm-inventory-scan').click();const download=page.waitForEvent('download');await page.locator('#npm-sbom').click();const f=await download;assert.equal(JSON.parse(await readFile(await f.path(),'utf8')).components[0].name,'demo');
 const advisory=[{id:'OSV-fixture',affected:[{package:{ecosystem:'npm',name:'demo'},versions:['1.0.0']}]}];await page.locator('#advisory-import').setInputFiles({name:'advisory.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(advisory))});await page.locator('#advisory-results').waitFor();assert.match(await page.locator('#advisory-results').textContent(),/OSV-fixture · demo@1.0.0/);assert.deepEqual(errors,[]);console.log('PASS Studio six local tool workflows',viewport);
 }finally{await context.close()}}
}
