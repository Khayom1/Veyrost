import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import worker from '../studio/ide-worker.mjs';
const js=await(await worker.fetch(new Request('https://studio.veyrost.com/studio.js'),{})).text();
const a=js.slice(js.indexOf('function repositoryChanges('),js.indexOf('let repoView='));
const b=js.slice(js.indexOf('function nativeSame('),js.indexOf('function nativeMergeReadiness('));
const check=w=>{
 if(!w||!Array.isArray(w.files))return null;
 const paths=w.files.map(f=>f.path.toLowerCase());
 if(paths.some((p,i)=>paths.some((q,j)=>i!==j&&(p===q||q.startsWith(p+'/')))))return null;
 return structuredClone(w);
};
const M=new Function('deviceSnapshotWorkspace','credentialFindings','byteSize',a+b+';return {nativeInit,nativeApply,nativeHead,nativeCheck,nativeBackup,readNativeBackup,nativeAncestor,nativeCommonAncestor,nativeDivergentInputs,nativeResolveDivergence,nativeGitStream,nativeLineSuggestion}')(check,()=>[],s=>Buffer.byteLength(s));
const w=(name,obj)=>({name,active:Object.keys(obj)[0]??null,files:Object.entries(obj).map(([path,source])=>({path,source}))});
const base=w('Repo',{'a.txt':'old','b.txt':'old'});
function fixture(source=w('Repo',{'a.txt':'source','b.txt':'old'}),target=w('Repo',{'a.txt':'old','b.txt':'target'})){
 let repo=M.nativeInit(base,1000,'Initial');
 const run=(action,workspace)=>repo=M.nativeApply(repo,action,workspace,2000).repo;
 run({kind:'branch',name:'feature'},base);
 run({kind:'checkout',name:'feature'},base);
 run({kind:'commit',message:'Source change'},source);
 run({kind:'checkout',name:'main'},source);
 run({kind:'commit',message:'Target change'},target);
 run({kind:'pull',source:'feature',target:'main',title:'Review'},target);
 const p=repo.pulls[0],input=M.nativeDivergentInputs(repo,p);
 return {repo,target,source,input,action:{kind:'mergeDivergent',id:p.id,expectedBase:input.base.id,expectedSource:input.source.id,expectedTarget:input.target.id,choices:[],nameChoice:null}};
}
const merge=(f,action=f.action,workspace=f.target)=>M.nativeApply(f.repo,action,workspace,3000);
test('non-conflicting divergent branches create an immutable two-parent commit',()=>{
 const f=fixture(),before=JSON.stringify(f.repo),result=merge(f),r=result.repo;
 assert.equal(r.version,3);
 assert.equal(r.pulls[0].state,'merged');
 assert.deepEqual(result.checkout.files,[{path:'a.txt',source:'source'},{path:'b.txt',source:'target'}]);
 const head=M.nativeHead(r,'main');assert.equal(head.parent,f.input.target.id);assert.equal(head.mergeParent,f.input.source.id);
 assert.equal(M.nativeHead(r,'feature').id,f.input.source.id);
 assert.ok(M.nativeAncestor(r,f.input.source.id,head.id));assert.ok(M.nativeAncestor(r,f.input.target.id,head.id));
 assert.equal(JSON.stringify(f.repo),before);
 assert.throws(()=>M.nativeApply(r,{kind:'pull',source:'feature',target:'main',title:'Already integrated'},result.checkout,4000),/nativeInvalid/);
});
test('conflicting names and files require explicit complete choices',()=>{
 const f=fixture(w('Left',{'a.txt':'left','b.txt':'old'}),w('Right',{'a.txt':'right','b.txt':'old'}));
 assert.deepEqual(f.input.conflicts,['a.txt']);assert.ok(f.input.nameConflict);
 assert.throws(()=>merge(f),/nativeConflict/);
 assert.throws(()=>merge(f,{...f.action,choices:[{path:'a.txt',choice:'source'}]}),/nativeConflict/);
 const out=merge(f,{...f.action,choices:[{path:'a.txt',choice:'source'}],nameChoice:'target'});
 assert.equal(out.checkout.name,'Right');assert.equal(out.checkout.files[0].source,'left');
 for(const choices of [[{path:'wrong',choice:'target'}],[{path:'a.txt',choice:'invalid'}],[{path:'a.txt',choice:'source'},{path:'a.txt',choice:'target'}]])assert.throws(()=>merge(f,{...f.action,choices,nameChoice:'target'}),/nativeConflict/);
});
test('deletion is distinguished from an empty file and collision validation blocks invalid paths',()=>{
 const f=fixture(w('Repo',{'a.txt':'','b.txt':'old'}),w('Repo',{'b.txt':'changed'}));
 const keep=merge(f,{...f.action,choices:[{path:'a.txt',choice:'source'}]});
 assert.equal(keep.checkout.files.find(x=>x.path==='a.txt').source,'');
 const remove=merge(f,{...f.action,choices:[{path:'a.txt',choice:'target'}]});
 assert.equal(remove.checkout.files.some(x=>x.path==='a.txt'),false);
 for(const pair of [['Dir/A','dir/a'],['dir','dir/file']]){
  const bad=fixture(w('Repo',{'a.txt':'old','b.txt':'old',[pair[0]]:'left'}),w('Repo',{'a.txt':'old','b.txt':'old',[pair[1]]:'right'}));
  assert.throws(()=>merge(bad),/nativeConflict/);
 }
});
test('stale pins, dirty target and source checkout fail closed',()=>{
 const f=fixture();for(const key of ['expectedBase','expectedSource','expectedTarget'])assert.throws(()=>merge(f,{...f.action,[key]:999}),/nativeConflict/);
 assert.throws(()=>merge(f,f.action,w('Repo',{'a.txt':'unsaved','b.txt':'target'})),/nativeDirty/);
 const changed=M.nativeApply(f.repo,{kind:'checkout',name:'feature'},f.target,3000).repo;
 assert.throws(()=>M.nativeApply(changed,f.action,f.source,4000),/nativeConflict/);
 assert.throws(()=>M.nativeApply(f.repo,{kind:'merge',id:f.action.id},f.target,3000),/nativeConflict/);
});
test('v3 backup validates parents, preserves v1/v2 compatibility and rejects forged graph',()=>{
 const f=fixture(),result=merge(f),backup=M.nativeBackup(result.checkout,result.repo);
 assert.equal(backup.format,'veyrost-native-repository-v3');
 assert.deepEqual(M.readNativeBackup(backup),backup);
 const v1=M.nativeInit(base,1000,'Initial');
 assert.equal(M.nativeBackup(base,v1).format,'veyrost-native-repository-v1');
 const v2=M.nativeApply(v1,{kind:'createTag',name:'v1',commit:1,expectedHead:1},base,2000).repo;
 assert.equal(M.readNativeBackup(M.nativeBackup(base,v2)).repository.version,2);
 for(const mutate of [r=>r.commits.at(-1).mergeParent=999,r=>r.commits.at(-1).mergeParent=r.commits.at(-1).parent,r=>delete r.commits.at(-1).mergeParent,r=>r.commits[0].mergeParent=1]){
  const bad=structuredClone(backup);mutate(bad.repository);assert.throws(()=>M.readNativeBackup(bad),/nativeInvalid|nativeBackupInvalid/);
 }
 const bad=structuredClone(backup);bad.repository.version=2;bad.format='veyrost-native-repository-v2';assert.throws(()=>M.readNativeBackup(bad),/nativeInvalid/);
});
test('ambiguous merge bases and disconnected graphs return null',()=>{
 const graph={commits:[{id:1,parent:null},{id:2,parent:1},{id:3,parent:1},{id:4,parent:2,mergeParent:3},{id:5,parent:3,mergeParent:2}]};
 assert.equal(M.nativeCommonAncestor(graph,4,5),null);
 assert.equal(M.nativeCommonAncestor(graph,2,4).id,2);
 assert.equal(M.nativeCommonAncestor(graph,99,4),null);
});
test('Git fast-import preserves both merge parents and the resolved tree',()=>{
 const f=fixture(),out=merge(f),dir=mkdtempSync(join(tmpdir(),'studio-merge-git-'));
 const run=(args,input)=>{const r=spawnSync('git',['-C',dir,...args],{input,encoding:'utf8'});assert.equal(r.status,0,r.error?.message||r.stderr);return r.stdout};
 try{
  run(['init','-q','--initial-branch=main']);run(['fast-import','--quiet'],M.nativeGitStream(out.repo,check,s=>new TextEncoder().encode(s)));
  assert.equal(run(['show','main:a.txt']),'source');assert.equal(run(['show','main:b.txt']),'target');
  assert.equal(run(['rev-parse','main^2']).trim(),run(['rev-parse','feature']).trim());
  assert.equal(run(['show','main^1:a.txt']),'old');assert.equal(run(['show','main^1:b.txt']),'target');
  assert.equal(run(['rev-list','--parents','-n','1','main']).trim().split(' ').length,3);run(['fsck','--full']);
 }finally{rmSync(dir,{recursive:true,force:true})}
});

