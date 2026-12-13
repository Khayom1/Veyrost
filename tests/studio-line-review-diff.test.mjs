import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../studio/ide-worker.mjs';
const js=await (await worker.fetch(new Request('https://studio.veyrost.com/studio.js'),{})).text();
const source=js.slice(js.indexOf('function repositoryReviewDiff('),js.indexOf('function safeVersionSummary('));
const diff=new Function(source+';return repositoryReviewDiff')();
test('review preserves unchanged interior lines between independent edits',()=>{
 const d=diff('a\nb\nc\nd\ne','a\nx\nc\ny\ne');
 assert.deepEqual(d.rows.map(r=>[r.kind,r.text]),[['context','a'],['delete','b'],['add','x'],['context','c'],['delete','d'],['add','y'],['context','e']]);
 assert.equal(d.limited,false);
});
test('line numbers distinguish insertions and removals',()=>{
 const d=diff('a\nb\nc','a\nnew\nb\nc');
 assert.deepEqual(d.rows.map(r=>[r.kind,r.oldLine,r.newLine]),[['context',1,1],['add',null,2],['context',2,3],['context',3,4]]);
 const removed=diff('a\nb\nc','a\nc');
 assert.deepEqual(removed.rows.map(r=>[r.kind,r.oldLine,r.newLine]),[['context',1,1],['delete',2,null],['context',3,2]]);
});
test('whole-file additions, deletions, empty and unchanged text are distinct',()=>{
 assert.equal(diff(null,'a').rows[0].kind,'add');
 assert.equal(diff('a',null).rows[0].kind,'delete');
 assert.equal(diff(null,'').rows.length,1);
 assert.deepEqual(diff('same','same'),{rows:[],limited:false});
});
test('duplicate lines and Unicode produce deterministic line-level previews',()=>{
 const a='Салом\nx\nx\n世界',b='Салом\nx\n世界\n!';
 const first=diff(a,b);
 assert.deepEqual(diff(a,b),first);
 assert.ok(first.rows.some(r=>r.kind==='context'&&r.text==='世界'));
 assert.ok(first.rows.some(r=>r.kind==='delete'&&r.text==='x'));
 assert.ok(first.rows.some(r=>r.kind==='add'&&r.text==='!'));
});
test('review never exceeds output or quadratic-work budgets and reports limits',()=>{
 const large=diff(Array(401).fill('old').join('\n'),Array(401).fill('new').join('\n'));
 assert.equal(large.limited,true);assert.equal(large.rows.length,160);
 assert.ok(large.rows.some(r=>r.kind==='delete'));assert.ok(large.rows.some(r=>r.kind==='add'));
 const long=diff('a'.repeat(1001),'b');
 assert.equal(long.limited,true);assert.equal(long.rows[0].text.length,1000);
 const capped=diff('a\nb\nc','x\ny\nz',2);assert.equal(capped.rows.length,2);assert.equal(capped.limited,true);
});
test('working-copy and native reviews use the same text-only renderer',()=>{
 assert.ok(js.includes('$("repo-diff-source").textContent=nativeDiffText(change)'));
 assert.ok(js.includes('pre.textContent=nativeDiffText(change)'));
 assert.ok(js.includes('const d=repositoryReviewDiff(change.before,change.after)'));
});
