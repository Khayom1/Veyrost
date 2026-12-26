import assert from 'node:assert/strict';

const viewports = [
  { width: 320, height: 568 },     // small phone
  { width: 667, height: 375 },     // phone rotated mid-edit
  { width: 768, height: 1024 },    // tablet portrait
  { width: 1024, height: 768 },    // tablet landscape
  { width: 1440, height: 900 },    // wide desktop window
  { width: 360, height: 800 },     // back to phone
];
const ready = page => page.waitForFunction(() => document.documentElement.dataset.studioReady === 'true');
const longPath = 'src/' + 'long-filename-'.repeat(6) + 'view.txt';
const fixture = {name:'Reflow ёддошт', active:longPath, files:[
  {path:'README.md',source:'read me'},
  {path:longPath,source:'editable'},
]};

async function assertReachable(locator, label) {
  // Horizontal programmatic scrolling could hide a broken layout. Check the
  // element's natural horizontal position *before* letting Playwright click.
  const metrics = await locator.evaluate(el => {
    const r = el.getBoundingClientRect();
    return {left:r.left, right:r.right, width:r.width, height:r.height, viewport:document.documentElement.clientWidth};
  });
  assert.ok(metrics.width > 0 && metrics.height > 0 && metrics.left >= -1 && metrics.right <= metrics.viewport+1,
    label+' off-screen: '+JSON.stringify(metrics));
  // Real pointer hit test, not just computed visibility. Scroll vertically as
  // a person may, keeping long pages, short landscape and sticky headers honest.
  await locator.click({trial:true,timeout:4000});
}

/** Exercise real navigation + IndexedDB; no login, backend, provider or network writes. */
export async function runStudioEditorReflowSmoke(browser, worker, origin) {
  for (const [language, hasTouch] of [['tg',true], ['ru',false], ['en',false]]) {
    const context = await browser.newContext({viewport:viewports[0],hasTouch,serviceWorkers:'block'});
    const errors=[], writes=[];
    try {
      const page=await context.newPage();
      page.on('pageerror',error=>errors.push(error.message));
      await context.route('**/*',async route=>{
        const request=route.request(), url=new URL(request.url());
        if (!['GET','HEAD'].includes(request.method())) writes.push(request.method()+' '+url.pathname);
        if (url.origin!==origin || !['GET','HEAD'].includes(request.method())) return route.abort();
        const response=await worker.fetch(new Request(request.url(),{method:request.method()}),{});
        return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
      });
      await page.goto(origin+'/'); await ready(page);
      await page.locator('#language').selectOption(language);
      await page.locator('#backup-options summary').click();
      page.on('dialog',dialog=>dialog.accept());
      await page.locator('#restore').setInputFiles({name:'reflow.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fixture))});
      await page.waitForFunction(name=>document.getElementById('project-stat').textContent===name,fixture.name);
      await page.locator('#open-editor').click();
      const source=page.locator('#source'), toggle=page.locator('#toggle-explorer');
      assert.equal(await toggle.getAttribute('aria-controls'),'explorer');
      assert.equal(await toggle.getAttribute('aria-expanded'),'false','compact editor starts with Files closed');
      await toggle.click();
      assert.equal(await toggle.getAttribute('aria-expanded'),'true');
      assert.equal(await page.evaluate(()=>document.activeElement?.tagName),'BUTTON','opening Files does not focus a text field');
      await page.keyboard.press('Escape');
      assert.equal(await toggle.getAttribute('aria-expanded'),'false','Escape dismisses Files on mobile');
      assert.equal(await toggle.evaluate(e=>e===document.activeElement),true,'Escape returns focus to Files');
      const line='Салом, ҷаҳон!\n'+'very-long-code-line'.repeat(60)+'\nконец';
      await source.fill(line);
      await source.evaluate(el=>el.setSelectionRange(2,10,'forward'));
      for (const viewport of viewports) {
        await page.setViewportSize(viewport);
        // Wait for CSS layout and resize handlers, not fixed timer sleeps.
        await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
        const label=language+' '+viewport.width+'x'+viewport.height;
        assert.equal(await page.locator('html').getAttribute('lang'),language,label+' locale');
        assert.equal(await page.locator('#active-file').textContent(),longPath,label+' active file');
        assert.equal(await source.inputValue(),line,label+' unsaved text');
        assert.deepEqual(await source.evaluate(e=>[e.selectionStart,e.selectionEnd]),[2,10],label+' selection');
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1),true,label+' document overflow');
        await assertReachable(toggle,label+' file switch');
        await assertReachable(source,label+' editor');
        await assertReachable(page.locator('#editor-device-save'),label+' device save');
        assert.equal(await toggle.getAttribute('aria-expanded'),String(viewport.width>760),label+' independent compact/wide defaults');
        assert.equal(await toggle.getAttribute('aria-expanded'),String(await page.locator('#explorer').isVisible()),label+' explorer state');
      }
      // Check file switching and IndexedDB round-trip, not only CSS geometry.
      if (!await page.locator('#explorer').isVisible()) await toggle.click();
      await page.locator('#file-list .file-button').filter({hasText:'README.md'}).click();
      assert.equal(await source.inputValue(),'read me');
      assert.equal(await toggle.getAttribute('aria-expanded'),'false','selecting a file returns phone to editing');
      assert.equal(await source.evaluate(e=>e===document.activeElement),true,'focus on editor after file selection');
      if (!await page.locator('#explorer').isVisible()) await toggle.click();
      await page.locator('#file-list .file-button').filter({hasText:longPath}).click();
      assert.equal(await source.inputValue(),line);
      await page.locator('#editor-device-save').click();
      await page.waitForFunction(name=>Array.from(document.querySelectorAll('#device-list .project-row')).some(row=>row.textContent.includes(name)),fixture.name);
      await page.reload(); await ready(page);
      // Restore through the normal Projects UI after a *new* document loads.
      await page.locator('#language').selectOption('en');
      const row=page.locator('#device-list .project-row').filter({hasText:fixture.name});
      await row.getByRole('button',{name:'Open',exact:true}).click();
      await source.waitFor();
      assert.equal(await page.locator('#active-file').textContent(),longPath);
      assert.equal(await source.inputValue(),line,'saved content after reload');
      assert.deepEqual(errors,[]); assert.deepEqual(writes,[]);
      console.log('PASS Studio editor: 6 viewport transitions, unsaved selection, local save and reopen, '+language);
    } finally { await context.close(); }
  }
}
