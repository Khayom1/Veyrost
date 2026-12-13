import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../studio/ide-worker.mjs';
const js=await(await worker.fetch(new Request('https://studio.veyrost.com/studio.js'),{})).text();
const source=js.slice(js.indexOf('function nativePlanFileRecovery('),js.indexOf('function recoverNativeFile('));
const plan=new Function(source+';return nativePlanFileRecovery')();
const w=(files,active='a')=>({name:'Workspace',active,files:Object.entries(files).map(([path,source])=>({path,source}))});
const check=x=>x;
test('restore a historical file without overwriting unrelated working changes',()=>{
 const current=w({a:'new',b:'unsaved work'}),snapshot=w({a:'old',b:'older',c:'not requested'});
 const old=JSON.stringify([current,snapshot]);
 const result=plan(current,snapshot,'a',check);
 assert.deepEqual(result,w({a:'old',b:'unsaved work'}));
 assert.equal(JSON.stringify([current,snapshot]),old);
});
test('restore an absent file without deleting anything or changing workspace name',()=>{
 const current=w({b:'current'},'b'),snapshot=w({a:'old'});
 assert.deepEqual(plan(current,snapshot,'a',check),{name:'Workspace',active:'a',files:[{path:'b',source:'current'},{path:'a',source:'old'}]});
});
test('empty historical text is a valid file, not a deletion',()=>{
 assert.equal(plan(w({a:'new'}),w({a:''}),'a',check).files[0].source,'');
});
test('unavailable path, unchanged content and rejected workspace fail closed',()=>{
 assert.equal(plan(w({a:'same'}),w({a:'same'}),'a',check),null);
 assert.equal(plan(w({a:'new'}),w({b:'old'}),'a',check),null);
 assert.equal(plan(w({a:'new'}),w({a:'old'}),'a',()=>null),null);
});
test('UI guards against stale project, revision, editor state and account transitions',()=>{
 for(const part of ['nativeRecord!==record','deviceId!==expected.id','deviceRevision!==expected.rev','editVersion!==expected.version','authEpoch!==expected.epoch','deviceGeneration!==expected.generation','nativeAncestor(repo,commit.id,head.id)','nativePlanFileRecovery(state,commit.workspace,path,deviceSnapshotWorkspace)','confirm(tr("nativeFileRecoveryConfirm")','state.files=next.files;state.active=next.active;changed();setRepoView("edit");draw()'])assert.ok(js.includes(part),part);
});
