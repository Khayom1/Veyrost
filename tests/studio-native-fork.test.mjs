import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../studio/ide-worker.mjs';
const origin='https://studio.veyrost.com';
const js=await(await worker.fetch(new Request(origin+'/studio.js'),{})).text();
const html=await(await worker.fetch(new Request(origin+'/'),{})).text();
const a=js.slice(js.indexOf('function repositoryChanges('),js.indexOf('let repoView='));
const b=js.slice(js.indexOf('function nativeSame('),js.indexOf('function nativeMergeReadiness('));
const {nativeInit,nativeApply,nativeHead,nativeForkRecord,nativeCheck}=new Function('deviceSnapshotWorkspace','credentialFindings','byteSize',a+b+';return {nativeInit,nativeApply,nativeHead,nativeForkRecord,nativeCheck}')(
 w=>w&&Array.isArray(w.files)?structuredClone(w):null,
 files=>files.some(f=>f.source==='synthetic-secret')?[{}]:[],
 s=>new TextEncoder().encode(s).length
);
const w=source=>({name:'Repo',active:'a.txt',files:[{path:'a.txt',source}]});
const apply=(repo,action,source='one')=>nativeApply(repo,action,w(source),2000);
function fixture(){
 let repo=nativeInit(w('one'),1000,'Initial');
 repo=apply(repo,{kind:'createTag',name:'v1',commit:1,expectedHead:1}).repo;
 repo=apply(repo,{kind:'branch',name:'feature'}).repo;
 repo=apply(repo,{kind:'checkout',name:'feature'}).repo;
 repo=apply(repo,{kind:'commit',message:'Feature commit'},'two').repo;
 repo=apply(repo,{kind:'pull',source:'feature',target:'main',title:'Review feature'},'two').repo;
 repo=apply(repo,{kind:'issue',title:'Review note'},'two').repo;
 return {id:'source',revision:7,updated:2000,workspace:w('uncommitted'),repository:repo,snapshots:[{revision:1,workspace:w('old snapshot')}],summary:'private record summary'};
}
test('fork begins at committed selected branch and retains all code history and tags',()=>{
 const source=fixture(),fork=nativeForkRecord(source,7,'fork',3000);
 assert.deepEqual(fork.workspace,nativeHead(source.repository,'feature').workspace);
 assert.equal(fork.workspace.files[0].source,'two');
 assert.deepEqual(fork.repository.commits,source.repository.commits);
 assert.deepEqual(fork.repository.branches,source.repository.branches);
 assert.deepEqual(fork.repository.tags,source.repository.tags);
 assert.equal(fork.repository.current,'feature');nativeCheck(fork.repository);
});
test('fork has new identity and excludes review, issue, uncommitted and device-history data',()=>{
 const source=fixture(),fork=nativeForkRecord(source,7,'fork',3000);
 assert.deepEqual([fork.id,fork.revision,fork.updated,fork.localFork],['fork',1,3000,true]);
 assert.deepEqual(fork.snapshots,[]);assert.deepEqual(fork.repository.pulls,[]);assert.deepEqual(fork.repository.issues,[]);
 assert.equal(Object.hasOwn(fork,'summary'),false);
 assert.equal(JSON.stringify(fork).includes('uncommitted'),false);
 assert.equal(JSON.stringify(fork).includes('private record summary'),false);
 assert.equal(source.repository.pulls.length,1);assert.equal(source.repository.issues.length,1);
});
test('fork edits cannot alter the source graph or workspace',()=>{
 const source=fixture(),before=JSON.stringify(source),fork=nativeForkRecord(source,7,'fork',3000);
 const edited=apply(fork.repository,{kind:'commit',message:'Fork change'},'fork only').repo;
 assert.equal(nativeHead(edited,'feature').workspace.files[0].source,'fork only');
 assert.equal(nativeHead(source.repository,'feature').workspace.files[0].source,'two');
 fork.repository.commits[0].workspace.files[0].source='mutable copy';fork.workspace.files[0].source='changed';
 assert.equal(JSON.stringify(source),before);
});
test('missing, stale, colliding or malformed fork identity fails closed',()=>{
 const source=fixture();
 for(const args of [[null,7,'fork',3000],[source,6,'fork',3000],[source,7,'source',3000],[source,7,'',3000],[source,7,'fork',-1]])
  assert.throws(()=>nativeForkRecord(...args),/deviceConflict/);
 assert.throws(()=>nativeForkRecord({...source,repository:{...source.repository,commits:[]}},7,'fork',3000),/nativeInvalid/);
});
test('version-one repositories remain valid after a fork',()=>{
 const repo=nativeInit(w('one'),1000,'Initial');
 const fork=nativeForkRecord({id:'source',revision:1,workspace:w('one'),repository:repo},1,'fork',3000);
 assert.equal(fork.repository.version,1);assert.equal(Object.hasOwn(fork.repository,'tags'),false);
 assert.deepEqual(fork.repository,repo);
});
test('UI requires explicit consent and adds an independent row with account and revision guards',()=>{
 assert.match(html,/<button id="native-fork"[^>]* hidden>/);
 const handler=js.slice(js.indexOf('$("native-fork").onclick=async()=>{'),js.indexOf('$("native-export").onclick=async()=>{'));
 for(const check of ['confirm(tr("nativeForkConsent"))','deviceTransaction("readwrite"','epoch!==authEpoch','generation!==deviceGeneration','rev!==deviceRevision','nativeForkRecord(req.result,rev,newId,Date.now())','store.add(fork)'])assert.ok(handler.includes(check),check);
 assert.equal(handler.includes('store.put('),false);
 assert.ok(js.includes('existing?.localFork===true?{localFork:true}:{}'));
});
