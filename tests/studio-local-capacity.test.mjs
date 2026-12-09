import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../studio/ide-worker.mjs';
const js=await(await worker.fetch(new Request('https://studio.veyrost.com/studio.js'),{})).text();
const start=js.indexOf('const LOCAL_FILES=');
const end=js.indexOf('const importFits=',start);
assert.ok(start>=0&&end>start);
const {localFileFits,localProjectFits,cloudProjectFits,serializedFileSize}=new Function(js.slice(start,end)+';return {localFileFits,localProjectFits,cloudProjectFits,serializedFileSize}')();
const file=(i,source='hello')=>({path:'src/file-'+i+'.txt',source});
const workspace=files=>({name:'Capacity test',files,active:files[0]?.path??null});
test('free device workspaces can exceed cloud file counts without increasing cloud quota',()=>{
 const files=Array.from({length:512},(_,i)=>file(i));
 assert.equal(localProjectFits(workspace(files)),true);
 assert.equal(cloudProjectFits(workspace(files)),false);
 assert.equal(localProjectFits(workspace([...files,file(512)])),false);
 assert.equal(cloudProjectFits(workspace(files.slice(0,30))),true);
});
test('UTF-8 file capacity separates local and cloud limits',()=>{
 assert.equal(localFileFits('a'.repeat(1048576)),true);
 assert.equal(localFileFits('a'.repeat(1048577)),false);
 assert.equal(localFileFits('é'.repeat(524289)),false);
 const project=workspace([file(1,'a'.repeat(100000))]);
 assert.equal(localProjectFits(project),true);
 assert.equal(cloudProjectFits(project),false);
});
test('serialized size includes escaping, Unicode, metadata and updated source',()=>{
 const a=file(1,'é\n"');
 assert.equal(serializedFileSize(a),Buffer.byteLength(JSON.stringify(a)));
 const old=serializedFileSize(a);
 a.source+='📁';
 assert.equal(serializedFileSize(a),Buffer.byteLength(JSON.stringify(a)));
 assert.ok(serializedFileSize(a)>old);
 const near=workspace(Array.from({length:15},(_,i)=>file(i,'a'.repeat(1048576))));
 assert.equal(localProjectFits(near),true);
 assert.equal(localProjectFits(workspace([...near.files,file(16,'a'.repeat(1048576))])),false);
});
test('device library has no fixed count or global byte quota imposed by Studio',()=>{
 assert.doesNotMatch(js,/records\.length>=10|2500000/);
 assert.match(js,/store\.openCursor\(\)/);
 assert.match(js,/QuotaExceededError/);
});
