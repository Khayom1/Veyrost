import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdtemp, mkdir, writeFile, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import worker from '../studio/ide-worker.mjs';
import {runCloudLibrarySmoke} from './studio-cloud-library-smoke.mjs';

const origin='https://studio.veyrost.com';
const js=await (await worker.fetch(new Request(origin+'/studio.js'),{})).text();
const zip=new Function(js.slice(js.indexOf('function zipProject(files)'),js.indexOf('function exportZip()'))+';return zipProject')();
const archive=async(files)=>Buffer.from(await zip(files).arrayBuffer());
const temp=await mkdtemp(join(tmpdir(),'studio-import-'));
const browser=await chromium.launch({headless:true});
const waitText=async(page,id,pattern)=>{await page.waitForFunction(({id,pattern})=>new RegExp(pattern).test(document.getElementById(id).textContent),{id,pattern})};
const assertFiles=async(page,expected)=>assert.deepEqual((await page.locator('#file-list .file-button span:last-child').allTextContents()).sort(),[...expected].sort());
// Use a long-lived Playwright observer while repeatedly exercising keyboard pickers.
// In Playwright 1.56.1 the first/last listener toggles the Chromium file-chooser
// interception asynchronously. Leaving an observer attached prevents each
// short-lived waitForEvent from disabling/re-enabling that interception.
async function observeGuestPickerEvents(page){
  await page.addInitScript(()=>{
    if(window!==window.top)return;
    const events=[];
    Object.defineProperty(window,'__studioGuestPickerTrace',{value:events});
    const focused=()=>document.activeElement?.getAttribute('data-guest-import')||document.activeElement?.id||document.activeElement?.tagName||null;
    for(const type of ['keydown','keyup','click']){
      document.addEventListener(type,event=>{
        if(!(event.target instanceof Element))return;
        const control=event.target.closest('button[data-guest-import],input#restore,input#native-restore');
        if(!control)return;
        const id=control.getAttribute('data-guest-import')||control.id;
        if(!['restore','native-restore'].includes(id))return;
        events.push({type,id,tag:control.tagName,key:event.key??null,trusted:event.isTrusted,
          focus:focused(),disabled:control.disabled,inputDisabled:document.getElementById(id)?.disabled,
          activation:navigator.userActivation?.isActive??null});
        if(events.length>24)events.shift();
      },{capture:true,passive:true});
    }
  });
}
async function guestPickerTrace(page,id,reset=false){
  return page.evaluate(({id,reset})=>{
    const button=document.querySelector('button[data-guest-import="'+id+'"]'),input=document.getElementById(id);
    const records=window.__studioGuestPickerTrace;
    if(!Array.isArray(records))throw Error('missing passive picker diagnostics');
    if(reset)records.length=0;
    return {focus:document.activeElement?.getAttribute('data-guest-import')||document.activeElement?.id||document.activeElement?.tagName||null,
      buttonDisabled:button?.disabled??null,inputDisabled:input?.disabled??null,activation:navigator.userActivation?.isActive??null,
      trace:records.slice()};
  },{id,reset});
}
// Called in the existing isolated locale/viewport matrix; no live identity or uploads.
async function checkGuestProjects(page, viewport, language, chooserEvents) {
  const entry=page.locator('#page-projects');
  const tag=language+' '+viewport.width+'px';
  assert.ok(await entry.isVisible(),tag+' Projects open');
  const order=await entry.evaluate(el=>{
    const nodes=['#project-stat','#open-editor','#open-repository','#new-project-options'].map(s=>el.querySelector(s));
    return nodes.every((n,i)=>n&&(!i||Boolean(nodes[i-1].compareDocumentPosition(n)&Node.DOCUMENT_POSITION_FOLLOWING)));
  });
  assert.ok(order,tag+' current workspace and edit action precede setup');
  assert.ok(await entry.locator('#open-editor').evaluate(el=>el.classList.contains('primary')),tag+' clear primary');
  const fits=()=>page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth);
  assert.ok(await fits(),tag+' closed entry reflows');
  const projectsTab=page.locator('.workspace-tabs [data-jump=projects]');
  // Finish in the original guest editor mode, without changing any file.
  await entry.locator('#open-repository').click();
  await page.locator('#repo-browser').waitFor({state:'visible'});
  await projectsTab.click();
  await entry.locator('#open-editor').click();
  await page.locator('#ide').waitFor({state:'visible'});
  await projectsTab.click();
  const summary=entry.locator('#backup-options > summary');
  await summary.click();
  const nameBefore=await entry.locator('#project-stat').textContent();
  const countBefore=await entry.locator('#file-stat').textContent();
  await entry.locator('#zip').focus();
  for(const id of ['restore','native-restore']){
    await page.keyboard.press('Tab');
    const button=entry.locator('button[data-guest-import="'+id+'"]'),bounds=await button.boundingBox();
    assert.ok(await button.evaluate(el=>el===document.activeElement),tag+' Tab focuses '+id);
    assert.ok(await button.evaluate(el=>{const style=getComputedStyle(el);return style.outlineStyle==='solid'&&parseFloat(style.outlineWidth)>=2}),tag+' visible focus '+id);
    assert.ok(bounds&&bounds.width>=44&&bounds.height>=44&&bounds.width<=viewport.width,tag+' native button hit area '+id);
    assert.ok(await button.isEnabled(),tag+' guest button enabled '+id);
    for(const key of ['Enter','Space']){
      assert.ok(await button.evaluate(el=>el===document.activeElement),tag+' keyboard focus before '+id+' '+key);
      const beforeCount=chooserEvents.length;
      const before=await guestPickerTrace(page,id,true);
      assert.equal(before.focus,id,tag+' pre-key focused control');
      assert.equal(before.buttonDisabled,false,tag+' pre-key button enabled');
      assert.equal(before.inputDisabled,false,tag+' pre-key native input enabled');
      try{
        const [chooser]=await Promise.all([page.waitForEvent('filechooser',{timeout:5000}),page.keyboard.press(key)]);
        assert.equal(chooserEvents.length,beforeCount+1,tag+' exactly one observed chooser '+id+' '+key);
        assert.equal(chooserEvents[beforeCount],chooser,tag+' observed chooser matches waited chooser');
        assert.equal(await chooser.element().getAttribute('id'),id,tag+' correct native chooser '+key);
        await chooser.setFiles([]); // Cancel with no file. Never read/import a fixture or user file here.
        assert.equal(await entry.locator('#'+id).evaluate(el=>el.files.length),0,tag+' no file supplied '+id+' '+key);
        const {trace}=await guestPickerTrace(page,id);
        const expectedKey=key==='Space'?' ':key;
        const enabled=e=>e.id===id&&!e.disabled&&!e.inputDisabled;
        const keyIndex=trace.findIndex(e=>e.type==='keydown'&&e.tag==='BUTTON'&&e.key===expectedKey&&e.trusted&&e.focus===id&&enabled(e));
        const buttonIndex=trace.findIndex((e,i)=>i>keyIndex&&e.type==='click'&&e.tag==='BUTTON'&&e.trusted&&e.focus===id&&e.activation===true&&enabled(e));
        const inputIndex=trace.findIndex((e,i)=>i>buttonIndex&&e.type==='click'&&e.tag==='INPUT'&&e.activation===true&&enabled(e));
        assert.ok(keyIndex>=0&&buttonIndex>keyIndex&&inputIndex>buttonIndex,tag+' genuine keyboard → button → native input '+id+' '+key);
        console.log('PASS trusted guest picker',tag,id,key,'chooser',beforeCount+1);
      }catch(error){
        const diagnostics=await guestPickerTrace(page,id).catch(()=>({traceUnavailable:true}));
        throw new Error(tag+' '+id+' '+key+' did not open/resolve the intended native file chooser; '+JSON.stringify({before,diagnostics,choosersBefore:beforeCount,choosersAfter:chooserEvents.length}),{cause:error});
      }
    }
  }
  assert.equal(await entry.locator('#project-stat').textContent(),nameBefore,tag+' cancelled picker changed project name');
  assert.equal(await entry.locator('#file-stat').textContent(),countBefore,tag+' cancelled picker changed file count');
  assert.ok(await fits(),tag+' expanded entry reflows');
  await summary.click();
}
try{
 const root=join(temp,'folder-project');await mkdir(join(root,'src'),{recursive:true});await writeFile(join(root,'src','a.txt'),'Салом');await writeFile(join(root,'README.md'),'folder');
 for(const viewport of [{width:1280,height:800},{width:768,height:1024},{width:390,height:844},{width:320,height:700}]){
  const context=await browser.newContext({viewport,acceptDownloads:true,hasTouch:viewport.width<=390});
  const page=await context.newPage(),errors=[],chooserEvents=[];
  const observeChooser=chooser=>chooserEvents.push(chooser);
  page.on('filechooser',observeChooser);
  await observeGuestPickerEvents(page);
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',async route=>{
   const request=route.request(),url=new URL(request.url());
   if(url.origin==='https://api.github.com'){
    assert.equal(request.method(),'GET');assert.equal(request.headers().authorization,undefined);
    const root='/repos/fixture/repo',sha='a'.repeat(40),blob='b'.repeat(40),content='<h1>GitHub fixture</h1>',bytes=Buffer.from(content);
    const fixtures={[root]:{private:false,default_branch:'main',full_name:'fixture/repo',license:{spdx_id:'MIT'}},[root+'/branches/main']:{commit:{commit:{tree:{sha}}}},[root+'/git/trees/'+sha]:{tree:[{type:'blob',mode:'100644',size:bytes.length,path:'index.html',sha:blob}],truncated:false},[root+'/git/blobs/'+blob]:{encoding:'base64',sha:blob,size:bytes.length,content:bytes.toString('base64')}};
    const data=fixtures[url.pathname];return route.fulfill({status:data?200:404,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(data||{})});
   }
   if(url.origin!==origin)return route.abort();
   if(request.method()!=='GET')return route.abort();
   const response=await worker.fetch(new Request(url.href),{});
   await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
  });
  await page.goto(origin+'/');
  await page.waitForFunction(()=>document.documentElement.dataset.studioReady==='true');
  // Accessibility regression checks use the actual served Studio CSS.
  await page.keyboard.press('Tab');
  assert.equal(await page.locator('#menu').evaluate(el=>el===document.activeElement),true,'first keyboard target');
  assert.equal(await page.locator('#menu').evaluate(el=>getComputedStyle(el).outlineStyle),'solid');
  assert.ok(await page.locator('#menu').evaluate(el=>parseFloat(getComputedStyle(el).outlineWidth)>=2),'visible keyboard focus');
  for(const language of ['tg','ru','en']){
   await page.locator('#language').selectOption(language);
   assert.equal(await page.locator('html').getAttribute('lang'),language);
   await checkGuestProjects(page,viewport,language,chooserEvents);
  }
  assert.equal(chooserEvents.length,12,'all three locales exercised both keys on both native guest pickers');
  page.off('filechooser',observeChooser);
  if(viewport.width<=390){
   for(const selector of ['#menu','#account-nav','#language']){
    const bounds=await page.locator(selector).boundingBox();
    assert.ok(bounds&&bounds.height>=44,selector+' touch target');
   }
  }
  await page.emulateMedia({forcedColors:'active',reducedMotion:'reduce'});
  assert.equal(await page.evaluate(()=>matchMedia('(forced-colors: active)').matches),true);
  await page.waitForFunction(()=>{const el=document.querySelector('.workspace-tabs button[aria-current=page]');return el&&getComputedStyle(el).borderTopWidth==='2px'&&getComputedStyle(el).borderTopStyle==='solid'},{},{timeout:5000});
  assert.ok(await page.locator('#nav').evaluate(el=>getComputedStyle(el).transitionDuration.split(',').every(v=>parseFloat(v)<=.01)),'reduced motion');
  await page.emulateMedia({forcedColors:'none',reducedMotion:'no-preference'});
  const warnsOnExit=()=>page.evaluate(()=>!window.dispatchEvent(new Event('beforeunload',{cancelable:true})));
  assert.equal(await warnsOnExit(),false,'an untouched initial workspace should not warn');
  await page.locator('#language').selectOption('en');
  assert.equal(await page.locator('#new-project-name').getAttribute('aria-label'),'Project name');
  assert.equal(await page.locator('#template').getAttribute('aria-label'),'Project template');
  assert.equal(await page.locator('#new-project-options').getAttribute('open'),null);
  await page.locator('#new-project-options summary').click();assert.equal(await page.locator('#new-project-name').isVisible(),true);await page.locator('#new-project-options summary').click();
  await page.locator('#menu').click();assert.equal(await page.locator('#workspace-main').evaluate(el=>el.inert),true);
  await page.keyboard.press('Escape');assert.equal(await page.locator('#workspace-main').evaluate(el=>el.inert),false);assert.equal(await page.locator('#menu').evaluate(el=>el===document.activeElement),true);
  await page.locator('#open-repository').click();await page.locator('#repo-browser').waitFor();assert.equal(await page.locator('#ide').isVisible(),false);await page.locator('#repo-filter').fill('index.html');await page.locator('#repo-entries button').first().click();await page.locator('#repo-edit-file').click();assert.equal(await page.locator('#source').isVisible(),true);
  assert.equal(await page.locator('#file-options').getAttribute('open'),null);await page.locator('#file-options summary').click();assert.equal(await page.locator('#rename-file').isVisible(),true);await page.locator('#file-options summary').click();
  assert.equal(await page.locator('#save-sync').isVisible(),false);
  assert.equal(await page.locator('#save-cloud').isVisible(),false);
  assert.equal(await page.locator('#editor-device-save').isVisible(),true);
  assert.equal(await page.locator('.editor-options').getAttribute('open'),null);
  await page.locator('.editor-options summary').click();
  assert.equal(await page.locator('#font-size').isVisible(),true);
  await page.locator('.editor-options summary').click();
  assert.equal(await page.locator('#import-options').getAttribute('open'),null);
  await page.locator('#import-options summary').click();
  await page.locator('#import-mode').selectOption('new');
  page.once('dialog',dialog=>dialog.accept());
  const initial=[{path:'index.html',source:'<h1>Imported</h1>'},{path:'src/a.txt',source:'Салом'}];
  await page.locator('#import-zip').setInputFiles({name:'demo.zip',mimeType:'application/zip',buffer:await archive(initial)});
  await waitText(page,'import-progress','Imported files: 2');await assertFiles(page,initial.map(f=>f.path));
  await page.locator('#collapse-folders').click();assert.equal(await page.locator('#file-list details[open]').count(),0);
  await page.locator('#file-filter').fill('src/a.txt');assert.equal(await page.locator('#file-list .file-button:visible').count(),1);await page.locator('#file-filter').fill('');await page.locator('#expand-folders').click();assert.equal(await page.locator('#file-list details[open]').count(),1);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),true);
  await page.locator('#focus-editor').click();assert.equal(await page.locator('.workspace-tabs').isVisible(),false);await page.keyboard.press('Escape');assert.equal(await page.locator('.workspace-tabs').isVisible(),true);
  assert.equal(await page.locator('#project-name').inputValue(),'demo');
  await page.locator('#import-mode').selectOption('append');
  await page.locator('#import-zip').setInputFiles({name:'duplicate.zip',mimeType:'application/zip',buffer:await archive([{path:'index.html',source:'overwrite'}])});
  await waitText(page,'import-progress','File path conflict');await assertFiles(page,initial.map(f=>f.path));
  page.once('dialog',dialog=>dialog.dismiss());
  await page.locator('#import-files').setInputFiles({name:'cancel.txt',mimeType:'text/plain',buffer:Buffer.from('cancel')});
  await waitText(page,'import-progress','Import cancelled');await assertFiles(page,initial.map(f=>f.path));
  page.once('dialog',dialog=>dialog.accept());
  await page.locator('#import-files').setInputFiles({name:'notes.txt',mimeType:'text/plain',buffer:Buffer.from('notes')});
  await waitText(page,'import-progress','Imported files: 1');await assertFiles(page,[...initial.map(f=>f.path),'notes.txt']);
  await page.locator('#import-zip').setInputFiles({name:'invalid.zip',mimeType:'application/zip',buffer:await archive([{path:'../escape',source:'bad'}])});
  await waitText(page,'import-progress','Invalid, unsupported');await assertFiles(page,[...initial.map(f=>f.path),'notes.txt']);
  await page.locator('#import-mode').selectOption('new');
  page.once('dialog',dialog=>dialog.accept());
  await page.locator('#import-folder').setInputFiles(root);
  await waitText(page,'import-progress','Imported files: 2');
  assert.deepEqual((await page.locator('#file-list .file-button span:last-child').allTextContents()).sort(),['README.md','src/a.txt']);
  // A new workspace has no history from earlier projects.
  await page.locator('#history-undo').isDisabled().then(v=>assert.equal(v,true));
  const selectFile=async name=>page.locator('#file-list .file-button').filter({hasText:name}).click();
  await selectFile('README.md');
  await page.locator('#file-options summary').click();await page.locator('#duplicate-file').click();assert.equal(await page.locator('#file-list .file-button').filter({hasText:'README-copy.md'}).count(),1);await page.locator('#history-undo').click();assert.equal(await page.locator('#file-list .file-button').filter({hasText:'README-copy.md'}).count(),0);await page.locator('#file-options summary').click();
  // The local outline navigates text without changing the file; stale rows are cleared.
  await selectFile('README.md');const outlineSource='# Intro\n\n## Салом\n~~~\n# hidden\n~~~';
  await page.locator('#source').fill(outlineSource);await page.locator('#file-outline summary').click();
  const outlineItems=page.locator('#outline-list button');await outlineItems.first().waitFor();
  assert.equal(await outlineItems.count(),2);await outlineItems.filter({hasText:'Салом'}).click();
  assert.equal(await page.locator('#source').evaluate(e=>e.selectionStart),outlineSource.indexOf('## Салом'));
  assert.equal(await page.locator('#source').inputValue(),outlineSource);
  await page.locator('#source').fill('# New heading');assert.equal(await outlineItems.count(),0);
  assert.match(await page.locator('#outline-status').textContent(),/File changed/);
  await page.locator('#outline-refresh').click();assert.equal(await outlineItems.count(),1);
  await selectFile('src/a.txt');assert.match(await page.locator('#outline-status').textContent(),/not supported/);
  await page.locator('#file-outline summary').click();
  await selectFile('README.md');await page.locator('#source').fill('first\nsecond\nthird');await page.locator('.editor-options summary').click();await page.locator('#goto-line').fill('2');await page.locator('#goto-line-apply').click();assert.equal(await page.locator('#source').evaluate(e=>e.selectionStart),6);
  await page.locator('#source').press('Tab');assert.equal(await page.locator('#source').evaluate(e=>e===document.activeElement),false);
  await page.locator('#tab-indent').check();await page.locator('#source').focus();await page.locator('#source').press('Tab');assert.equal(await page.locator('#source').evaluate(e=>e===document.activeElement),true);await page.locator('#tab-indent').uncheck();await page.locator('#font-size').selectOption('17');await page.locator('.editor-options summary').click();await page.locator('#source').fill('needle needle');
  await selectFile('src/a.txt');await page.locator('#source').fill('needle');
  await page.locator('#toggle-search').click();
  await page.locator('#find').fill('needle');await page.locator('#replacement').fill('updated');
  // Exercise current-file navigation, selection replacement and undo independently of project replacement.
  await selectFile('README.md');
  await page.locator('#source').evaluate(el=>el.setSelectionRange(0,0));
  await page.locator('#find-next').click();
  assert.deepEqual(await page.locator('#source').evaluate(el=>[el.selectionStart,el.selectionEnd]),[0,6]);
  await page.locator('#find-next').click();
  assert.deepEqual(await page.locator('#source').evaluate(el=>[el.selectionStart,el.selectionEnd]),[7,13]);
  await page.locator('#find-previous').click();
  assert.deepEqual(await page.locator('#source').evaluate(el=>[el.selectionStart,el.selectionEnd]),[0,6]);
  page.once('dialog',dialog=>dialog.accept());
  await page.locator('#replace-selected').click();
  assert.equal(await page.locator('#source').inputValue(),'updated needle');
  await page.locator('#history-undo').click();
  assert.equal(await page.locator('#source').inputValue(),'needle needle');
  await selectFile('src/a.txt');
  assert.equal(await page.locator('#source').inputValue(),'needle');
  page.once('dialog',dialog=>dialog.dismiss());
  await page.locator('#replace-project').click();assert.equal(await page.locator('#source').inputValue(),'needle');
  page.once('dialog',dialog=>dialog.accept());
  await page.locator('#replace-project').click();assert.equal(await page.locator('#source').inputValue(),'updated');
  await selectFile('README.md');assert.equal(await page.locator('#source').inputValue(),'updated updated');
  await page.locator('#history-undo').click();assert.equal(await page.locator('#source').inputValue(),'needle');
  await selectFile('README.md');assert.equal(await page.locator('#source').inputValue(),'needle needle');
  await page.locator('#history-redo').click();
  await selectFile('README.md');assert.equal(await page.locator('#source').inputValue(),'updated updated');
  await page.locator('#source').fill('keyboard change');await page.locator('#source').press('Control+z');
  assert.equal(await page.locator('#source').inputValue(),'updated updated');
  await page.locator('#source').press('Control+Shift+z');assert.equal(await page.locator('#source').inputValue(),'keyboard change');
  await page.locator('#new-file').click();await page.locator('#file-path').fill('readme.MD');
  await page.locator('#file-form button[type=submit]').click();assert.equal(await page.locator('#file-dialog').isVisible(),true);
  await page.locator('#file-path').fill('README.md/child');await page.locator('#file-form button[type=submit]').click();assert.equal(await page.locator('#file-dialog').isVisible(),true);
  await page.locator('#file-path').fill('src/new.txt');await page.locator('#file-form button[type=submit]').click();
  await page.locator('#history-undo').click();assert.equal(await page.locator('#file-list .file-button').filter({hasText:'src/new.txt'}).count(),0);
  await page.locator('#history-redo').click();assert.equal(await page.locator('#file-list .file-button').filter({hasText:'src/new.txt'}).count(),1);
  // Opt-in persisted versions, independent duplicate and restore, including after reload.
  await selectFile('README.md');await page.locator('#source').fill('version one');
  await page.locator('#project-name').fill('History smoke');
  page.once('dialog',dialog=>dialog.accept());await page.locator('#editor-device-save').click();
  await waitText(page,'device-status','Project saved');
  await page.locator('#source').fill('version two');
  await page.locator('[data-repo-view=changes]').click();await waitText(page,'repo-change-status','1');await page.locator('#repo-change-list button').first().click();assert.match(await page.locator('#repo-diff-source').textContent(),/version two/);await page.locator('[data-repo-view=edit]').click();
  await page.locator('#save-options summary').click();await page.locator('#editor-keep-version').check();await page.locator('#save-options summary').click();await page.locator('#editor-device-save').click();
  await waitText(page,'device-status','Project saved');await page.waitForFunction(()=>!document.getElementById('editor-device-save').disabled);
  await page.reload();await page.waitForFunction(()=>document.documentElement.dataset.studioReady==='true');
  await page.locator('#language').selectOption('en');assert.equal(await page.locator('#font-size').inputValue(),'17');
  const library=page.locator('#device-list');
  await library.getByText('History smoke',{exact:false}).first().waitFor();
  await page.locator('#device-filter').fill('not found');await waitText(page,'device-list','No matching projects');
  await page.locator('#device-filter').fill('history');await library.getByRole('button',{name:'Versions',exact:true}).click();
  const versions=page.locator('#device-versions');await versions.waitFor();
  assert.equal(await versions.locator('.project-row').count(),2);
  const previous=versions.locator('.project-row').filter({hasText:'Version 1'});
  const downloaded=page.waitForEvent('download');await previous.getByRole('button',{name:'Export JSON',exact:true}).click();
  const exportFile=await downloaded;assert.equal(exportFile.suggestedFilename(),'veyrost-project-v1.json');
  const exportedPrevious=JSON.parse(await readFile(await exportFile.path(),'utf8'));
  assert.equal(exportedPrevious.files.find(f=>f.path==='README.md').source,'version one');
  page.once('dialog',dialog=>dialog.accept());await previous.getByRole('button',{name:'Duplicate',exact:true}).click();
  await library.getByText('History smoke copy',{exact:false}).first().waitFor();
  await library.locator('.project-row').filter({hasText:'History smoke'}).filter({hasNotText:'History smoke copy'}).getByRole('button',{name:'Versions',exact:true}).click();
  page.once('dialog',dialog=>dialog.accept());await versions.locator('.project-row').filter({hasText:'Version 1'}).getByRole('button',{name:'Open as copy',exact:true}).click();
  await selectFile('README.md');assert.equal(await page.locator('#source').inputValue(),'version one');
  // The original saved version stays unchanged; the recovered copy is unsaved.
  await page.locator('#menu').isVisible().then(async visible=>{if(visible)await page.locator('#menu').click()});
  await page.locator('nav [data-page="projects"]').click();
  await library.locator('.project-row').filter({hasText:'History smoke'}).filter({hasNotText:'History smoke copy'}).getByRole('button',{name:'Versions',exact:true}).click();
  page.once('dialog',dialog=>dialog.accept());await versions.getByRole('button',{name:'Clear version history',exact:true}).click();
  await waitText(page,'device-status','Version history cleared');
  await library.locator('.project-row').filter({hasText:'History smoke'}).filter({hasNotText:'History smoke copy'}).getByRole('button',{name:'Versions',exact:true}).click();
  // IndexedDB lookup and modal rendering are asynchronous: wait for the visible dialog.
  await versions.waitFor({state:'visible'});
  assert.equal(await versions.locator('.project-row').count(),1);
  assert.equal(await versions.locator('#device-clear-versions').isDisabled(),true);
  assert.match(await versions.locator('.project-row').textContent(),/Version 3/);
  const latestDownload=page.waitForEvent('download');
  await versions.getByRole('button',{name:'Export JSON',exact:true}).click();
  const latestFile=await latestDownload;
  const latestWorkspace=JSON.parse(await readFile(await latestFile.path(),'utf8'));
  assert.equal(latestWorkspace.files.find(f=>f.path==='README.md').source,'version two');
  await versions.locator('#device-version-close').click();
  await library.locator('.project-row').filter({hasText:'History smoke copy'}).getByRole('button',{name:'Versions',exact:true}).click();
  await versions.waitFor({state:'visible'});
  assert.equal(await versions.locator('.project-row').count(),1);
  page.once('dialog',dialog=>dialog.accept());await versions.getByRole('button',{name:'Open as copy',exact:true}).click();
  await selectFile('README.md');assert.equal(await page.locator('#source').inputValue(),'version one');
  await page.locator('#language').selectOption('ru');assert.equal(await page.locator('label[for="import-folder"]').textContent(),'Импорт папки');
  await page.locator('#language').selectOption('tg');assert.equal(await page.locator('label[for="import-folder"]').textContent(),'Воридоти ҷузвдон');
  assert.deepEqual(errors,[]);
  await page.locator('.workspace-tabs [data-jump=integrations]').click();
  await page.locator('#integration-filter').fill('github');
  await page.locator('#public-git-status').waitFor({state:'attached'});assert.equal(await page.locator('#integration-connect').isVisible(),false);
  assert.equal(await page.locator('#integration-catalog article:visible').count(),1);
  await page.locator('#integration-filter').fill('no-such-service');
  assert.equal(await page.locator('#integration-empty').isVisible(),true);
  await page.locator('#integration-filter').fill('');
  assert.equal(await page.locator('#integration-catalog article:visible').count(),4);
  assert.equal(await page.locator('#integration-empty').isVisible(),false);
  await page.locator('#integration-category').selectOption('ai');
  assert.equal(await page.locator('#integration-catalog article:visible').count(),1);
  assert.equal(await page.locator('#integration-catalog article:visible h2').textContent(),'AI / MCP');
  const reportDownload=page.waitForEvent('download');await page.locator('#ai-review-export').click();const reportFile=await reportDownload;assert.equal(reportFile.suggestedFilename(),'veyrost-review.md');assert.match(await readFile(await reportFile.path(),'utf8'),/No source code/);
  await page.locator('#integration-category').selectOption('hosting');await page.locator('#static-check').click();assert.ok((await page.locator('#static-status').textContent()).length>0);
  await page.locator('#integration-category').selectOption('ai');
  await page.locator('#integration-filter').fill('github');assert.equal(await page.locator('#integration-empty').isVisible(),true);
  await page.locator('#integration-category').selectOption('all');await page.locator('#integration-filter').fill('data storage');
  assert.equal(await page.locator('#integration-catalog article:visible').count(),1);
  await page.locator('#integration-filter').fill('');
  await page.locator('#language').selectOption('tg');
  assert.equal(await page.locator('label[for=integration-filter]').textContent(),'Ҷустуҷӯи хизматрасонӣ');
  await page.locator('#language').selectOption('ru');
  assert.equal(await page.locator('label[for=integration-filter]').textContent(),'Поиск сервиса');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),true);
  await page.locator('.workspace-tabs [data-jump=projects]').click();
  await page.locator('#new-project-options summary').click();await page.locator('#template').selectOption('sql');await page.locator('#new-project-name').fill('Schema test');page.once('dialog',dialog=>dialog.accept());await page.locator('#create-project').click();
  await assertFiles(page,['README.md','sql/schema.sql','sql/queries.sql']);assert.equal(await page.locator('#project-name').inputValue(),'Schema test');
  await page.locator('#language').selectOption('en');assert.equal(await page.locator('#focus-editor').textContent(),'Focus mode');assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),true);
  assert.deepEqual(errors,[]);
  await page.locator('.workspace-tabs [data-jump=integrations]').click();await page.locator('#integration-category').selectOption('hosting');await page.locator('#static-check').click();assert.equal(await page.locator('#static-export').isDisabled(),true,'SQL template is not a static website');await page.locator('.workspace-tabs [data-jump=editor]').click();
  await page.locator('#source').fill('session-only recovery marker');
  assert.equal(await warnsOnExit(),true,'an unsaved draft should warn before reload');
  await page.reload();
  await page.waitForFunction(()=>document.documentElement.dataset.studioReady==='true');
  await page.locator('#open-editor').click();
  assert.equal(await page.locator('#source').inputValue(),'session-only recovery marker');
  assert.equal(await warnsOnExit(),true,'a recovered session-only draft should still warn');
  const consent=page.waitForEvent('dialog',{timeout:5000}).then(dialog=>dialog.accept());
  await page.locator('#editor-device-save').click();
  await consent;
  await waitText(page,'device-status','Project saved');
  assert.equal(await warnsOnExit(),false,'device save should clear the warning');
  await page.locator('#source').fill('repository revision two');await page.locator('[data-repo-view=history]').click();await page.locator('#repo-commit-message').fill('Second local version');await page.locator('#repo-save-version').click();await waitText(page,'repo-history-status','Version saved');assert.match(await page.locator('#repo-history-list').textContent(),/Second local version/);assert.match(await page.locator('#repo-history-list').textContent(),/Version 1/);await page.locator('[data-repo-view=edit]').click();
  await page.locator('.workspace-tabs [data-jump=integrations]').click();await page.locator('#integration-category').selectOption('code');await page.getByRole('button',{name:'Import public repository',exact:true}).click();await page.locator('#git-repo').fill('fixture/repo');await page.locator('#git-load').click();await page.locator('#git-files input').waitFor();await page.locator('#git-files input').check();assert.equal(await page.locator('#git-import-mode').inputValue(),'new');page.once('dialog',dialog=>dialog.accept());await page.locator('#git-import').click();await page.locator('#page-editor').waitFor();await assertFiles(page,['index.html']);assert.equal(await page.locator('#source').inputValue(),'<h1>GitHub fixture</h1>');
  await page.locator('.workspace-tabs [data-jump=integrations]').click();await page.locator('#integration-category').selectOption('hosting');await page.locator('#static-check').click();assert.equal(await page.locator('#static-export').isEnabled(),true);const zipDownload=page.waitForEvent('download');await page.locator('#static-export').click();assert.match((await zipDownload).suggestedFilename(),/\.zip$/);await page.locator('.workspace-tabs [data-jump=editor]').click();await page.locator('#source').fill('<h1>Changed</h1>');await page.locator('.workspace-tabs [data-jump=integrations]').click();assert.equal(await page.locator('#static-export').isDisabled(),true);assert.deepEqual(errors,[]);
  // Exercise the local repository workflow end-to-end; no provider or remote writes.
  await page.locator('.workspace-tabs [data-jump=editor]').click();page.once('dialog',d=>d.accept());await page.locator('#editor-device-save').click();await waitText(page,'device-status','Project saved');
  await page.locator('[data-repo-view=branches]').click();await page.locator('#native-init').waitFor();await page.waitForFunction(()=>!document.getElementById('native-init').disabled);page.once('dialog',d=>d.accept());await page.locator('#native-init').click();await page.locator('#native-branches').waitFor();await waitText(page,'native-branch-label','main');
  await page.locator('#native-branch-name').fill('feature');await page.locator('#native-create-branch').click();await page.locator('#native-branch-list .repo-entry').filter({hasText:'feature'}).getByRole('button',{name:'Switch',exact:true}).click();await waitText(page,'native-branch-label','feature');
  await page.locator('[data-repo-view=edit]').click();await page.locator('#source').fill('<h1>Native branch</h1>');await page.locator('[data-repo-view=branches]').click();await page.locator('#native-commit-message').fill('Feature change');await page.locator('#native-commit').click();await waitText(page,'native-commit-list','Feature change');await page.locator('#native-commit-list .repo-entry').filter({hasText:'Feature change'}).getByRole('button',{name:'View commit',exact:true}).click();await page.locator('#native-commit-files').getByRole('button',{name:'Compare',exact:true}).click();assert.match(await page.locator('#native-commit-diff').textContent(),/Native branch/);assert.match(await page.locator('#native-commit-diff').textContent(),/Changed/);
  await page.locator('[data-repo-view=pulls]').click();await page.locator('#native-pulls').waitFor();await page.locator('#native-source').selectOption('feature');await page.locator('#native-target').selectOption('main');await page.locator('#native-pull-title').fill('Feature proposal');await page.locator('#native-create-pull').click();await waitText(page,'native-pull-list','Feature proposal');
  await page.locator('#native-pull-list').getByRole('button',{name:'Compare',exact:true}).click();await page.locator('#native-pull-files').getByRole('button',{name:'Compare',exact:true}).waitFor();assert.match(await page.locator('#native-pull-files').textContent(),/index.html/);assert.match(await page.locator('#native-pull-readiness').textContent(),/fast-forward/);await page.locator('#native-pull-plan summary').click();assert.match(await page.locator('#native-plan-summary').textContent(),/Pinned revisions only; no merge performed/);assert.match(await page.locator('#native-plan-summary').textContent(),/Source-only change: 1/);assert.match(await page.locator('#native-plan-summary').textContent(),/File conflict: 0/);assert.match(await page.locator('#native-plan-list').textContent(),/index.html/);await page.locator('#native-pull-files').getByRole('button',{name:'Compare',exact:true}).click();await page.locator('#native-pull-diff').waitFor();assert.match(await page.locator('#native-pull-diff').textContent(),/Native branch/);assert.match(await page.locator('#native-pull-diff').textContent(),/Changed/);
  // An intervening commit must invalidate the old review. Refresh preserves it as a closed record.
  await page.locator('[data-repo-view=edit]').click();await page.locator('#source').fill('<h1>Native branch revision 2</h1>');
  await page.locator('[data-repo-view=branches]').click();await page.locator('#native-commit-message').fill('Feature revision 2');await page.locator('#native-commit').click();await waitText(page,'native-commit-list','Feature revision 2');
  await page.locator('[data-repo-view=pulls]').click();const refreshReview=page.locator('#native-pull-list').getByRole('button',{name:'Refresh review',exact:true});await refreshReview.waitFor();
  assert.equal(await page.locator('#native-pull-list').getByRole('button',{name:'Merge',exact:true}).isDisabled(),true);
  page.once('dialog',d=>d.accept());await refreshReview.click();await waitText(page,'native-pull-list','Closed');
  assert.equal(await page.locator('#native-pull-list .repo-entry').filter({hasText:'Feature proposal'}).count(),2);
  await page.locator('#native-pull-filter').selectOption('open');
  assert.equal(await page.locator('#native-pull-list .repo-entry').filter({hasText:'Feature proposal'}).count(),1);
  await page.locator('#native-pull-list').getByRole('button',{name:'Compare',exact:true}).click();await page.locator('#native-pull-files').getByRole('button',{name:'Compare',exact:true}).click();assert.match(await page.locator('#native-pull-diff').textContent(),/Native branch revision 2/);
  await page.locator('#native-pull-filter').selectOption('all');
  await page.locator('[data-repo-view=branches]').click();await page.locator('#native-branch-list .repo-entry').filter({hasText:'main'}).getByRole('button',{name:'Switch',exact:true}).click();await waitText(page,'native-branch-label','main');
  await page.locator('[data-repo-view=edit]').click();assert.equal(await page.locator('#source').inputValue(),'<h1>Changed</h1>');
  await page.locator('[data-repo-view=pulls]').click();await page.locator('#native-pull-list').getByRole('button',{name:'Merge',exact:true}).waitFor();page.once('dialog',d=>d.accept());await page.locator('#native-pull-list').getByRole('button',{name:'Merge',exact:true}).click();await waitText(page,'native-pull-list','Merged');
  await page.locator('[data-repo-view=edit]').click();assert.equal(await page.locator('#source').inputValue(),'<h1>Native branch revision 2</h1>');
  // Recover the initial snapshot by appending a commit, not rewriting history.
  await page.locator('[data-repo-view=branches]').click();
  const initialSnapshot=page.locator('#native-commit-list .repo-entry').filter({hasText:'Initial version'}).getByRole('button',{name:'Restore snapshot',exact:true});
  await initialSnapshot.waitFor();page.once('dialog',d=>d.accept());await initialSnapshot.click();await waitText(page,'native-commit-list','Restore snapshot #1');
  assert.match(await page.locator('#native-commit-list').textContent(),/Feature revision 2/);
  await page.locator('[data-repo-view=edit]').click();assert.equal(await page.locator('#source').inputValue(),'<h1>Changed</h1>');
  // Recover an individual historical file into the editor, then undo without changing stored commits.
  await page.locator('[data-repo-view=branches]').click();
  await page.locator('#native-commit-list .repo-entry').filter({hasText:'Feature revision 2'}).getByRole('button',{name:'View commit',exact:true}).click();
  const recoverFile=page.locator('#native-commit-files').getByRole('button',{name:'Restore file to editor',exact:true});
  await recoverFile.waitFor();page.once('dialog',d=>d.dismiss());await recoverFile.click();assert.equal(await page.locator('#native-commit-detail').isVisible(),true);
  page.once('dialog',d=>d.accept());await recoverFile.click();await page.locator('#source').waitFor();
  assert.equal(await page.locator('#source').inputValue(),'<h1>Native branch revision 2</h1>');
  await page.locator('#history-undo').click();assert.equal(await page.locator('#source').inputValue(),'<h1>Changed</h1>');
  // Pin a historical commit and verify the ZIP contains its exact files, not the active working copy.
  await page.locator('[data-repo-view=branches]').click();await page.locator('#native-tags summary').click();
  await page.locator('#native-tag-name').fill('v1.0.0');await page.locator('#native-tag-commit').selectOption('1');
  page.once('dialog',d=>d.accept());await page.locator('#native-tag-create').click();
  await waitText(page,'native-tag-list','v1.0.0');
  assert.match(await page.locator('#native-tag-list').textContent(),/#1/);
  const taggedDownload=page.waitForEvent('download');page.once('dialog',d=>d.accept());
  await page.locator('#native-tag-list').getByRole('button',{name:'Download tagged ZIP',exact:true}).click();
  const taggedFile=await taggedDownload;assert.equal(taggedFile.suggestedFilename(),'v1.0.0.zip');
  assert.deepEqual(await readFile(await taggedFile.path()),await archive([{path:'index.html',source:'<h1>Changed</h1>'}]));
  await page.locator('#native-git-export summary').click();
  const gitDownload=page.waitForEvent('download');page.once('dialog',d=>d.accept());await page.locator('#native-git-download').click();
  const gitFile=await gitDownload;assert.equal(gitFile.suggestedFilename(),'veyrost-repository.fi');
  const gitStream=await readFile(await gitFile.path(),'utf8');assert.ok(gitStream.startsWith('feature done\n'));assert.match(gitStream,/reset refs\/heads\/main/);assert.match(gitStream,/reset refs\/heads\/feature/);assert.match(gitStream,/reset refs\/tags\/v1\.0\.0/);assert.ok(gitStream.endsWith('done\n'));

  await page.locator('[data-repo-view=issues]').click();await page.locator('#native-issue-title').fill('Document setup');await page.locator('#native-create-issue').click();await waitText(page,'native-issue-list','Document setup');await page.locator('#native-issue-list').getByRole('button',{name:'Close',exact:true}).click();await waitText(page,'native-issue-list','Closed');await page.locator('#native-issue-filter').selectOption('open');assert.match(await page.locator('#native-issue-list').textContent(),/No entries/);await page.locator('#native-issue-filter').selectOption('closed');await page.locator('#native-issue-search').fill('document');assert.match(await page.locator('#native-issue-list').textContent(),/Document setup/);await page.locator('#native-issue-filter').selectOption('all');await page.locator('#native-issue-search').fill('');await page.locator('#native-issue-list').getByRole('button',{name:'Reopen',exact:true}).click();await waitText(page,'native-issue-list','Open');
  const nativeDownload=page.waitForEvent('download');page.once('dialog',d=>d.accept());await page.locator('#native-export').click();const nativeFile=await nativeDownload;const nativeBackup=JSON.parse(await readFile(await nativeFile.path(),'utf8'));assert.equal(nativeBackup.repository.branches.length,2);assert.equal(nativeBackup.repository.pulls[0].state,'closed');assert.equal(nativeBackup.repository.pulls[1].state,'merged');assert.equal(nativeBackup.repository.commits.length,4);assert.equal(nativeBackup.repository.commits.at(-1).message,'Restore snapshot #1');assert.equal(nativeBackup.format,'veyrost-native-repository-v2');assert.equal(nativeBackup.repository.tags[0].name,'v1.0.0');assert.equal(nativeBackup.repository.tags[0].commit,1);

  // Local fork starts from committed HEAD and stores a separate independent record.
  const originalHead=nativeBackup.repository.commits.find(c=>c.id===nativeBackup.repository.branches.find(b=>b.name===nativeBackup.repository.current).head);
  assert.ok(originalHead);
  page.once('dialog',d=>d.dismiss());await page.locator('#native-fork').click();
  page.once('dialog',d=>d.accept());await page.locator('#native-fork').click();await waitText(page,'native-status','Local fork created');
  await page.locator('.workspace-tabs [data-jump=projects]').click();
  const forkRow=page.locator('#device-list .project-row').filter({hasText:'Local fork'});await forkRow.waitFor();assert.equal(await forkRow.count(),1);
  page.on('dialog',function acceptFork(d){d.accept()});
  await forkRow.getByRole('button',{name:'Open',exact:true}).click();await page.locator('#source').waitFor();
  assert.equal(await page.locator('#source').inputValue(),originalHead.workspace.files.find(f=>f.path===originalHead.workspace.active).source);
  await page.locator('[data-repo-view=branches]').click();await page.locator('#native-branches').waitFor();await waitText(page,'native-branch-label',nativeBackup.repository.current);
  const forkDownload=page.waitForEvent('download');await page.locator('#native-export').click();const forkFile=await forkDownload;
  const forkBackup=JSON.parse(await readFile(await forkFile.path(),'utf8'));
  assert.deepEqual(forkBackup.repository.commits,nativeBackup.repository.commits);
  assert.deepEqual(forkBackup.repository.branches,nativeBackup.repository.branches);
  assert.deepEqual(forkBackup.repository.tags,nativeBackup.repository.tags);
  assert.deepEqual(forkBackup.repository.pulls,[]);assert.deepEqual(forkBackup.repository.issues,[]);
  await page.locator('[data-repo-view=edit]').click();await page.locator('#source').fill('fork-only change');
  await page.locator('#editor-device-save').click();await waitText(page,'device-status','Project saved');
  await page.locator('[data-repo-view=branches]').click();await page.locator('#native-commit-message').fill('Fork-only commit');await page.locator('#native-commit').click();await waitText(page,'native-commit-list','Fork-only commit');
  const persisted=await page.evaluate(()=>new Promise((resolve,reject)=>{
   const req=indexedDB.open('veyrost-studio-device-v1',1);req.onerror=()=>reject(req.error);
   req.onsuccess=()=>{const db=req.result,tx=db.transaction('projects','readonly'),get=tx.objectStore('projects').getAll();get.onsuccess=()=>resolve(get.result);get.onerror=()=>reject(get.error);tx.oncomplete=()=>db.close()};
  }));
  const copies=persisted.filter(r=>r.localFork===true);assert.equal(copies.length,1);
  assert.equal(copies[0].repository.commits.at(-1).message,'Fork-only commit');
  const originals=persisted.filter(r=>r.localFork!==true&&r.repository);
  assert.equal(originals.length,1);assert.deepEqual(originals[0].repository,nativeBackup.repository);
  page.removeAllListeners('dialog');
  await page.locator('.workspace-tabs [data-jump=projects]').click();await page.locator('#backup-options summary').click();page.once('dialog',d=>d.accept());await page.locator('#native-restore').setInputFiles({name:'repository.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(nativeBackup))});await waitText(page,'device-status','Repository restored');assert.equal(await page.locator('#device-list .project-row').filter({hasText:'repo'}).count()>=2,true);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),true);assert.deepEqual(errors,[]);console.log('PASS Studio local repository branch, commit, pull request, merge, issue and backup lifecycle',viewport);
  await context.close();
  console.log('PASS Studio project import and draft recovery',viewport);
 }
 // Isolated mock auth/storage: verify that completing MFA cannot silently send the workspace.
 const context=await browser.newContext({viewport:{width:390,height:844}});
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async route=>{
  const request=route.request(),url=new URL(request.url());
  if(url.origin==='https://cdn.jsdelivr.net'&&url.pathname.includes('@supabase/supabase-js')){
   return route.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:`
    export function createClient(){
     const user={id:'00000000-0000-4000-8000-000000000001',email_confirmed_at:'2026-12-01',is_anonymous:false};
     let aal='aal1',saved=[];
     window.__studioMockWrites=0;
     return {auth:{onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),signInWithPassword:async()=>({error:null}),getUser:async()=>({data:{user},error:null}),mfa:{getAuthenticatorAssuranceLevel:async()=>({data:{currentLevel:aal},error:null}),listFactors:async()=>({data:{totp:[{id:'factor',status:'verified'}]}}),challengeAndVerify:async()=>{aal='aal2';return {error:null}}},signOut:async()=>({error:null})},from:()=>({select:()=>({eq:()=>({order:async()=>({data:saved,error:null})})}),insert:payload=>({select:()=>({single:async()=>{window.__studioMockWrites++;const row={project_id:'00000000-0000-4000-8000-000000000002',slot:payload.slot,name:payload.name,revision:1};saved=[row];return {data:row,error:null}}})})})};
    }`});
  }
  if(url.origin!==origin||request.method()!=='GET')return route.abort();
  const response=await worker.fetch(new Request(url.href),{});
  return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
 });
 await page.goto(origin+'/');await page.waitForFunction(()=>document.documentElement.dataset.studioReady==='true');await page.locator('#language').selectOption('en');
 await page.waitForFunction(()=>!document.getElementById('login-submit').disabled);
 await page.locator('#open-editor').click();await page.locator('#project-name').fill('Mock cloud project');
 await page.locator('#save-options summary').click();await page.locator('#guest-cloud-save').click();
 await page.locator('#email').fill('test@example.invalid');await page.locator('#password').fill('mock-test-only');await page.locator('#login-submit').click();
 await page.locator('#mfa-form').waitFor();assert.equal(await page.evaluate(()=>window.__studioMockWrites),0);
 await page.locator('#mfa').fill('123456');await page.locator('#mfa-form button').click();
 await page.locator('#save-cloud').waitFor();await page.waitForFunction(()=>!document.getElementById('save-cloud').disabled);
 assert.match(await page.locator('#notice').textContent(),/Account verified/);assert.equal(await page.evaluate(()=>window.__studioMockWrites),0);
 await page.locator('#save-cloud').click();await waitText(page,'save-state','Cloud saved');assert.equal(await page.evaluate(()=>window.__studioMockWrites),1);
 assert.deepEqual(errors,[]);await context.close();console.log('PASS Studio mocked MFA: explicit post-verification cloud save');
 await runCloudLibrarySmoke(browser,worker,origin);
 const {runStudioLocalToolsSmoke}=await import('./studio-local-tools-smoke.mjs');await runStudioLocalToolsSmoke(browser,worker,origin);
 const {runStudioDiagnosticsSmoke}=await import('./studio-diagnostics-smoke.mjs');await runStudioDiagnosticsSmoke(browser,worker,origin);
 const {runStudioDependencySmoke}=await import('./studio-dependency-smoke.mjs');await runStudioDependencySmoke(browser,worker,origin);
 const {runStudioMergeSmoke}=await import('./studio-divergent-merge-smoke.mjs');await runStudioMergeSmoke(browser,worker,origin);
 await import('./studio-responsive-accessibility-smoke.mjs');
}finally{await browser.close();await rm(temp,{recursive:true,force:true})}
