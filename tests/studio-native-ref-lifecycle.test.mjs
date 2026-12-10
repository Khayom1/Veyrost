import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../studio/ide-worker.mjs';
const js=await(await worker.fetch(new Request('https://studio.veyrost.com/studio.js'),{})).text();
const a=js.slice(js.indexOf('function repositoryChanges('),js.indexOf('let repoView='));
const b=js.slice(js.indexOf('function nativeSame('),js.indexOf('function nativeMergeReadiness('));
const M=new Function('deviceSnapshotWorkspace','credentialFindings','byteSize',a+b+';return {nativeInit,nativeApply,nativeHead,nativeBranchComparison,nativeCanDeleteBranch,nativeCanRenameBranch,nativeBranchNameAvailable,nativeBackup,readNativeBackup}')(w=>structuredClone(w),()=>[],s=>Buffer.byteLength(s));
const w=s=>({name:'Repo',active:'a.txt',files:[{path:'a.txt',source:s}]});
const apply=(repo,action,s='old')=>M.nativeApply(repo,action,w(s),2000).repo;
const initial=()=>M.nativeInit(w('old'),1000,'Initial');
test('create a branch from a pinned historical commit without moving current branch or changing files',()=>{
 const r=apply(initial(),{kind:'commit',message:'New'},'new');
 const out=apply(r,{kind:'branch',name:'historical',startCommit:1,expectedHead:2},'new');
 assert.equal(out.current,'main');assert.equal(M.nativeHead(out,'historical').id,1);assert.equal(M.nativeHead(out,'main').id,2);
 for(const action of [{kind:'branch',name:'x',startCommit:99,expectedHead:2},{kind:'branch',name:'x',startCommit:1,expectedHead:99}])assert.throws(()=>apply(r,action,'new'),/nativeConflict/);
});
test('new branch names reject Git-invalid refs and prefix/case collisions',()=>{
 const r=apply(initial(),{kind:'branch',name:'feature'});
 for(const name of ['HEAD','feature/sub','FEATURE','x/.hidden','x/end.','x/a.LOCK'])assert.equal(M.nativeBranchNameAvailable(r,name),false,name);
 assert.equal(M.nativeBranchNameAvailable(r,'feature2'),true);
});
test('rename and delete preserve commit objects, require exact pins, and retain backup compatibility',()=>{
 let r=apply(initial(),{kind:'branch',name:'feature'});
 const commits=structuredClone(r.commits);
 assert.throws(()=>apply(r,{kind:'renameBranch',name:'feature',newName:'other',expectedHead:999}),/nativeConflict/);
 r=apply(r,{kind:'renameBranch',name:'feature',newName:'other',expectedHead:1});assert.equal(M.nativeHead(r,'feature'),undefined);
 r=apply(r,{kind:'deleteBranch',name:'other',expectedHead:1});assert.deepEqual(r.commits,commits);
 assert.deepEqual(M.readNativeBackup(M.nativeBackup(w('old'),r)).repository,r);
});
test('deletion blocks active, protected, main and unmerged heads; rename preserves current identity',()=>{
 let r=apply(initial(),{kind:'branch',name:'feature'});
 r=apply(r,{kind:'checkout',name:'feature'});
 assert.equal(M.nativeCanDeleteBranch(r,'feature'),false);assert.equal(M.nativeCanRenameBranch(r,'main'),false);
 r=apply(r,{kind:'renameBranch',name:'feature',newName:'work',expectedHead:1});assert.equal(r.current,'work');
 r=apply(r,{kind:'commit',message:'Unmerged'},'change');r=apply(r,{kind:'checkout',name:'main'},'change');
 assert.equal(M.nativeCanDeleteBranch(r,'work'),false);assert.throws(()=>apply(r,{kind:'deleteBranch',name:'work',expectedHead:2}),/nativeConflict/);
 r=apply(r,{kind:'setProtection',name:'work',expectedHead:2,enabled:true});assert.equal(M.nativeCanRenameBranch(r,'work'),false);
});
test('PR-referenced branches cannot be renamed or deleted even after merge; refs remain reviewable',()=>{
 let r=apply(initial(),{kind:'branch',name:'feature'});r=apply(r,{kind:'checkout',name:'feature'});r=apply(r,{kind:'commit',message:'Change'},'new');
 r=apply(r,{kind:'pull',source:'feature',target:'main',title:'Review'},'new');r=apply(r,{kind:'checkout',name:'main'},'new');
 r=apply(r,{kind:'merge',id:r.pulls[0].id});
 assert.equal(M.nativeCanDeleteBranch(r,'feature'),false);assert.equal(M.nativeCanRenameBranch(r,'feature'),false);
 assert.throws(()=>apply(r,{kind:'deleteBranch',name:'feature',expectedHead:2},'new'),/nativeConflict/);
});
test('branch comparison counts unique reachable commits and is read-only',()=>{
 let r=apply(initial(),{kind:'branch',name:'feature'});r=apply(r,{kind:'checkout',name:'feature'});r=apply(r,{kind:'commit',message:'Feature'},'left');r=apply(r,{kind:'checkout',name:'main'},'left');r=apply(r,{kind:'commit',message:'Main'},'right');
 const before=JSON.stringify(r),out=M.nativeBranchComparison(r,'feature','main');
 assert.equal(out.ahead,1);assert.equal(out.behind,1);assert.equal(out.base,1);assert.equal(out.changes.length,1);assert.equal(JSON.stringify(r),before);
 assert.equal(M.nativeBranchComparison(r,'unknown','main'),null);
});
