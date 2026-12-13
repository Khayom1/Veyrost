import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../studio/ide-worker.mjs';
const js=await(await worker.fetch(new Request('https://studio.veyrost.com/studio.js'),{})).text();
const a=js.slice(js.indexOf('function repositoryChanges('),js.indexOf('let repoView='));
const b=js.slice(js.indexOf('function nativeSame('),js.indexOf('function nativeMergeReadiness('));
const M=new Function('deviceSnapshotWorkspace','credentialFindings','byteSize',a+b+';return {nativeInit,nativeApply,nativeHead,nativeBackup,readNativeBackup,nativeIsProtected,nativeForkRecord,nativeRestoreAllowed}')(w=>structuredClone(w),()=>[],s=>Buffer.byteLength(s));
const w=source=>({name:'Repo',active:'a.txt',files:[{path:'a.txt',source}]});
const apply=(r,action,source='old')=>M.nativeApply(r,action,w(source),2000);
const fixture=()=>M.nativeInit(w('old'),1000,'Initial');
const protect=(r,name='main',enabled=true,source='old')=>apply(r,{kind:'setProtection',name,enabled,expectedHead:M.nativeHead(r,name).id},source).repo;
test('explicit local protection upgrades only the candidate repository and blocks direct commits',()=>{
 const original=fixture(),r=protect(original);
 assert.equal(original.version,1);assert.equal(r.version,3);assert.deepEqual(r.protectedBranches,['main']);
 assert.ok(M.nativeIsProtected(r,'main'));assert.throws(()=>apply(r,{kind:'commit',message:'Direct'},'new'),/nativeProtected/);
 assert.equal(r.commits.length,1);assert.equal(original.commits.length,1);
});
test('protected dirty work can move atomically to a new branch without a commit',()=>{
 const r=protect(fixture()),before=JSON.stringify(r),act={kind:'branchForChanges',name:'feature',expectedHead:1,expectedBranch:'main'};
 const out=apply(r,act,'unsaved');
 assert.equal(out.repo.current,'feature');assert.equal(out.checkout.files[0].source,'unsaved');assert.equal(out.repo.commits.length,1);
 assert.equal(M.nativeHead(out.repo,'main').id,1);assert.equal(M.nativeHead(out.repo,'feature').id,1);
 const committed=apply(out.repo,{kind:'commit',message:'Feature'},'unsaved').repo;
 assert.equal(M.nativeHead(committed,'main').id,1);assert.equal(M.nativeHead(committed,'feature').workspace.files[0].source,'unsaved');
 assert.equal(JSON.stringify(r),before);
 for(const bad of [{...act,name:'MAIN'},{...act,expectedHead:9},{...act,expectedBranch:'other'}])assert.throws(()=>apply(r,bad,'unsaved'),/nativeInvalid|nativeConflict/);
 assert.throws(()=>apply(r,act,'old'),/nativeConflict/);
 assert.throws(()=>apply(fixture(),act,'unsaved'),/nativeConflict/);
});
test('reviewed fast-forward merge remains allowed; snapshot restore and direct commit stay blocked',()=>{
 let r=protect(fixture());
 r=apply(r,{kind:'branch',name:'feature'}).repo;r=apply(r,{kind:'checkout',name:'feature'}).repo;r=apply(r,{kind:'commit',message:'Feature'},'new').repo;
 r=apply(r,{kind:'pull',source:'feature',target:'main',title:'Review'},'new').repo;r=apply(r,{kind:'checkout',name:'main'},'new').repo;
 const merged=apply(r,{kind:'merge',id:r.pulls[0].id});
 assert.equal(merged.checkout.files[0].source,'new');assert.ok(M.nativeIsProtected(merged.repo,'main'));
 const head=M.nativeHead(merged.repo,'main').id;assert.equal(M.nativeRestoreAllowed(merged.repo,1),false);
 assert.throws(()=>apply(merged.repo,{kind:'restoreSnapshot',id:1,expectedHead:head},'new'),/nativeProtected/);
 assert.throws(()=>apply(merged.repo,{kind:'commit',message:'Direct'},'another'),/nativeProtected/);
});
test('removing protection is explicit and version remains compatible with v3 reader',()=>{
 const r=protect(fixture());assert.throws(()=>apply(r,{kind:'setProtection',name:'main',expectedHead:9,enabled:false}),/nativeConflict/);
 const removed=protect(r,'main',false);assert.equal(removed.version,3);assert.deepEqual(removed.protectedBranches,[]);
 assert.equal(M.readNativeBackup(M.nativeBackup(w('old'),removed)).repository.version,3);
 assert.equal(apply(removed,{kind:'commit',message:'Direct'},'new').repo.commits.length,2);
});
test('v3 backup and independent local fork preserve policy and reject malformed policy metadata',()=>{
 const r=protect(fixture()),backup=M.nativeBackup(w('old'),r);
 assert.deepEqual(M.readNativeBackup(backup).repository.protectedBranches,['main']);
 for(const mutate of [x=>x.protectedBranches=['unknown'],x=>x.protectedBranches=['main','main'],x=>x.protectedBranches='main',x=>{x.version=1;delete x.tags}]){
  const bad=structuredClone(backup);mutate(bad.repository);bad.format='veyrost-native-repository-v'+bad.repository.version;
  assert.throws(()=>M.readNativeBackup(bad),/nativeInvalid|nativeBackupInvalid/);
 }
 const fork=M.nativeForkRecord({id:'source',revision:1,workspace:w('old'),repository:r},1,'fork',3000);
 assert.deepEqual(fork.repository.protectedBranches,['main']);assert.notEqual(fork.id,'source');
});
test('UI and transaction guard describe local-only protection rather than server permissions',()=>{
 for(const term of ['nativeIsProtected(next,next.current)','nativeProtected','nativeProtectionHelp','nativeBranchForChangesConfirm','expectedBranch:repo.current','expectedHead:b.head'])assert.ok(js.includes(term),term);
 assert.ok(js.includes('This is not server-side access control.'));
});
