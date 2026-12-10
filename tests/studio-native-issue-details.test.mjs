import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../studio/ide-worker.mjs';
import {credentialFindings} from '../studio/credential-preflight.mjs';
const js=await(await worker.fetch(new Request('https://studio.veyrost.com/studio.js'),{})).text();
const a=js.slice(js.indexOf('function repositoryChanges('),js.indexOf('let repoView='));
const b=js.slice(js.indexOf('function nativeSame('),js.indexOf('function nativeMergeReadiness('));
const M=new Function('deviceSnapshotWorkspace','credentialFindings','byteSize',a+b+';return {nativeInit,nativeApply,nativeBackup,readNativeBackup,nativeIssueFilterRows,nativeForkRecord}')(w=>structuredClone(w),credentialFindings,s=>Buffer.byteLength(s));
const w={name:'Fixture',active:'a.txt',files:[{path:'a.txt',source:'old'}]};
const apply=(r,a,t=3000)=>M.nativeApply(r,a,w,t).repo;
const fixture=()=>apply(M.nativeInit(w,1000,'Initial'),{kind:'issue',title:'Task'},2000);
const edit={kind:'editIssue',id:2,expectedUpdated:2000,title:'Updated',body:'Тавсиф\\nОписание',labels:['bug','Навсозӣ']};
test('optional v3 issue details retain existing state, title and immutable history',()=>{
 const r=fixture(),out=apply(r,edit);assert.equal(r.version,1);assert.equal(out.version,3);assert.equal(out.issues[0].title,'Updated');assert.deepEqual(out.issues[0].details.labels,['bug','Навсозӣ']);assert.equal(out.issues[0].state,'open');assert.deepEqual(out.commits,r.commits);assert.deepEqual(M.readNativeBackup(M.nativeBackup(w,out)).repository,out)
});
test('stale issue versions, malformed labels, oversized text and credential patterns fail closed',()=>{
 const r=fixture();assert.throws(()=>apply(r,{...edit,expectedUpdated:999}),/nativeConflict/);
 for(const patch of [{labels:['Bug','bug']},{labels:Array(9).fill('x')},{labels:['bad,label']},{body:'x'.repeat(4001)},{body:'\0'},{body:'\ud800'},{title:'line\nbreak'},{body:['-----BEGIN ','PRIVATE KEY-----'].join('')}])assert.throws(()=>apply(r,{...edit,...patch}),/nativeInvalid/);
 assert.equal(r.issues[0].details,undefined)
});
test('append-only local comments and links preserve independent issue metadata',()=>{
 let r=apply(fixture(),edit);
 r=apply(r,{kind:'commentIssue',id:2,expectedUpdated:3000,body:'Local note'},4000);
 r=apply(r,{kind:'linkIssue',id:2,expectedUpdated:4000,link:{kind:'commit',id:1}},5000);
 assert.deepEqual(r.issues[0].details.comments,[{body:'Local note',created:4000}]);assert.deepEqual(r.issues[0].details.links,[{kind:'commit',id:1}]);
 for(const link of [{kind:'commit',id:1},{kind:'pull',id:999},{kind:'other',id:1},{kind:'commit',id:1,extra:true}])assert.throws(()=>apply(r,{kind:'linkIssue',id:2,expectedUpdated:5000,link}),/nativeInvalid/);
 const out=apply(r,{kind:'unlinkIssue',id:2,expectedUpdated:5000,link:{kind:'commit',id:1}},6000);
 assert.deepEqual(out.issues[0].details.links,[]);assert.equal(out.issues[0].details.comments.length,1)
});
test('search includes issue description, labels, notes and hash-prefixed ID',()=>{
 let r=apply(fixture(),edit);r=apply(r,{kind:'commentIssue',id:2,expectedUpdated:3000,body:'Unique note'},4000);
 for(const query of ['#2','updated','тавсиф','навсозӣ','unique note'])assert.equal(M.nativeIssueFilterRows(r.issues,'open',query).length,1,query);
 assert.equal(M.nativeIssueFilterRows(r.issues,'closed','bug').length,0)
});
test('backups reject malformed extended metadata; fork excludes issues and can downgrade its own format',()=>{
 const r=apply(fixture(),edit),backup=M.nativeBackup(w,r);
 for(const mutate of [d=>d.extra=true,d=>d.comments=[{body:'',created:1}],d=>d.links=[{kind:'commit',id:999}],d=>d.labels=['a','A']]){
  const bad=structuredClone(backup);mutate(bad.repository.issues[0].details);assert.throws(()=>M.readNativeBackup(bad),/nativeInvalid|nativeBackupInvalid/)
 }
 const fork=M.nativeForkRecord({id:'old',revision:1,workspace:w,repository:r},1,'fork',5000);
 assert.equal(fork.repository.version,1);assert.deepEqual(fork.repository.issues,[]);assert.equal(r.version,3)
});


test('opening an authorized issue detail restores controls disabled during a prior transaction',()=>{
 const source=js.slice(js.indexOf('function renderNativeIssueDetail('),js.indexOf('function nativeRender(record)'));
 assert.ok(source.includes('nativeRecord!==record||record.revision!==deviceRevision'));
 assert.ok(source.includes('$("native-issue-save").disabled=false'));
 assert.ok(source.includes('$("native-issue-dismiss").disabled=false'));
});
