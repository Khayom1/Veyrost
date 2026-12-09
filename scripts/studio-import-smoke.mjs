import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdtemp, mkdir, writeFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import worker from '../studio/ide-worker.mjs';

const origin='https://studio.veyrost.com';
const js=await (await worker.fetch(new Request(origin+'/studio.js'),{})).text();
const zip=new Function(js.slice(js.indexOf('function zipProject(files)'),js.indexOf('function exportZip()'))+';return zipProject')();
const archive=async(files)=>Buffer.from(await zip(files).arrayBuffer());
const temp=await mkdtemp(join(tmpdir(),'studio-import-'));
const browser=await chromium.launch({headless:true});
const waitText=async(page,id,pattern)=>{await page.waitForFunction(({id,pattern})=>new RegExp(pattern).test(document.getElementById(id).textContent),{id,pattern})};
const assertFiles=async(page,expected)=>assert.deepEqual(await page.locator('#file-list .file-button span:last-child').allTextContents(),expected);
try{
 const root=join(temp,'folder-project');await mkdir(join(root,'src'),{recursive:true});await writeFile(join(root,'src','a.txt'),'Салом');await writeFile(join(root,'README.md'),'folder');
 for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
  const context=await browser.newContext({viewport,acceptDownloads:true});
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',async route=>{
   const request=route.request(),url=new URL(request.url());
   if(url.origin!==origin)return route.abort();
   if(request.method()!=='GET')return route.abort();
   const response=await worker.fetch(new Request(url.href),{});
   await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
  });
  await page.goto(origin+'/');
  await page.waitForFunction(()=>document.documentElement.dataset.studioReady==='true');
  await page.locator('#language').selectOption('en');
  await page.locator('#open-editor').click();
  await page.locator('#import-mode').selectOption('new');
  page.once('dialog',dialog=>dialog.accept());
  const initial=[{path:'index.html',source:'<h1>Imported</h1>'},{path:'src/a.txt',source:'Салом'}];
  await page.locator('#import-zip').setInputFiles({name:'demo.zip',mimeType:'application/zip',buffer:await archive(initial)});
  await waitText(page,'import-progress','Imported files: 2');await assertFiles(page,initial.map(f=>f.path));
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
  await page.locator('#language').selectOption('ru');assert.equal(await page.locator('label[for="import-folder"]').textContent(),'Импорт папки');
  await page.locator('#language').selectOption('tg');assert.equal(await page.locator('label[for="import-folder"]').textContent(),'Воридоти ҷузвдон');
  assert.deepEqual(errors,[]);
  await context.close();
  console.log('PASS Studio project import',viewport);
 }
}finally{await browser.close();await rm(temp,{recursive:true,force:true})}
