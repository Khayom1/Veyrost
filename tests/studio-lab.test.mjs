import test from 'node:test';
import assert from 'node:assert/strict';
import {validPath,initialWorkspace,normalizeWorkspace,parseBackup,translateStudio,MAX_FILES,MAX_SOURCE} from '../assets/studio-lab.mjs';

test('accepts ordinary relative paths',()=> {
  for(const path of ['index.html','src/app.js','assets/style.css','.gitignore']) assert.equal(validPath(path),true);
});
test('rejects traversal, absolute and malformed paths',()=>{
  for(const path of ['','/index.html','../secret','src/../secret','a//b','a/','a/./b','a\\b','https://example.com','a b','x'.repeat(101),null]) assert.equal(validPath(path),false);
});
test('restores valid files and selects a safe existing file',()=>{
  const workspace={name:'Example',active:'missing',files:[{path:'src/app.js',source:'hello'}]};
  assert.deepEqual(normalizeWorkspace(workspace),{...workspace,active:'src/app.js'});
  assert.deepEqual(normalizeWorkspace({name:'Empty',active:'missing',files:[]}),{name:'Empty',active:null,files:[]});
});
test('invalid storage falls back to starter workspace',()=>{
  const f={path:'index.html',source:'x'};
  for(const value of [null,{name:'x',files:[f,f]},{name:'x',files:[{path:'../x',source:''}]},{name:'x',files:[{path:'x',source:'a'.repeat(MAX_SOURCE+1)}]},{name:'x',files:Array.from({length:MAX_FILES+1},(_,i)=>({path:String(i),source:''}))}]) assert.deepEqual(normalizeWorkspace(value),initialWorkspace());
});

test('backup restores exact valid source and rejects invalid input without resetting current state',()=>{
 const source={name:'Restored',active:'src/a.js',files:[{path:'src/a.js',source:'hello\\nworld'}]};
 assert.deepEqual(parseBackup(JSON.stringify(source)),source);
 for(const text of ['{','null','{}',JSON.stringify({...source,files:[{path:'../x',source:''}]}),JSON.stringify({...source,files:[source.files[0],source.files[0]]})])assert.equal(parseBackup(text),null);
});

test('Studio localizes editor controls and interpolates paths without changing source text',()=>{
 assert.equal(translateStudio('Files','tg'),'Файлҳо');
 assert.equal(translateStudio('Files','ru'),'Файлы');
 assert.equal(translateStudio('Files','en'),'Files');
 assert.equal(translateStudio('Delete {path} from this tab?','tg','src/app.js'),'Файл src/app.js аз ин варақа ҳазф шавад?');
 assert.equal(translateStudio('Unknown','tg'),'Unknown');
});
