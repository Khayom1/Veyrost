import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import worker from '../studio/ide-worker.mjs';

const origin='https://studio.veyrost.com';
const response=await worker.fetch(new Request(origin+'/studio.css'),{});
assert.equal(response.status,200);
const css=await response.text();
const browser=await chromium.launch({headless:true});
let checks=0;
const verify=(value,message)=>{assert.ok(value,message);checks++};
const fixture=`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style><body>
<header class="top"><button id="menu" aria-label="Menu">☰</button><a class="brand" href="#"><span>VEYROST <small>STUDIO</small></span></a><span class="top-space"></span><select id="language"><option>EN</option></select><button id="account-nav">Account</button></header>
<main><div class="workspace-tabs"><button>Projects</button><button id="tab">Editor</button><button>Integrations</button></div>
<nav class="repository-nav"><button>Files</button><button>History</button></nav>
<div class="repo-panel"><div class="repo-toolbar"><input aria-label="Filter"><button>Open</button></div><div class="repo-entry"><button class="repo-entry-name">${'longfilename'.repeat(30)}.js</button><span>Text file</span></div><pre>${'x'.repeat(1000)}</pre></div>
<div class="editor-controls"><button id="editor-action">Undo</button><select><option>15px</option></select></div>
<div class="code"><pre>1</pre><textarea id="source" aria-label="Code">const value = 1;</textarea></div>
<dialog id="file-dialog"><form><h2>New file</h2><input id="file-path" aria-label="File path"><p>${'Test dialog content. '.repeat(250)}</p><div class="actions"><button type="button">Apply</button></div></form></dialog>
</main></body></html>`;
try{
 for(const viewport of [{width:320,height:700},{width:390,height:844},{width:768,height:1024},{width:1280,height:800},{width:568,height:320}]){
  const context=await browser.newContext({viewport,hasTouch:viewport.width<=768});
  try{
   const page=await context.newPage();
   await page.route('**/*',route=>route.abort());
   await page.setContent(fixture);
   for(const selector of ['#menu','#language','#account-nav']){
    const b=await page.locator(selector).boundingBox();
    verify(b&&b.width>=44&&b.height>=44,selector+' target at '+viewport.width);
   }
   verify(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'no page-wide overflow');
   if(viewport.width<=768){
    const b=await page.locator('#editor-action').boundingBox();
    verify(b&&b.height>=44,'touch editor action');
   }
   if(viewport.width<=500){
    verify(await page.locator('.repo-toolbar input').evaluate(el=>getComputedStyle(el).fontSize==='16px'),'mobile input font');
    verify(await page.locator('#source').evaluate(el=>getComputedStyle(el).fontSize!=='16px'),'editor font not overwritten');
   }
   await page.locator('#menu').focus();await page.keyboard.press('Tab');
   await page.locator('#tab').focus();
   verify(await page.locator('#tab').evaluate(el=>el.matches(':focus-visible')&&getComputedStyle(el).outlineStyle==='solid'&&getComputedStyle(el).outlineOffset==='-3px'),'inset focus indicator');
   await page.emulateMedia({forcedColors:'active',reducedMotion:'reduce'});
   verify(await page.locator('#tab').evaluate(el=>getComputedStyle(el).outlineStyle==='solid'),'forced-color focus retained');
   await page.locator('#file-dialog').evaluate(el=>el.showModal());
   const dialog=await page.locator('#file-dialog').boundingBox();
   verify(dialog&&dialog.height<=viewport.height-23&&dialog.width<=viewport.width-23,'dialog fits viewport');
   verify(await page.locator('#file-dialog').evaluate(el=>el.scrollHeight>el.clientHeight&&getComputedStyle(el).overflowY==='auto'),'dialog scrolls internally');
   if(viewport.height<=360)verify(await page.locator('.top').evaluate(el=>getComputedStyle(el).position==='static'),'short viewport header not sticky');
  }finally{await context.close()}
 }
 console.log('Studio responsive accessibility: '+checks+' browser checks passed (isolated fixture, real served CSS)');
}finally{await browser.close()}
