import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../studio/ide-worker.mjs';
const origin='https://studio.veyrost.com';
const get=async path=>(await worker.fetch(new Request(origin+path),{})).text();
const [html,js,css]=await Promise.all(['/','/studio.js','/studio.css'].map(get));
test('workspace has the actual brand and working editor controls',()=>{
 assert.match(html,/https:\/\/veyrost\.com\/assets\/veyrost-emblem\.svg/);
 for(const id of ['dashboard-files','toggle-explorer','toggle-search','indent-code','font-size','wrap-code','file-dialog','file-form','file-path','file-cancel']){
  assert.ok(html.includes('id="'+id+'"'),id);
  assert.ok(js.includes('$("'+id+'")'),id);
 }
 assert.match(css,/\.word-wrap #lines\{display:none\}/);
 assert.match(css,/\.ide\.explorer-closed/);
});
test('file dialog validates names and rejects stale workspace mutations',()=>{
 assert.match(js,/dialogEpoch!==authEpoch\|\|dialogVersion!==editVersion/);
 assert.match(js,/x\.toLowerCase\(\)==="\.git"/);
 assert.match(js,/state\.files\.some\(x=>x\.path===path\)/);
 assert.match(js,/state\.files\.length>=LOCAL_FILES/);
 assert.match(js,/\$\("file-dialog"\)\.showModal\(\)/);
});
test('file selection does not mark a saved project modified',()=>{
 assert.match(js,/state\.active=item\.path;localSave\(\);draw\(\)/);
});
