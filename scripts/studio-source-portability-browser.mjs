// Run with Playwright Chromium installed and Python 3 on PATH. No live service.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import worker from '../studio/ide-worker.mjs';

const origin='https://studio.veyrost.com';
const original={'README.md':'# Салом, ҷаҳон\n','src/messages.txt':'Привет 👋\r\nこんにちは\r\n','src/empty.txt':''};
const previous={...original,'README.md':'# Салом, ҷаҳон\nVersion 1\n'};
const current={...original,'README.md':'# Салом, ҷаҳон\nVersion 2\n'};
const unsaved='DRAFT: not saved, not exported.';
// Deliberately use different archive implementations on opposite sides of Studio.
const inputZip=execFileSync('python3',['-c',`
import io,json,sys,zipfile
buf=io.BytesIO()
with zipfile.ZipFile(buf,"w",zipfile.ZIP_DEFLATED) as archive:
    for path,source in json.load(sys.stdin).items():
        archive.writestr(path,source.encode("utf-8"))
sys.stdout.buffer.write(buf.getvalue())
`],{input:JSON.stringify(original)});
function unpack(zip){
  const decoded=execFileSync('python3',['-c',`
import io,json,sys,zipfile
with zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())) as archive:
    names=archive.namelist()
    if len(names)!=len(set(names)) or archive.testzip() is not None:
        raise ValueError("duplicate entry or CRC error")
    print(json.dumps({p:archive.read(p).decode("utf-8") for p in names}))
`],{input:zip});
  return JSON.parse(decoded);
}

const unexpected=[];
const staticBootstrap=url=>url.href==='https://veyrost.com/assets/veyrost-emblem.svg'||
  (url.origin==='https://cdn.jsdelivr.net'&&/^\/npm\/@supabase\/supabase-js@[0-9.]+\/\+esm$/.test(url.pathname)&&!url.search);
