import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

export async function runStudioWorkspacePreflightSmoke(browser,worker,origin){
 for(const viewport of [{width:390,height:844},{width:1280,height:800}]){
  const context=await browser.newContext({viewport,acceptDownloads:true,hasTouch:viewport.width<500});
  try{
   const page=await context.newPage(),errors=[],requests=[];
   let offlineChecks=false;
   page.on('pageerror',error=>errors.push(error.message));
   await page.route('**/*', async route=>{
    const r=route.request(),url=new URL(r.url());
    if(offlineChecks){requests.push([r.method(),url.origin,url.pathname]);return route.abort()}
    if(r.method()!=='GET'||url.origin!==origin)return route.abort();
    const result=await worker.fetch(new Request(url.href),{});
    return route.fulfill({status:result.status,headers:Object.fromEntries(result.headers),body:Buffer.from(await result.arrayBuffer())})
   });
   await page.goto(origin+'/');
   await page.waitForFunction(()=>document.documentElement.dataset.studioReady==='true');
   await page.locator('#language').selectOption('en');
   const files=[{path:'private-config.JSON',source:'{"private":"do-not-export-private-source"'},{path:'merge.txt',source:'<<<<<<< HEAD\na\n=======\nb\n>>>>>>> test\n'}];
   const workspace={name:'Do not export private project name',active:files[0].path,files};
   page.on('dialog',dialog=>dialog.accept());
   await page.locator('#backup-options summary').click();
   await page.locator('#restore').setInputFiles({name:'fixture.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(workspace))});
   await page.waitForFunction(expected=>document.getElementById('project-stat').textContent===expected,workspace.name);
   const tools=async()=>{
    if(await page.locator('#menu').isVisible())await page.locator('#menu').click();
    await page.locator('#nav button[data-page=tools]').click()
   };
   const status=page.locator('#audit-result'),exportButton=page.locator('#audit-export');
   const exportText=async()=>{
    const event=page.waitForEvent('download');
    await exportButton.click();
    const download=await event;
    assert.equal(download.suggestedFilename(),'veyrost-workspace-preflight.json');
    return readFile(await download.path(),'utf8')
   };
   await tools();
   offlineChecks=true;
   assert.equal(await exportButton.isDisabled(),true);
   await page.locator('#audit').click();
   assert.match(await status.textContent(),/^Fail\n/);
   assert.match(await status.textContent(),/JSON syntax: Fail \(1\)/);
   assert.match(await status.textContent(),/Git conflict markers: Fail \(1\)/);
   const failure=await exportText();
   const failed=JSON.parse(failure);
   assert.equal(failed.format,'veyrost-workspace-preflight-v1');
   assert.equal(failed.scope,'local-static');
   assert.equal(failed.outcome,'fail');
   assert.equal(failed.files,2);
   assert.doesNotMatch(failure,/private|merge\.txt|<<<<<<<|HEAD/i);
   assert.equal(await exportText(),failure,'same snapshot exports identical bytes');
   await page.locator('#language').selectOption('tg');
   assert.match(await status.textContent(),/^Нагузашт\n/);
   assert.equal(await exportText(),failure,'locale does not change machine report');
   await page.locator('#language').selectOption('ru');
   assert.match(await status.textContent(),/^Не пройдено\n/);
   await page.locator('#language').selectOption('en');
   await page.locator('#audit-files button').filter({hasText:'JSON syntax'}).click();
   assert.equal(await page.locator('#source').inputValue(),files[0].source);
   await page.locator('#source').fill('{"ok":true}\n');
   assert.equal(await exportButton.isDisabled(),true);
   await tools();
   assert.match(await status.textContent(),/Run the checks again/);
   await page.locator('#audit').click();
   assert.match(await status.textContent(),/JSON syntax: Pass/);
   await page.locator('#audit-files button').filter({hasText:'Git conflict markers'}).click();
   assert.equal(await page.locator('#source').inputValue(),files[1].source);
   await page.locator('#source').fill('resolved\n');
   await tools();
   await page.locator('#audit').click();
   assert.equal(JSON.parse(await exportText()).outcome,'pass');
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
   assert.deepEqual(errors,[]);
   assert.deepEqual(requests,[],'preflight, file navigation, edits and report do not make network requests');
   console.log('PASS structured Studio workspace preflight',viewport);
  }finally{await context.close()}
 }
}