test('manual conflict result preserves both parents and validates exact choice shape',()=>{
 const f=fixture(w('Repo',{'a.txt':'left','b.txt':'old'}),w('Repo',{'a.txt':'right','b.txt':'target'}));
 const action={...f.action,choices:[{path:'a.txt',choice:'manual',source:'combined\n🌱'}]};
 const out=merge(f,action);assert.equal(out.checkout.files[0].source,'combined\n🌱');assert.equal(out.checkout.files[1].source,'target');
 assert.equal(M.nativeHead(out.repo,'main').mergeParent,f.input.source.id);
 for(const choice of [{path:'a.txt',choice:'manual'},{path:'a.txt',choice:'manual',source:'\0'},{path:'a.txt',choice:'manual',source:'\ud800'},{path:'a.txt',choice:'manual',source:'x'.repeat(1048577)},{path:'a.txt',choice:'source',source:'extra'},{path:'a.txt',choice:'suggested'}])assert.throws(()=>merge(f,{...f.action,choices:[choice]}),/nativeConflict/);
 assert.equal(merge(f,{...action,choices:[{path:'a.txt',choice:'manual',source:''}]}).checkout.files[0].source,'');
});
test('conservative line suggestion combines separated edits, never touching or overlapping intervals',()=>{
 const suggest=M.nativeLineSuggestion;
 assert.equal(suggest('a\nb\nc','A\nb\nc','a\nb\nC'),'A\nb\nC');
 assert.equal(suggest('a\nb','A\nb','a\nB'),null);
 assert.equal(suggest('a\nb\nc','a\nx\nc','a\ny\nc'),null);
 assert.equal(suggest('a\nb\nc','x\na\nb\nc','a\nb\nc\ny'),'x\na\nb\nc\ny');
 assert.equal(suggest('a\r\nb\r\nc\r\n','A\r\nb\r\nc\r\n','a\r\nb\r\nC\r\n'),'A\r\nb\r\nC\r\n');
 assert.equal(suggest(null,'a','b'),null);assert.equal(suggest('a','\0','b'),null);
 assert.equal(suggest('a'.repeat(65537),'b','c'),null);
});
test('suggestion is recomputed from pinned revisions, not accepted from caller',()=>{
 const f=fixture(w('Repo',{'a.txt':'left','b.txt':'old'}),w('Repo',{'a.txt':'right','b.txt':'target'}));
 const input={base:{workspace:w('Repo',{'a.txt':'a\nb\nc'})},source:{workspace:w('Repo',{'a.txt':'A\nb\nc'})},target:{workspace:w('Repo',{'a.txt':'a\nb\nC'})},conflicts:['a.txt'],nameConflict:false};
 assert.equal(M.nativeResolveDivergence(input,[{path:'a.txt',choice:'suggested'}],null,check).files[0].source,'A\nb\nC');
 assert.equal(M.nativeResolveDivergence(input,[{path:'a.txt',choice:'suggested',source:'forged'}],null,check),null);
 assert.throws(()=>merge(f,{...f.action,choices:[{path:'a.txt',choice:'suggested'}]}),/nativeConflict/);
});
