import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../studio/ide-worker.mjs';
const js=await(await worker.fetch(new Request('https://studio.veyrost.com/studio.js'),{})).text();
const a=js.slice(js.indexOf('function repositoryChanges('),js.indexOf('let repoView='));
const b=js.slice(js.indexOf('function nativeSame('),js.indexOf('function nativeMergeReadiness('));
const {nativeInit,nativeApply,nativeHead,nativeBackup,readNativeBackup,nativeRestoreAllowed,nativeRefreshAllowed}=new Function('deviceSnapshotWorkspace','credentialFindings','byteSize',a+b+';return {nativeInit,nativeApply,nativeHead,nativeBackup,readNativeBackup,nativeRestoreAllowed,nativeRefreshAllowed}')(w=>structuredClone(w),()=>[],s=>new TextEncoder().encode(s).length);
const w=source=>({name:'Repo',active:'a.txt',files:[{path:'a.txt',source}]});
const apply=(repo,action,source)=>nativeApply(repo,action,w(source),2000);
function fixture(){
 let repo=nativeInit(w('one'),1000,'Initial');
 repo=apply(repo,{kind:'branch',name:'feature'},'one').repo;
 repo=apply(repo,{kind:'checkout',name:'feature'},'one').repo;
 repo=apply(repo,{kind:'commit',message:'Second'},'two').repo;
 repo=apply(repo,{kind:'pull',source:'feature',target:'main',title:'Proposal'},'two').repo;
 return repo;
}
function refresh(repo,p=repo.pulls[0]){
 return {kind:'refreshPull',id:p.id,previousSource:p.sourceHead,previousTarget:p.targetHead,expectedSource:nativeHead(repo,p.source).id,expectedTarget:nativeHead(repo,p.target).id};
}
test('snapshot recovery appends immutable history and restores only the current branch',()=>{
 const repo=fixture(),oldHead=nativeHead(repo,'feature'),before=JSON.stringify(repo);
 const result=apply(repo,{kind:'restoreSnapshot',id:1,expectedHead:oldHead.id},'two');
 assert.equal(result.checkout.files[0].source,'one');
 assert.equal(result.repo.commits.length,repo.commits.length+1);
 assert.equal(nativeHead(result.repo,'feature').parent,oldHead.id);
 assert.equal(nativeHead(result.repo,'main').id,1);
 assert.equal(result.repo.commits.find(c=>c.id===oldHead.id).workspace.files[0].source,'two');
 assert.equal(JSON.stringify(repo),before);
 assert.deepEqual(readNativeBackup(nativeBackup(result.checkout,result.repo)).repository,result.repo);
});
test('recovery rejects dirty work, stale expected head, current commit and identical snapshots',()=>{
 const repo=fixture(),head=nativeHead(repo,'feature');
 assert.throws(()=>apply(repo,{kind:'restoreSnapshot',id:1,expectedHead:head.id},'dirty'),/nativeDirty/);
 assert.throws(()=>apply(repo,{kind:'restoreSnapshot',id:1,expectedHead:1},'two'),/nativeConflict/);
 assert.equal(nativeRestoreAllowed(repo,head.id),false);
 const result=apply(repo,{kind:'restoreSnapshot',id:1,expectedHead:head.id},'two');
 assert.equal(nativeRestoreAllowed(result.repo,1),false);
});
test('recovery cannot select a commit outside the active branch ancestry',()=>{
 let repo=fixture();const foreign=nativeHead(repo,'feature').id;
 repo=apply(repo,{kind:'checkout',name:'main'},'two').repo;
 assert.equal(nativeRestoreAllowed(repo,foreign),false);
 assert.throws(()=>apply(repo,{kind:'restoreSnapshot',id:foreign,expectedHead:1},'one'),/nativeConflict/);
});
test('refresh retains the old pinned review and creates a new proposal with current heads',()=>{
 let repo=fixture();const previous=structuredClone(repo.pulls[0]);
 assert.equal(nativeRefreshAllowed(repo,previous),false);
 repo=apply(repo,{kind:'commit',message:'Third'},'three').repo;
 const before=JSON.stringify(repo),oldHead=nativeHead(repo,'feature').id;
 const result=apply(repo,refresh(repo),'three');
 assert.equal(result.checkout,null);
 assert.deepEqual(result.repo.pulls[0],{...previous,state:'closed'});
 const next=result.repo.pulls[1];
 assert.equal(next.state,'open');assert.equal(next.sourceHead,oldHead);
 assert.equal(next.targetHead,1);assert.notEqual(next.id,previous.id);
 assert.equal(JSON.stringify(repo),before);
 assert.deepEqual(readNativeBackup(nativeBackup(w('three'),result.repo)).repository,result.repo);
});
test('refresh requires exact current and previous pins and never merges code',()=>{
 let repo=fixture();
 assert.throws(()=>apply(repo,refresh(repo),'two'),/nativeConflict/);
 repo=apply(repo,{kind:'commit',message:'Third'},'three').repo;
 for(const key of ['expectedSource','expectedTarget','previousSource','previousTarget']){
  const action=refresh(repo);action[key]=999;
  assert.throws(()=>apply(repo,action,'three'),/nativeConflict/);
 }
 const out=apply(repo,refresh(repo),'three').repo;
 assert.equal(nativeHead(out,'main').id,1);
 assert.throws(()=>apply(out,refresh(out,out.pulls[0]),'three'),/nativeConflict/);
});
test('refreshed review can only merge under existing fast-forward and dirty-work rules',()=>{
 let repo=fixture();repo=apply(repo,{kind:'commit',message:'Third'},'three').repo;
 repo=apply(repo,refresh(repo),'three').repo;
 assert.throws(()=>apply(repo,{kind:'merge',id:repo.pulls[0].id},'three'),/nativeInvalid/);
 repo=apply(repo,{kind:'checkout',name:'main'},'three').repo;
 assert.throws(()=>apply(repo,{kind:'merge',id:repo.pulls[1].id},'dirty'),/nativeDirty/);
 const merged=apply(repo,{kind:'merge',id:repo.pulls[1].id},'one');
 assert.equal(merged.checkout.files[0].source,'three');
 assert.equal(merged.repo.pulls[0].state,'closed');
 assert.equal(merged.repo.pulls[1].state,'merged');
});
test('actions preserve bounds, confirmations and text-only history',()=>{
 assert.ok(js.includes('confirm(tr("nativeRestoreSnapshotConfirm")'));
 assert.ok(js.includes('confirm(tr("nativeRefreshPullConfirm")'));
 assert.ok(js.includes('repo.pulls.length<64'));
 assert.ok(js.includes('action.expectedHead!==head.id'));
 assert.ok(js.includes('expectedSource:source.id,expectedTarget:target.id'));
 assert.ok(js.includes('row.summary=action.kind==="commit"?nativeText(action.message):action.kind==="restoreSnapshot"'));
});
