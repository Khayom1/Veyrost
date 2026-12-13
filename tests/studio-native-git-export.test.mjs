import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import worker from '../studio/ide-worker.mjs';
const html=await(await worker.fetch(new Request('https://studio.veyrost.com/'),{})).text();
const js=await(await worker.fetch(new Request('https://studio.veyrost.com/studio.js'),{})).text();
const a=js.slice(js.indexOf('function repositoryChanges('),js.indexOf('let repoView='));
const b=js.slice(js.indexOf('function nativeSame('),js.indexOf('function nativeMergeReadiness('));
const {nativeInit,nativeApply,nativeHead,nativeGitStream,nativeGitRefName}=new Function('deviceSnapshotWorkspace','credentialFindings','byteSize',a+b+';return {nativeInit,nativeApply,nativeHead,nativeGitStream,nativeGitRefName}')(w=>structuredClone(w),()=>[],s=>Buffer.byteLength(s));
const w=(source,extra=false)=>({name:'Repo',active:'a.txt',files:[{path:'a.txt',source},...(extra?[{path:'dir/empty.txt',source:''}]:[])]});
const apply=(repo,action,workspace)=>nativeApply(repo,action,workspace,3000).repo;
const encode=s=>new TextEncoder().encode(s);
const stream=r=>nativeGitStream(r,x=>structuredClone(x),encode);
function fixture(){
 const initial=w('Салом 🌱\n'),feature=w('feature\nreset refs/heads/never-created\n',true),main=w('main\r\n');
 let repo=nativeInit(initial,1000,'Initial');
 repo=apply(repo,{kind:'createTag',name:'v1.0',commit:1,expectedHead:1},initial);
 repo=apply(repo,{kind:'branch',name:'feature/new'},initial);
 repo=apply(repo,{kind:'checkout',name:'feature/new'},initial);
 repo=apply(repo,{kind:'commit',message:'Feature'},feature);
 repo=apply(repo,{kind:'checkout',name:'main'},feature);
 repo=apply(repo,{kind:'commit',message:'Main'},main);
 return {repo,initial,feature,main};
}
test('native Git stream imports into real Git with exact content, divergent ancestry, and immutable tag',()=>{
 const {repo,initial,feature,main}=fixture(),before=JSON.stringify(repo),dir=mkdtempSync(join(tmpdir(),'studio-git-portable-'));
 const run=(args,input)=>{const result=spawnSync('git',['-C',dir,...args],{input,encoding:'utf8'});assert.equal(result.status,0,result.error?.message||result.stderr);return result.stdout};
 try{
  run(['init','-q','--initial-branch=main']);
  run(['fast-import','--quiet'],stream(repo));
  assert.equal(run(['show','main:a.txt']),main.files[0].source);
  assert.equal(run(['show','feature/new:a.txt']),feature.files[0].source);
  assert.equal(run(['show','feature/new:dir/empty.txt']),'');
  assert.equal(run(['show','v1.0:a.txt']),initial.files[0].source);
  assert.equal(run(['rev-parse','main^']).trim(),run(['rev-parse','v1.0']).trim());
  assert.equal(run(['rev-parse','feature/new^']).trim(),run(['rev-parse','v1.0']).trim());
  assert.deepEqual(run(['for-each-ref','--format=%(refname)']).trim().split('\n'),['refs/heads/feature/new','refs/heads/main','refs/tags/v1.0']);
  assert.equal(run(['rev-list','--all','--count']).trim(),'3');
  assert.equal(run(['log','-1','--format=%an <%ae>','main']).trim(),'VEYROST Studio <local@invalid>');
  run(['fsck','--full']);
  assert.equal(JSON.stringify(repo),before);
 }finally{rmSync(dir,{recursive:true,force:true})}
});
test('export is deterministic and excludes uncommitted workspace and non-Git review data',()=>{
 const {repo,main}=fixture();
 const withIssue=apply(repo,{kind:'issue',title:'Local review data'},main);
 assert.equal(stream(repo),stream(withIssue));
 assert.ok(stream(repo).startsWith('feature done\n'));
 assert.ok(stream(repo).endsWith('done\n'));
 assert.equal(stream(repo),stream(repo));
});
test('unsupported refs, timestamps and invalid UTF-16 fail closed',()=>{
 for(const name of ['HEAD','feature/.hidden','end.','x.lock','x/../y'])assert.equal(nativeGitRefName(name),false);
 assert.equal(nativeGitRefName('feature/new'),true);
 const {repo}=fixture();
 const bad=structuredClone(repo);bad.branches[1].name='feature/.hidden';
 assert.throws(()=>stream(bad),/nativeInvalid/);
 const time=structuredClone(repo);time.commits[0].updated=-1;
 assert.throws(()=>stream(time),/nativeInvalid/);
 const malformed=structuredClone(repo);malformed.commits[0].workspace.files[0].source='\ud800';
 assert.throws(()=>stream(malformed),/nativeInvalid/);
});
test('UI requires explicit local export confirmation and describes scope',()=>{
 for(const id of ['native-git-export','native-git-download','native-git-status'])assert.equal(html.split('id="'+id+'"').length,2);
 assert.ok(js.includes('confirm(tr("nativeGitExportConfirm")'));
 assert.ok(js.includes('nativeGitStream(record.repository,deviceSnapshotWorkspace'));
 assert.ok(js.includes('Import into a NEW Git repository; PRs and issues are not included.'));
});
