import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../studio/ide-worker.mjs';
const origin='https://studio.veyrost.com';
const js=await (await worker.fetch(new Request(origin+'/studio.js'),{})).text();
const html=await (await worker.fetch(new Request(origin+'/'),{})).text();
const src=js.slice(js.indexOf('function nativeCommonAncestor('),js.indexOf('function renderNativeMergePlan('));
const {nativeCommonAncestor:ancestor,nativeMergePlan:plan}=new Function(src+';return {nativeCommonAncestor,nativeMergePlan}')();
const w=o=>({files:Object.entries(o).map(([path,source])=>({path,source}))});
const empty=w({});
test('finds nearest common ancestor without modifying pinned commit graph',()=>{
 const repo={commits:[{id:1,parent:null},{id:2,parent:1},{id:3,parent:2},{id:4,parent:2},{id:5,parent:4}]};
 const before=JSON.stringify(repo);
 assert.equal(ancestor(repo,3,5).id,2);assert.equal(ancestor(repo,2,5).id,2);
 assert.equal(ancestor(repo,3,3).id,3);assert.equal(ancestor(repo,99,5),null);
 assert.equal(JSON.stringify(repo),before);
});
test('handles malformed cyclic or disconnected history in bounded traversal',()=>{
 const repo={commits:[{id:1,parent:2},{id:2,parent:1},{id:3,parent:null}]};
 assert.equal(ancestor(repo,1,3),null);
});
test('unchanged content omitted and identical additions and deletions counted once',()=>{
 const base=w({a:'old',b:'keep'}),source=w({b:'keep',c:'new'}),target=w({b:'keep',c:'new'});
 assert.deepEqual(plan(base,source,target).rows,[{path:'a',kind:'same'},{path:'c',kind:'same'}]);
 assert.equal(plan(base,source,target).counts.same,2);
});
test('independent source and target edits distinguished',()=>{
 const base=w({a:'old',b:'old'}),source=w({a:'new',b:'old'}),target=w({a:'old',b:'new'});
 assert.deepEqual(plan(base,source,target).rows,[{path:'a',kind:'source'},{path:'b',kind:'target'}]);
});
test('different edits, add/add and delete/modify report file conflicts',()=>{
 for(const [base,source,target] of [[w({a:'old'}),w({a:'x'}),w({a:'y'})],[empty,w({a:'x'}),w({a:'y'})],[w({a:'old'}),empty,w({a:'y'})]]){
  assert.equal(plan(base,source,target).counts.conflict,1);
 }
});
test('empty text is distinct from deletion',()=>{
 const d=plan(w({a:''}),empty,w({a:'new'}));assert.equal(d.counts.conflict,1);
 assert.equal(plan(empty,w({a:''}),empty).counts.source,1);
});
test('case and ancestor path collisions across branches are flagged',()=>{
 assert.deepEqual(plan(empty,w({'src/A.js':'x'}),w({'src/a.js':'y'})).collisions,['src/A.js','src/a.js']);
 assert.deepEqual(plan(empty,w({'src':'x'}),w({'src/app.js':'y'})).collisions,['src','src/app.js']);
 assert.deepEqual(plan(empty,w({'src/a.js':'x'}),w({'src/b.js':'y'})).collisions,[]);
});
test('analysis is deterministic and never mutates any workspace',()=>{
 const base=w({z:'0',a:'0'}),source=w({z:'1',a:'0'}),target=w({z:'0',a:'2'});
 const before=JSON.stringify([base,source,target]);
 assert.deepEqual(plan(base,source,target),plan(base,source,target));
 assert.equal(JSON.stringify([base,source,target]),before);
});
test('review uses localized read-only disclosure and text-only presentation',()=>{
 for(const id of ['native-pull-plan','native-plan-summary','native-plan-list'])assert.equal(html.split('id="'+id+'"').length,2);
 assert.ok(js.includes('renderNativeMergePlan(repo,p);nativeReviewFiles'));
 assert.ok(js.includes('Pinned revisions only; no merge performed.'));
 assert.ok(js.includes('item.textContent=tr(row.kind'));
 assert.ok(js.includes('nativeMergeReadiness(repo,p)!=="nativeMergeReady"'));
});
