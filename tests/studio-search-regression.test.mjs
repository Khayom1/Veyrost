import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../studio/ide-worker.mjs';

const js=await (await worker.fetch(new Request('https://studio.veyrost.com/studio.js'),{})).text();
const source=js.slice(js.indexOf('function collectSearchMatches('),js.indexOf('function clearSearchResults()'));
const collect=new Function(source+';return collectSearchMatches')();

test('finds every non-overlapping literal match on the same line with correct offsets',()=>{
 const result=collect([{path:'a.js',source:'abc abc\nСалом abc'},{path:'b.js',source:'abc'}],'abc');
 assert.deepEqual(result.matches.map(({path,line,column,pos})=>({path,line,column,pos})),[
  {path:'a.js',line:1,column:1,pos:0},{path:'a.js',line:1,column:5,pos:4},
  {path:'a.js',line:2,column:7,pos:14},{path:'b.js',line:1,column:1,pos:0}
 ]);
 assert.equal(result.truncated,false);
});
test('bounds result count and reports truncation only when a further match exists',()=>{
 const f=[{path:'a',source:'x '.repeat(101)}];
 assert.equal(collect(f,'x').matches.length,100);
 assert.equal(collect(f,'x').truncated,true);
 assert.equal(collect([{path:'a',source:'x '.repeat(100)}],'x').truncated,false);
 assert.deepEqual(collect(f,''),{matches:[],truncated:false});
 assert.deepEqual(collect(f,'z'),{matches:[],truncated:false});
});
test('literal punctuation and long lines preserve selection positions and relevant snippets',()=>{
 const result=collect([{path:'a',source:'a'.repeat(300)+'[x]'}],'[x]');
 assert.equal(result.matches[0].pos,300);
 assert.ok(result.matches[0].excerpt.includes('[x]'));
 assert.ok(result.matches[0].excerpt.length<=141);
});
test('search results are invalidated after edits, query changes, redraws and stale auth epochs',()=>{
 assert.ok(js.includes('function changed(){clearSearchResults();editVersion++'));
 assert.ok(js.includes('$("find").oninput=clearSearchResults'));
 assert.ok(js.includes('version!==editVersion||epoch!==authEpoch||$("find").value!==needle'));
 assert.ok(js.includes('out.replaceChildren();out.hidden=true'));
 assert.ok(js.includes('ta.setSelectionRange(match.pos,match.pos+needle.length);lineNumbers()'));
});