async function openStudio(browser,viewport) {
  const context=await browser.newContext({viewport,hasTouch:viewport.width<500,acceptDownloads:true,serviceWorkers:'block'});
  await context.route('**/*',async route=>{
    const request=route.request(),url=new URL(request.url());
    if(url.origin!==origin||request.method()!=='GET'){
      // The guest shell may request a public emblem and Supabase client script.
      // Block both. File data must never leave the origin, even when downloads occur.
      if(request.method()!=='GET'||!staticBootstrap(url)) unexpected.push(request.method()+' '+url.origin+url.pathname);
      return route.abort();
    }
    const response=await worker.fetch(new Request(url.href),{});
    await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
  });
  const page=await context.newPage();
  page.setDefaultTimeout(8000);
  await page.goto(origin+'/');
  await page.waitForFunction(()=>document.documentElement.dataset.studioReady==='true');
  await page.locator('#language').selectOption('en');
  return {context,page};
}
const openFiles=async p=>{
  const explorer=p.locator('#explorer'),toggle=p.locator('#toggle-explorer');
  if(!await explorer.isVisible()&&await toggle.isVisible()) await toggle.click();
};
const selectFile=async(p,path)=>{
  await openFiles(p);
  await p.locator('#file-list .file-button').filter({hasText:path}).click();
};
const navigate=async(p,name)=>{
  const tab=p.locator('.workspace-tabs [data-jump="'+name+'"]');
  if(await tab.isVisible()){await tab.click();return;}
  if (!await p.locator('nav [data-page="'+name+'"]').isVisible()) await p.locator('#menu').click();
  await p.locator('nav [data-page="'+name+'"]').click();
};
async function importZip(page,name,buffer){
  await navigate(page,'editor');
  await openFiles(page);
  if(!await page.locator('#import-mode').isVisible()) await page.locator('#import-options summary').click();
  await page.locator('#import-mode').selectOption('new');
  page.once('dialog',d=>d.accept());
  await page.locator('#import-zip').setInputFiles({name,mimeType:'application/zip',buffer});
  await page.waitForFunction(()=>document.getElementById('import-progress').textContent.includes('Imported files: 3'),undefined,{timeout:8000});
  await page.locator('#expand-folders').click();
  const paths=await page.locator('#file-list .file-button span:last-child').allTextContents();
  assert.deepEqual(paths.sort(),Object.keys(original).sort());
}
async function download(page,control){
  const received=page.waitForEvent('download');
  await control.click();
  const file=await received;
  assert.match(file.suggestedFilename(),/\.zip$/i);
  assert.equal(await file.failure(),null);
  return readFile(await file.path());
}
const browser=await chromium.launch({headless:true});
try {
  const desktop={width:1280,height:800}, phone={width:390,height:844};
  const source=await openStudio(browser,desktop),p=source.page;
  await importZip(p,'journey.zip',inputZip);
  await selectFile(p,'README.md');
  assert.equal(await p.locator('#source').inputValue(),original['README.md']);
  await p.locator('#source').fill(previous['README.md']);
  await p.locator('#project-name').fill('Migration sample');
  p.once('dialog',d=>d.accept());
  await p.locator('#editor-device-save').click();
  await p.waitForFunction(()=>document.getElementById('device-status').textContent.includes('Project saved'));
  await p.locator('#source').fill(current['README.md']);
  await p.locator('#save-options summary').click();
  await p.locator('#editor-keep-version').check();
  await p.locator('#save-options summary').click();
  await p.locator('#editor-device-save').click();
  await p.waitForFunction(()=>!document.getElementById('editor-device-save').disabled && !document.getElementById('editor-keep-version').checked);
  await p.locator('#source').fill(unsaved);
  await navigate(p,'projects');
  const row=p.locator('#device-list .project-row').filter({hasText:'Migration sample'});
  const currentZip=await download(p,row.locator('[data-export-source]'));
  assert.deepEqual(unpack(currentZip),current,'current source ZIP includes only saved file bytes');
  await row.getByRole('button',{name:'Versions',exact:true}).click();
  const oldRow=p.locator('#device-version-list .project-row').filter({hasText:'Version 1'});
  const oldZip=await download(p,oldRow.locator('[data-export-source]'));
  assert.deepEqual(unpack(oldZip),previous,'retained ZIP includes the selected version, not latest or draft');
  await p.locator('#device-version-close').click();
  await navigate(p,'editor');
  assert.equal(await p.locator('#source').inputValue(),unsaved,'neither export replaces the active editor');
  assert.equal(await p.evaluate(()=>!window.dispatchEvent(new Event('beforeunload',{cancelable:true}))),true,'draft remains unsaved');

  const receiver=await openStudio(browser,phone),r=receiver.page;
  assert.equal(await r.locator('#device-list .project-row').count(),0,'destination has no device records');
  await importZip(r,'received-source.zip',oldZip);
  assert.equal(await r.locator('#project-name').inputValue(),'received-source');
  for(const [path,sourceText] of Object.entries(previous)){
    await selectFile(r,path);
    // HTML textareas normalize line endings; the independent ZIP byte check above does not.
    assert.equal(await r.locator('#source').inputValue(),sourceText.replaceAll('\r\n','\n'));
  }
  const mobileToggle=r.locator('#toggle-explorer'), mobileSource=r.locator('#source');
  assert.equal(await mobileToggle.getAttribute('aria-expanded'),'false','selecting a file returns to the compact editor');
  await openFiles(r);
  assert.equal(await mobileToggle.getAttribute('aria-expanded'),'true','the mobile file explorer remains usable after import');
  await mobileToggle.focus();
  await r.keyboard.press('Escape');
  assert.equal(await mobileToggle.getAttribute('aria-expanded'),'false','closing Files leaves the imported project in the editor');
  assert.equal(await mobileToggle.evaluate(el=>el===document.activeElement),true,'closing Files returns keyboard focus');
  const mobileEdit='Таҳрири телефон — mobile edit 📱\n';
  await mobileSource.fill(mobileEdit);
  r.once('dialog',d=>d.accept());
  await r.locator('#editor-device-save').click();
  await r.waitForFunction(()=>document.getElementById('device-status').textContent.includes('Project saved'));
  await navigate(r,'projects');
  const phoneRow=r.locator('#device-list .project-row').filter({hasText:'received-source'});
  const returnZip=await download(r,phoneRow.locator('[data-export-source]'));
  assert.deepEqual(unpack(returnZip),{...previous,'src/empty.txt':mobileEdit},'mobile edit can return as a standards-readable ZIP without altering other files');
  const finalDesktop=await openStudio(browser,desktop);
  await importZip(finalDesktop.page,'mobile-return.zip',returnZip);
  await selectFile(finalDesktop.page,'src/empty.txt');
  assert.equal(await finalDesktop.page.locator('#source').inputValue(),mobileEdit,'phone edit is present in a clean desktop workspace');
  assert.deepEqual(unexpected,[],'all external traffic blocked; no project, provider API or write requests');
  console.log('PASS: desktop → clean phone context; independent DEFLATE input → 2 saved versions → 2 standard ZIPs; 3/3 paths, exact UTF-8/CRLF bytes; draft preserved, phone edits returned to clean desktop, external network blocked, zero write requests.');
} finally {await browser.close();}
