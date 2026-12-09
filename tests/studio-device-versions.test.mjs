import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../studio/ide-worker.mjs';
const origin='https://studio.veyrost.com';
const [html,js]=await Promise.all(['/','/studio.js'].map(async p=>(await worker.fetch(new Request(origin+p),{})).text()));
const begin=js.indexOf('function deviceSnapshotPlan('),end=js.indexOf('let deviceDbPromise=',begin);
assert.ok(begin>=0&&end>begin);
const {deviceSnapshotPlan,deviceSnapshotMetadata,deviceLibraryFilter}=new Function(js.slice(begin,end)+';return {deviceSnapshotPlan,deviceSnapshotMetadata,deviceLibraryFilter}')();
const w=(name='Project',source='sample')=>({name,active:'a.txt',files:[{path:'a.txt',source}]});
const snapshot=(revision,workspace=w())=>({revision,updated:revision*1000,workspace});
const valid=x=>x?.files?.length&&x.name!=='invalid'?structuredClone(x):null;
const bytes=x=>new TextEncoder().encode(JSON.stringify(x)).length;
const plan=(existing,keep,maxCount=8,maxBytes=32*1024*1024)=>deviceSnapshotPlan(existing,w('New'),keep,9999,valid,bytes,maxCount,maxBytes);
test('new save and opt-out do not automatically retain old contents',()=>{
 assert.deepEqual(plan(undefined,true).snapshots,[]);
 assert.deepEqual(plan(snapshot(3),false).snapshots,[]);
});
test('opt-in preserves exact previous revision and existing snapshots, detached from inputs',()=>{
 const existing={...snapshot(3,w('Old','previous')),snapshots:[snapshot(2),snapshot(1)]};
 const result=plan(existing,true);assert.deepEqual(result.snapshots.map(x=>x.revision),[3,2,1]);
 existing.workspace.files[0].source='mutated';assert.equal(result.snapshots[0].workspace.files[0].source,'previous');
 assert.equal(result.skipped,false);
});
test('opt-out keeps earlier explicitly retained versions but not the previous current version',()=>{
 const existing={...snapshot(3),snapshots:[snapshot(2),snapshot(1)]};
 assert.deepEqual(plan(existing,false).snapshots.map(x=>x.revision),[2,1]);
});
test('bounded retention, byte limits and invalid records cannot corrupt current save',()=>{
 const existing={...snapshot(4),snapshots:[snapshot(3,w('invalid')),snapshot(2),snapshot(1)]};
 assert.deepEqual(plan(existing,true,2).snapshots.map(x=>x.revision),[4,2]);assert.equal(plan(existing,true,2).skipped,true);
 assert.deepEqual(plan(existing,true,8,1).snapshots,[]);assert.equal(plan(existing,true,8,1).skipped,true);
});
test('duplicate and malformed revisions are skipped, not restored',()=>{
 const existing={...snapshot(3),snapshots:[snapshot(3),{revision:-1,updated:0,workspace:w()},snapshot(2),snapshot(2)]};
 assert.deepEqual(plan(existing,true).snapshots.map(x=>x.revision),[3,2]);
});
test('metadata excludes content and limits visible rows',()=>{
 const data=deviceSnapshotMetadata({snapshots:[snapshot(2,w('Private','sample content')),snapshot(-1)]});
 assert.deepEqual(data,[{revision:2,updated:2000,count:1}]);assert.ok(!JSON.stringify(data).includes('sample content'));
});
test('library filtering and sorting are case-insensitive and do not mutate original records',()=>{
 const rows=[{name:'Alpha',updated:2},{name:'Beta',updated:1},{name:'Alpine',updated:3}];
 assert.deepEqual(deviceLibraryFilter(rows,'AL','newest').map(x=>x.name),['Alpine','Alpha']);
 assert.deepEqual(deviceLibraryFilter(rows,'','oldest').map(x=>x.name),['Beta','Alpha','Alpine']);
 assert.deepEqual(deviceLibraryFilter(rows,'','name').map(x=>x.name),['Alpha','Alpine','Beta']);
 assert.equal(rows[0].name,'Alpha');
});
test('version UI keeps local copies isolated and verifies revision before reads and writes',()=>{
 for(const id of ['device-versions','device-version-list','device-keep-version','editor-keep-version','device-clear-versions','device-filter','device-sort'])assert.ok(html.includes('id="'+id+'"'),id);
 assert.match(js,/currentRow\.revision!==row\.revision/);
 assert.match(js,/record\.revision!==ctx\.revision/);
 assert.match(js,/store\.add\(\{id,revision:1,updated:Date\.now\(\),workspace:safe,snapshots:\[\]\}\)/);
 assert.match(js,/closeDeviceVersions\(\);replaceWorkspace\(safe\)/);
 assert.match(js,/credentialFindings\(safe\.files\)\.length/);
 assert.match(js,/user=data\.user;resetEditorHistory\(\);closeDeviceVersions\(\)/);
});
