import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../studio/ide-worker.mjs';
const js=await(await worker.fetch(new Request('https://studio.veyrost.com/studio.js'),{})).text();
const a=js.slice(js.indexOf('function repositoryChanges('),js.indexOf('let repoView='));
const b=js.slice(js.indexOf('function nativeSame('),js.indexOf('function nativeMergeReadiness('));
const {nativeInit,nativeApply,nativeHead,nativeName,nativeBackup,readNativeBackup}=new Function('deviceSnapshotWorkspace','credentialFindings','byteSize',a+b+';return {nativeInit,nativeApply,nativeHead,nativeName,nativeBackup,readNativeBackup}')(w=>structuredClone(w),()=>[],s=>new TextEncoder().encode(s).length);
const w=s=>({name:'Repo',active:'a.txt',files:[{path:'a.txt',source:s}]});
const apply=(r,kind,opts={},s='one')=>nativeApply(r,{kind,...opts},w(s),2000);
test('local branches isolate commits and fast-forward an explicitly opened pull request',()=>{let r=nativeInit(w('one'),1000,'Initial');r=apply(r,'branch',{name:'feature'}).repo;r=apply(r,'checkout',{name:'feature'}).repo;r=apply(r,'commit',{message:'Change'},'two').repo;assert.equal(nativeHead(r,'main').workspace.files[0].source,'one');assert.equal(nativeHead(r,'feature').workspace.files[0].source,'two');r=apply(r,'pull',{source:'feature',target:'main',title:'Update'},'two').repo;r=apply(r,'checkout',{name:'main'},'two').repo;const result=apply(r,'merge',{id:r.pulls[0].id});assert.equal(result.checkout.files[0].source,'two');assert.equal(result.repo.pulls[0].state,'merged');assert.equal(nativeHead(result.repo,'main').id,nativeHead(result.repo,'feature').id)});
test('checkout with uncommitted changes and stale pull request merge fail closed',()=>{let r=nativeInit(w('one'),1000,'Initial');r=apply(r,'branch',{name:'feature'}).repo;assert.throws(()=>apply(r,'checkout',{name:'feature'},'dirty'),/nativeDirty/);r=apply(r,'checkout',{name:'feature'}).repo;r=apply(r,'commit',{message:'Change'},'two').repo;r=apply(r,'pull',{source:'feature',target:'main',title:'Update'},'two').repo;r=apply(r,'commit',{message:'Another'},'three').repo;assert.throws(()=>apply(r,'merge',{id:r.pulls[0].id},'three'),/nativeConflict/);assert.equal(r.pulls[0].state,'open')});
test('issues are independent from code and can be closed and reopened',()=>{const r=nativeInit(w('one'),1000,'Initial'),created=apply(r,'issue',{title:'Fix docs'}).repo;assert.equal(r.issues.length,0);const closed=apply(created,'toggleIssue',{id:created.issues[0].id}).repo;assert.equal(closed.issues[0].state,'closed');assert.equal(apply(closed,'toggleIssue',{id:closed.issues[0].id}).repo.issues[0].state,'open');assert.equal(nativeHead(closed,'main').id,1)});
test('branch names and duplicate names are rejected',()=>{for(const name of ['../a','a//b','a/.git','a.lock',''])assert.equal(nativeName(name),false);const r=nativeInit(w('one'),1000,'Initial');assert.throws(()=>apply(r,'branch',{name:'MAIN'}),/nativeInvalid/);assert.equal(nativeName('feature/new-ui'),true)});
test('local record writes preserve repository state and guard revision and account transitions',()=>{assert.match(js,/existing\?\.repository\?\{repository:existing\.repository\}/);assert.match(js,/row\.revision!==rev/);assert.match(js,/function resetRepositoryView\(\)\{nativeReset\(\)/)});

test('full repository backup round-trips branches and working copy, rejects unsupported fields',()=>{let r=nativeInit(w('one'),1000,'Initial');r=apply(r,'branch',{name:'feature'}).repo;const backup=nativeBackup(w('dirty'),r);assert.equal(backup.format,'veyrost-native-repository-v1');const restored=readNativeBackup(JSON.parse(JSON.stringify(backup)));assert.equal(restored.workspace.files[0].source,'dirty');assert.equal(restored.repository.branches.length,2);assert.throws(()=>readNativeBackup({...backup,unknown:true}),/nativeBackupInvalid/);assert.throws(()=>readNativeBackup({...backup,repository:{...r,unknown:true}}),/nativeBackupInvalid/);assert.throws(()=>readNativeBackup({...backup,repository:{...r,commits:[{...r.commits[0],extra:'not allowed'}]}}),/nativeBackupInvalid/)});


test('backup rejects inconsistent repository graphs and forged merge records',()=>{
 let r=nativeInit(w('one'),1000,'Initial');
 r=apply(r,'branch',{name:'feature'}).repo;
 r=apply(r,'checkout',{name:'feature'}).repo;
 r=apply(r,'commit',{message:'Feature'},'two').repo;
 r=apply(r,'pull',{source:'feature',target:'main',title:'Review'},'two').repo;
 const good=nativeBackup(w('two'),r);
 const corrupt=fn=>{const copy=structuredClone(good);fn(copy.repository);assert.throws(()=>readNativeBackup(copy),/nativeInvalid|nativeBackupInvalid/);};
 corrupt(repo=>{repo.branches[0].name='MAIN'});
 corrupt(repo=>{repo.branches.push({name:'FEATURE',head:1})});
 corrupt(repo=>{repo.branches.push({name:'feature/sub',head:1})});
 corrupt(repo=>{repo.commits[1].parent=null});
 corrupt(repo=>{repo.pulls[0].state='merged'});
 corrupt(repo=>{repo.pulls[0].sourceHead=repo.pulls[0].targetHead});
 corrupt(repo=>{repo.branches.find(b=>b.name==='feature').head=1});
 corrupt(repo=>{repo.pulls.push({...repo.pulls[0],id:repo.next++})});
 assert.deepEqual(readNativeBackup(good),good);
 r=apply(r,'checkout',{name:'main'},'two').repo;
 r=apply(r,'merge',{id:r.pulls[0].id}).repo;
 assert.equal(readNativeBackup(nativeBackup(w('two'),r)).repository.pulls[0].state,'merged');
 r=apply(r,'commit',{message:'Later main work'},'three').repo;
 assert.equal(readNativeBackup(nativeBackup(w('three'),r)).repository.pulls[0].state,'merged');
 assert.throws(()=>apply(r,'pull',{source:'feature',target:'main',title:'Already integrated'},'three'),/nativeInvalid/);
});
