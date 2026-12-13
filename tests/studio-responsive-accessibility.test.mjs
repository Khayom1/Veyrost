import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../studio/ide-worker.mjs';
import {accessibilityCSS as css} from '../studio/accessibility-css.mjs';

const origin='https://studio.veyrost.com';
const blocks = [...css.matchAll(/([^{}]+)\{([^{}]+)\}/g)].map(m=>({selector:m[1].trim(),body:m[2]}));
function rule(selector, declaration){
 assert.ok(blocks.some(b=>b.selector.includes(selector)&&b.body.includes(declaration)),selector+' : '+declaration);
}
test('responsive repair is included in the actual served workspace stylesheet',async()=>{
 const response=await worker.fetch(new Request(origin+'/studio.css'),{});
 assert.equal(response.status,200);
 const served=await response.text();
 assert.ok(served.endsWith(css));
 assert.equal(served.split('Responsive interaction and reflow:').length,2);
});
test('header controls meet 44px size in both axes',()=>{
 for(const selector of ['.top #menu','.top #account-nav','.top #language','#close-menu']){
  rule(selector,'min-inline-size: 44px');rule(selector,'min-block-size: 44px');
 }
});
test('focus indicator is drawn inside clipped scroll surfaces',()=>{
 for(const selector of ['.workspace-tabs button:focus-visible','.repository-nav button:focus-visible','.repo-path button:focus-visible','.explorer .file-button:focus-visible','nav#nav button:focus-visible','.search-results button:focus-visible']){
  rule(selector,'outline-offset: -3px');rule(selector,'outline-color: Highlight');
 }
});
test('dialogs fit short viewports and retain internal scrolling',()=>{
 rule('dialog','max-inline-size: calc(100% - 24px)');
 rule('dialog','max-block-size: calc(100vh - 24px)');
 rule('dialog','max-block-size: calc(100dvh - 24px)');
 rule('dialog','overflow: auto');rule('dialog .actions','flex-wrap: wrap');
});
test('mobile text controls avoid unwanted zoom without forcing editor font size',()=>{
 rule('textarea:not(.code textarea)','font-size: 16px');
 assert.match(css,/@media \(max-width: 500px\)/);
 assert.match(css,/@media \(max-height: 360px\)\s*\{\s*html \{ scroll-padding-top: 12px; \}\s*\.top \{ position: static; \}/);
});
test('long file names and actions do not force page-wide scrolling',()=>{
 for(const selector of ['.repo-entry-name','.repo-file-header strong','.project-row > span','.project-row .actions button','.repo-toolbar button','.editor-controls button','.tab button','.search-results button']){
  rule(selector,'max-inline-size: 100%');rule(selector,'overflow-wrap: anywhere');
 }
 rule('.repo-panel pre','max-inline-size: 100%');
 rule('.code textarea','max-inline-size: 100%');
});
test('coarse pointers have larger editor and repository controls',()=>{
 for(const selector of ['.editor-controls button','.editor-controls select','.repo-toolbar button','.repo-file-header button','dialog button','.search-results button'])rule(selector,'min-block-size: 44px');
});
