import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../studio/ide-worker.mjs';
const base='https://studio.veyrost.com';
const js=await(await worker.fetch(new Request(base+'/studio.js'),{})).text();
const html=await(await worker.fetch(new Request(base+'/'),{})).text();
const code=js.slice(js.indexOf('function findEditorMatch('),js.indexOf('function clearSearchResults()'));
const {findEditorMatch,planSelectedReplace}=new Function(code+';return {findEditorMatch,planSelectedReplace}')();
test('literal navigation supports next, previous, wrapping and invalid input',()=>{
 assert.deepEqual(findEditorMatch('x x','x',0,0,'next'),{start:0,end:1,wrapped:false});
 assert.deepEqual(findEditorMatch('x x','x',0,1,'next'),{start:2,end:3,wrapped:false});
 assert.deepEqual(findEditorMatch('x x','x',2,3,'next'),{start:0,end:1,wrapped:true});
 assert.deepEqual(findEditorMatch('x x','x',0,1,'previous'),{start:2,end:3,wrapped:true});
 assert.deepEqual(findEditorMatch('x x','x',2,3,'previous'),{start:0,end:1,wrapped:false});
 assert.deepEqual(findEditorMatch('Салом [x]','[x]',0,0,'next'),{start:6,end:9,wrapped:false});
 for(const args of [['abc','z',0,0,'next'],['abc','',0,0,'previous'],['abc','a',-1,0,'next'],['abc','a',0,4,'next'],['abc','a',0,0,'invalid']])assert.equal(findEditorMatch(...args),null);
});
test('selected replacement is atomic and literal, with no other-file changes',()=>{
 const w={name:'test',active:'a',files:[{path:'a',source:'x x'},{path:'b',source:'x'}]},limits={file:20,project:50,fileFits:s=>s.length<=20,validate:x=>x};
 assert.deepEqual(planSelectedReplace(w,'x','$&',2,3,limits).workspace.files,[{path:'a',source:'x $&'},{path:'b',source:'x'}]);
 assert.equal(planSelectedReplace(w,'x','',0,1,limits).cursor,0);
 assert.equal(planSelectedReplace(w,'x','y',1,2,limits).error,'matchSelect');
 assert.equal(planSelectedReplace(w,'x','x',0,1,limits).error,'replaceNoMatches');
 assert.equal(planSelectedReplace(w,'x','y'.repeat(30),0,1,limits).error,'localLimits');
 assert.equal(planSelectedReplace(w,'x','y',0,1,{...limits,validate:()=>null}).error,'localLimits');
 assert.equal(w.files[0].source,'x x');
});
test('accessible editor controls, shortcuts and history wiring are present',()=>{
 for(const id of ['find-next','find-previous','replace-selected','match-status'])assert.equal(html.split('id="'+id+'"').length,2);
 assert.match(html,/id="match-status"[^>]+role="status"/);
 assert.ok(js.includes('e.key==="F3"'));
 assert.ok(js.includes('state.files=plan.workspace.files;state.active=plan.workspace.active;changed();draw()'));
 assert.doesNotThrow(()=>new Function(js));
});
