import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../studio/ide-worker.mjs';
const origin='https://studio.veyrost.com';
const js=await(await worker.fetch(new Request(origin+'/studio.js'),{})).text();
const html=await(await worker.fetch(new Request(origin+'/'),{})).text();
const start=js.indexOf('function collectFileOutline('),end=js.indexOf('function jumpToEditorLine(',start);
assert.ok(start>=0&&end>start);
const outline=new Function(js.slice(start,end)+';return collectFileOutline')();
test('JS and TS declarations have stable one-based line positions',()=>{
 const result=outline('src/main.TS','// function ignored() {}\nexport async function load() {}\nconst run = (x) => x;\ninterface Item {}\nexport class Model {}');
 assert.deepEqual(result.symbols.map(({name,line})=>[name,line]),[['load',2],['run',3],['Item',4],['Model',5]]);
 assert.equal(result.limited,false);
});
test('Python definitions and classes are recognized without executing source',()=>{
 assert.deepEqual(outline('app.py','class A:\n    async def read(self):\n        pass\n# def hidden():').symbols.map(x=>[x.kind,x.name,x.line]),[['class','A',1],['def','read',2]]);
});
test('Markdown keeps Unicode and meaningful hashes and ignores fenced code',()=>{
 const result=outline('README.md','# C#\n~~~js\n# hidden\n~~~\n## Салом ###\n# Final');
 assert.deepEqual(result.symbols.map(x=>[x.kind,x.name,x.line]),[['H1','C#',1],['H2','Салом',5],['H1','Final',6]]);
});
test('unsupported types, dotless names and invalid inputs are explicit',()=>{
 for(const path of ['index.html','js','plain.txt',null])assert.equal(outline(path,'function a(){}').supported,false);
 assert.equal(outline('a.js',null).supported,false);
});
test('result, scan and line lengths are bounded and limitation is disclosed',()=>{
 const result=outline('a.js',Array.from({length:101},(_,i)=>'function f'+i+'(){}').join('\n'));
 assert.equal(result.symbols.length,100);assert.equal(result.limited,true);
 assert.equal(outline('a.js','function a(){}\nfunction b(){}',1).limited,true);
 assert.equal(outline('a.js',' '.repeat(600)).limited,true);
 assert.equal(outline('a.js','\n'.repeat(20001)+'function beyond(){}').limited,true);
});
test('outline uses text-only rendering and stale account/file guards',()=>{
 assert.match(html,/<details id="file-outline"/);assert.match(html,/<p id="outline-status" role="status"/);
 const render=js.slice(js.indexOf('function renderFileOutline('),js.indexOf('const collapsedFolders='));
 assert.ok(render.includes('button.textContent='));assert.equal(render.includes('innerHTML'),false);
 for(const term of ['epoch!==authEpoch','version!==editVersion','current()!==f','f.source!==source','jumpToEditorLine(item.line)'])assert.ok(render.includes(term),term);
 assert.ok(js.includes('changed();lineNumbers();invalidateFileOutline()'));
});
