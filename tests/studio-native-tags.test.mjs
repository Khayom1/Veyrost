import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../studio/ide-worker.mjs';
const html=await(await worker.fetch(new Request('https://studio.veyrost.com/'),{})).text();
const js=await(await worker.fetch(new Request('https://studio.veyrost.com/studio.js'),{})).text();
const a=js.slice(js.indexOf('function repositoryChanges('),js.indexOf('let repoView='));
const b=js.slice(js.indexOf('function nativeSame('),js.indexOf('function nativeMergeReadiness('));
const {nativeInit,nativeApply,nativeHead,nativeBackup,readNativeBackup,nativeTagName,nativeTagSnapshot}=new Function('deviceSnapshotWorkspace','credentialFindings','byteSize',a+b+';return {nativeInit,nativeApply,nativeHead,nativeBackup,readNativeBackup,nativeTagName,nativeTagSnapshot}')(w=>structuredClone(w),files=>files.some(f=>f.source==='synthetic-secret')?[{}]:[],s=>new TextEncoder().encode(s).length);
const w=source=>({name:'Repo',active:'a.txt',files:[{path:'a.txt',source}]});
const apply=(repo,action,source='one')=>nativeApply(repo,action,w(source),2000);
function tagged(){
 const original=nativeInit(w('one'),1000,'Initial');
 return apply(original,{kind:'createTag',name:'v1.0.0',commit:1,expectedHead:1}).repo;
}
test('legacy repository and backup retain version 1 until a tag is created',()=>{
 const original=nativeInit(w('one'),1000,'Initial');
 assert.equal(original.version,1);
 assert.equal(nativeBackup(w('one'),original).format,'veyrost-native-repository-v1');
 assert.deepEqual(readNativeBackup(nativeBackup(w('one'),original)).repository,original);
 const next=apply(original,{kind:'createTag',name:'v1.0.0',commit:1,expectedHead:1}).repo;
 assert.equal(original.version,1);assert.equal(next.version,2);
 assert.deepEqual(next.tags,[{name:'v1.0.0',commit:1,updated:2000}]);
 assert.deepEqual(next.commits,original.commits);assert.equal(next.next,original.next);
});
test('tagged snapshots remain pinned across later changes and are never current editor exports',()=>{
 let repo=tagged();repo=apply(repo,{kind:'commit',message:'New'},'two').repo;
 assert.equal(nativeHead(repo,'main').workspace.files[0].source,'two');
 assert.equal(nativeTagSnapshot(repo,'v1.0.0',x=>structuredClone(x)).files[0].source,'one');
 assert.equal(nativeTagSnapshot(repo,'missing',x=>x),null);
 assert.equal(nativeTagSnapshot(repo,'v1.0.0',()=>null),null);
});
test('invalid, duplicate, credential-like and stale tag inputs fail closed',()=>{
 const repo=tagged(),before=JSON.stringify(repo);
 for(const name of ['','../v1','v1/2','v1..2','v1.lock','v1.','x'.repeat(49),'synthetic-secret','V1.0.0']){
  assert.throws(()=>apply(repo,{kind:'createTag',name,commit:1,expectedHead:1}),/nativeInvalid/);
 }
 assert.throws(()=>apply(repo,{kind:'createTag',name:'v2',commit:99,expectedHead:1}),/nativeInvalid/);
 assert.throws(()=>apply(repo,{kind:'createTag',name:'v2',commit:1,expectedHead:99}),/nativeInvalid/);
 assert.equal(JSON.stringify(repo),before);
 assert.equal(nativeTagName('release-2.0_rc1'),true);
});
test('tagging a foreign branch commit is rejected',()=>{
 let repo=tagged();repo=apply(repo,{kind:'branch',name:'feature'}).repo;
 repo=apply(repo,{kind:'checkout',name:'feature'}).repo;
 repo=apply(repo,{kind:'commit',message:'Feature'},'two').repo;
 const foreign=nativeHead(repo,'feature').id;
 repo=apply(repo,{kind:'checkout',name:'main'},'two').repo;
 assert.throws(()=>apply(repo,{kind:'createTag',name:'v2',commit:foreign,expectedHead:1}),/nativeInvalid/);
});
test('version 2 backup round trips and rejects mismatched formats and forged tags',()=>{
 const repo=tagged(),backup=nativeBackup(w('one'),repo);
 assert.equal(backup.format,'veyrost-native-repository-v2');
 assert.deepEqual(readNativeBackup(backup).repository,repo);
 assert.throws(()=>readNativeBackup({...backup,format:'veyrost-native-repository-v1'}),/nativeBackupInvalid/);
 for(const tags of [[{name:'v1',commit:99,updated:1}],[{name:'v1',commit:1,updated:1,extra:1}],[],[{name:'v1',commit:1,updated:-1}],[{name:'v1',commit:1,updated:1},{name:'V1',commit:1,updated:1}]]){
  assert.throws(()=>readNativeBackup({...backup,repository:{...repo,tags}}),/nativeInvalid|nativeBackupInvalid/);
 }
});
test('tag limit is enforced without silently replacing older tags',()=>{
 let repo=tagged();
 for(let i=2;i<=32;i++)repo=apply(repo,{kind:'createTag',name:'tag-'+i,commit:1,expectedHead:1}).repo;
 assert.equal(repo.tags.length,32);
 assert.throws(()=>apply(repo,{kind:'createTag',name:'overflow',commit:1,expectedHead:1}),/nativeInvalid/);
 assert.equal(repo.tags[0].name,'v1.0.0');
});
test('local ZIP uses pinned snapshot and requires confirmation, with localized UI',()=>{
 for(const id of ['native-tags','native-tag-name','native-tag-commit','native-tag-create','native-tag-list'])assert.equal(html.split('id="'+id+'"').length,2);
 assert.ok(js.includes('nativeTagSnapshot(record.repository,name,deviceSnapshotWorkspace)'));
 assert.ok(js.includes('zipProject(snapshot.files)'));
 assert.ok(js.includes('confirm(tr("nativeTagExportConfirm")'));
 assert.ok(js.includes('record.revision!==deviceRevision'));
});
