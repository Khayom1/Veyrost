import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../studio/ide-worker.mjs';
const origin='https://studio.veyrost.com';
const get=async path=>(await worker.fetch(new Request(origin+path),{})).text();
const [html,js]=await Promise.all([get('/'),get('/studio.js')]);
const start=js.indexOf('function createEditorHistory('),end=js.indexOf('const editorHistory=',start);
assert.ok(start>=0&&end>start);
const {createEditorHistory,planLiteralReplace}=new Function(js.slice(start,end)+';return {createEditorHistory,planLiteralReplace}')();
const workspace=(source='old')=>({name:'Example',active:'a.txt',files:[{path:'a.txt',source},{path:'b.txt',source:'needle needle'}]});
const limits={file:100,project:1000,fileFits:s=>new TextEncoder().encode(s).length<=100,validate:w=>w};
test('undo and redo restore file contents without exposing mutable snapshots',()=>{
 const original=workspace(),history=createEditorHistory(original);
 original.files[0].source='new';history.record(original);
 const undone=history.move('undo');assert.equal(undone.files[0].source,'old');
 undone.files[0].source='external mutation';
 const redone=history.move('redo');assert.equal(redone.files[0].source,'new');
 assert.equal(history.move('undo').files[0].source,'old');
});
test('structural edits restore renamed and deleted files and active selection',()=>{
 const w=workspace(),history=createEditorHistory(w);
 history.selection('b.txt');w.active='b.txt';w.files[1].path='src/b.txt';w.active='src/b.txt';history.record(w);
 w.files.pop();w.active='a.txt';history.record(w);
 assert.deepEqual(history.move('undo').files.map(f=>f.path),['a.txt','src/b.txt']);
 const beforeRename=history.move('undo');assert.equal(beforeRename.active,'b.txt');assert.equal(beforeRename.files[1].path,'b.txt');
});
test('new edit clears redo; project or account reset removes prior history',()=>{
 const w=workspace(),history=createEditorHistory(w);
 w.files[0].source='one';history.record(w);const old=history.move('undo');
 old.files[0].source='different';history.record(old);
 assert.equal(history.can('redo'),false);history.reset(workspace('unrelated'));
 assert.equal(history.can('undo'),false);assert.equal(history.move('redo'),null);
});
test('selection only and unchanged edits do not create history; retention is bounded',()=>{
 const w=workspace(),history=createEditorHistory(w,2,10000);
 w.active='b.txt';history.selection(w.active);history.record(w);assert.equal(history.can('undo'),false);
 for(let i=0;i<3;i++){w.files[0].source=String(i);history.record(w)}
 assert.equal(history.move('undo').files[0].source,'1');assert.equal(history.move('undo').files[0].source,'0');assert.equal(history.move('undo'),null);
 const tiny=createEditorHistory(w,24,10);w.name='Other';tiny.record(w);assert.equal(tiny.can('undo'),false);
});
test('project-wide literal replacement is atomic, case-sensitive, and preserves dollar text',()=>{
 const w=workspace('needle Needle [x] needle');const plan=planLiteralReplace(w,'needle','$&','project',limits);
 assert.equal(plan.count,4);assert.equal(plan.filesChanged,2);assert.equal(plan.workspace.files[0].source,'$& Needle [x] $&');assert.equal(plan.workspace.files[1].source,'$& $&');assert.equal(w.files[0].source,'needle Needle [x] needle');
});
test('file scope, deletion and punctuation replacement work without regex',()=>{
 const w=workspace('[x] [x]');const plan=planLiteralReplace(w,'[x]','','file',limits);
 assert.equal(plan.workspace.files[0].source,' ');assert.equal(plan.workspace.files[1].source,'needle needle');assert.equal(plan.count,2);
 assert.equal(planLiteralReplace(w,'','x','project',limits).error,'replaceNoMatches');
 assert.equal(planLiteralReplace(w,'[x]','[x]','project',limits).error,'replaceNoMatches');
});
test('byte, file and project limits reject whole operation without mutation',()=>{
 const w=workspace('needle');for(const options of [{...limits,file:8},{...limits,fileFits:()=>false},{...limits,project:8},{...limits,validate:()=>null}]){
 assert.equal(planLiteralReplace(w,'needle','long replacement','project',options).error,'localLimits');assert.equal(w.files[0].source,'needle');
 }
});
test('real UI exposes history and replace controls and clears history across boundaries',()=>{
 for(const id of ['history-undo','history-redo','replace-project'])assert.ok(html.includes('id="'+id+'"'));
 assert.match(js,/state=w;resetEditorHistory\(\);loadedSlot=s/);
 assert.match(js,/user=data\.user;resetEditorHistory\(\)/);
 assert.match(js,/state=fresh\(\);resetEditorHistory\(\)/);
 assert.match(js,/editorHistory\.record\(state\)/);
 assert.match(js,/zipPathsConflict\(state\.files,added\)\|\|added\.some/);
 assert.match(js,/zipPathsConflict\(\[\],w\.files\)/);
 assert.match(js,/zipPathsConflict\(state\.files\.filter\(x=>x!==dialogTarget\)/);
});
