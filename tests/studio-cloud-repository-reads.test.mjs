import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {cloudTree,cloudFile,cloudSearch,cloudFileDiff,cloudFileHistory,cloudMergeBase,cloudThreeWayReview,cloudRecoverFile,cloudReleaseZip,cloudReleasePackage,cloudResolvePreview,cloudCommitHistory,cloudBranchRelation} from '../studio/cloud-repository-reads.mjs';
const w=(...files)=>({files:files.map(([path,source])=>({path,source}))});
test('tree deduplicates directories, sorts paths and exposes only UTF-8 size metadata',()=>{
 assert.deepEqual(cloudTree(w(['z.txt','é'],['src/lib/b.js','xyz'],['src/a.js',''])),[
 {path:'src',kind:'directory'},{path:'src/a.js',kind:'file',bytes:0},{path:'src/lib',kind:'directory'},{path:'src/lib/b.js',kind:'file',bytes:3},{path:'z.txt',kind:'file',bytes:2}]);
});
test('file ranges preserve exact text, CRLF and final blank lines; missing and empty remain distinct',()=>{
 const input=w(['a','one\r\ntwo\n'],['empty','']);
 assert.deepEqual(cloudFile(input,'a',2,3),{path:'a',lineCount:3,bytes:9,startLine:2,endLine:3,lines:[{number:2,text:'two'},{number:3,text:''}],outOfRange:false});
 assert.equal(cloudFile(input,'missing',1,1),null);
 assert.deepEqual(cloudFile(input,'empty',1,1).lines,[]);
 assert.equal(cloudFile(input,'a',4,5).outOfRange,true);
 assert.equal(cloudFile(input,'a',1,1).lines[0].text,'one\r');
});
test('literal code search treats punctuation literally and orders positions',()=>{
 assert.deepEqual(cloudSearch(w(['z','a.b'],['a','a.b a.b\nA.B']),'a.b'),{matches:[
 {path:'a',line:1,column:1,length:3},{path:'a',line:1,column:5,length:3},{path:'z',line:1,column:1,length:3}],truncated:false});
 assert.throws(()=>cloudSearch(w(['a','a']),''),/Invalid query/);
 assert.throws(()=>cloudSearch(w(['a','a']),'\n'),/Invalid query/);
 assert.equal(cloudSearch(w(['a','x'.repeat(100)]),'x').truncated,false);
 const overflow=cloudSearch(w(['a','x'.repeat(101)]),'x');assert.equal(overflow.matches.length,100);assert.equal(overflow.truncated,true);
});
test('line diff produces deterministic line numbers and reconstructs both sides',()=>{
 const before=w(['a','first\nold\nlast\n']),after=w(['a','first\nnew\nlast\nend']);
 const d=cloudFileDiff(before,after,'a');assert.equal(d.complete,true);assert.equal(d.additions,2);assert.equal(d.deletions,2);
 assert.deepEqual(d.operations.map(x=>[x.kind,x.oldLine,x.newLine]),[['context',1,1],['delete',2,null],['add',null,2],['context',3,3],['delete',4,null],['add',null,4]]);
 assert.equal(d.operations.filter(x=>x.kind!=='add').map(x=>x.text).join('\n'),'first\nold\nlast\n');
 assert.equal(d.operations.filter(x=>x.kind!=='delete').map(x=>x.text).join('\n'),'first\nnew\nlast\nend');
});
test('line diff distinguishes file creation, deletion, missing and empty, with explicit oversized refusal',()=>{
 assert.equal(cloudFileDiff(w(),w(),'a'),null);
 const empty=cloudFileDiff(w(),w(['a','']),'a');assert.equal(empty.baseExists,false);assert.equal(empty.headExists,true);assert.equal(empty.complete,true);
 assert.equal(cloudFileDiff(w(['a','one']),w(),'a').deletions,1);
 assert.equal(cloudFileDiff(w(),w(['a','one']),'a').additions,1);
 const big=cloudFileDiff(w(['a','x\n'.repeat(240)]),w(['a','y']),'a');
 assert.deepEqual(big,{path:'a',baseExists:true,headExists:true,baseLineCount:241,headLineCount:1,complete:false,reason:'LINE_LIMIT',operations:[]});
});
test('history shows changes, not unchanged commits or source bodies, and refuses incomplete/cyclic ancestry',()=>{
 const rows=[{commit_id:'4',parent_id:'3',source:null},{commit_id:'3',parent_id:'2',source:'é'},{commit_id:'2',parent_id:'1',source:'é'},{commit_id:'1',parent_id:null,source:''}];
 assert.deepEqual(cloudFileHistory(rows,'4'),[{commitId:'4',parentId:'3',status:'deleted',baseBytes:2,headBytes:null},{commitId:'2',parentId:'1',status:'modified',baseBytes:0,headBytes:2},{commitId:'1',parentId:null,status:'added',baseBytes:null,headBytes:0}]);
 assert.equal(cloudFileHistory(rows.slice(0,3),'4'),null);
 assert.equal(cloudFileHistory(rows,'other'),null);
 assert.equal(cloudFileHistory([{commit_id:'1',parent_id:'1',source:null},{commit_id:'1',parent_id:null,source:null}],'1'),null);
});

test('cloud merge base follows complete single-parent ancestry for divergence and fast-forward',()=>{
 const rows=[{commit_id:'r',parent_id:null},{commit_id:'a',parent_id:'r'},{commit_id:'b',parent_id:'a'},{commit_id:'c',parent_id:'a'}];
 assert.equal(cloudMergeBase(rows,'b','c'),'a');assert.equal(cloudMergeBase(rows,'a','c'),'a');
 assert.equal(cloudMergeBase(rows.slice(1),'b','c'),null);assert.equal(cloudMergeBase(rows,'b','b'),null);assert.equal(cloudMergeBase(rows,'b','missing'),null);
 assert.equal(cloudMergeBase([{commit_id:'a',parent_id:'b'},{commit_id:'b',parent_id:'a'}],'a','b'),null);
 assert.equal(cloudMergeBase([{commit_id:'a',parent_id:null},{commit_id:'b',parent_id:null}],'a','b'),null);
});
test('cloud three-way review distinguishes independent edits, identical changes, conflicts and empty files without leaking source',()=>{
 const base={name:'Base',...w(['same','x'],['left','a'],['right','a'],['both','a'],['conflict','a'],['delete','a'])};
 const source={name:'Base',...w(['same','x'],['left','left private text'],['right','a'],['both','b'],['conflict','b'],['empty',''])};
 const target={name:'New',...w(['same','x'],['left','a'],['right','c'],['both','b'],['conflict','c'],['delete','a'])};
 const out=cloudThreeWayReview(base,source,target);
 assert.deepEqual(out.counts,{unchanged:1,sourceOnly:3,targetOnly:1,identical:1,conflict:1});
 assert.equal(out.nameStatus,'targetOnly');assert.equal(out.hasConflicts,true);assert.equal(JSON.stringify(out).includes('left private text'),false);
 assert.deepEqual(out.files.find(x=>x.path==='empty'),{path:'empty',status:'sourceOnly',baseBytes:null,sourceBytes:0,targetBytes:null});
});
test('cloud three-way review detects combined case/prefix collisions and allows independent non-conflicting edits',()=>{
 const base={name:'Base',...w()},source={name:'Left',...w(['A','x'])},target={name:'Right',...w(['a/b','y'])};
 const conflict=cloudThreeWayReview(base,source,target);assert.deepEqual(conflict.pathConflicts,[['A','a/b']]);assert.equal(conflict.nameStatus,'conflict');assert.equal(conflict.hasConflicts,true);
 const ok=cloudThreeWayReview(base,{name:'Base',...w(['a','x'])},{name:'Base',...w(['b','y'])});assert.equal(ok.hasConflicts,false);assert.deepEqual(ok.pathConflicts,[]);
});

test('single-file recovery preserves unrelated files, metadata and inputs',()=>{
 const current={name:'Current',active:'other',...w(['a','new'],['other','keep'])},historical={name:'Old',active:'a',...w(['a','old'],['other','obsolete'])};
 const out=cloudRecoverFile(current,historical,'a');
 assert.deepEqual(out,{ok:true,workspace:{name:'Current',active:'other',...w(['a','old'],['other','keep'])}});
 assert.equal(current.files[0].source,'new');assert.equal(historical.files[1].source,'obsolete');
 assert.deepEqual(cloudRecoverFile(current,historical,'missing'),{ok:false,code:'NOT_FOUND'});
 assert.deepEqual(cloudRecoverFile(historical,historical,'a'),{ok:false,code:'CONFLICT'});
 const empty={name:'Current',active:null,...w()};assert.deepEqual(cloudRecoverFile(empty,historical,'a'),{ok:true,workspace:{name:'Current',active:'a',...w(['a','old'])}});
});

test('tag source ZIP is deterministic, preserves empty and Unicode text, and matches SHA-256 manifests',async t=>{
 const workspace=w(['z.txt','Салом\n'],['a/empty','']);
 const out=await cloudReleasePackage(workspace),data=Buffer.from(out.archive.base64,'base64');
 assert.equal(out.archive.bytes,data.length);assert.equal(out.archive.sha256,createHash('sha256').update(data).digest('hex'));
 assert.deepEqual(out,await cloudReleasePackage(w(['a/empty',''],['z.txt','Салом\n'])));
 assert.deepEqual(out.files,[{path:'a/empty',bytes:0,sha256:createHash('sha256').update('').digest('hex')},{path:'z.txt',bytes:11,sha256:createHash('sha256').update('Салом\n').digest('hex')}]);
 const dir=mkdtempSync(join(tmpdir(),'studio-release-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));const archive=join(dir,'source.zip');writeFileSync(archive,data);
 const run=spawnSync('python3',['-c','import sys,zipfile; z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; assert z.namelist()==["a/empty","z.txt"]; assert z.read("a/empty")==b""; assert z.read("z.txt").decode()=="Салом\\n"',archive],{encoding:'utf8',timeout:10000});assert.equal(run.status,0,run.stderr);
 for(const path of ['../x','.git/config','.git./config','CON.txt','git~1/x','.env'])assert.equal(cloudReleaseZip(w([path,'x'])),null);
 assert.equal(cloudReleaseZip(w(['a','x'],['A/x','y'])),null);
});
test('resolution preview requires exact explicit conflicts, preserves independent edits and supports deletion and custom text',()=>{
 const base={name:'Base',active:'a',...w(['a','old'],['b','old'],['c','old'])};
 const source={name:'Source',active:'a',...w(['a','left'],['b','new'],['c','left'])};
 const target={name:'Target',active:'a',...w(['a','right'],['b','old'])};
 const choices=[{path:'a',choice:'custom',text:'resolved'},{path:'c',choice:'delete'}];
 const out=cloudResolvePreview(base,source,target,choices,'target');
 assert.deepEqual(out,{ok:true,workspace:{name:'Target',active:'a',files:[{path:'a',source:'resolved'},{path:'b',source:'new'}]}});
 assert.equal(cloudResolvePreview(base,source,target,choices.slice(0,1),'target').code,'CONFLICT');
 assert.equal(cloudResolvePreview(base,source,target,choices,null).code,'CONFLICT');
 assert.equal(cloudResolvePreview(base,source,target,[choices[0],{path:'b',choice:'source'}],'source').code,'CONFLICT');
 assert.equal(source.files[0].source,'left');assert.equal(target.files[0].source,'right');
 const clean={name:'Base',active:null,...w()},one={name:'Base',active:'A',...w(['A','x'])},two={name:'Base',active:'a/b',...w(['a/b','y'])};
 assert.equal(cloudResolvePreview(clean,one,two,[],null).code,'CONFLICT');
});

test('commit ancestry order is independent of input order, and branch relation counts exact divergence',()=>{
 const rows=[{commit_id:'c',parent_id:'a'},{commit_id:'r',parent_id:null},{commit_id:'b',parent_id:'a'},{commit_id:'a',parent_id:'r'},{commit_id:'d',parent_id:'b'}];
 assert.deepEqual(cloudCommitHistory(rows,'d').map(x=>x.commit_id),['d','b','a','r']);
 assert.deepEqual(cloudBranchRelation(rows,'d','c'),{baseCommit:'a',ahead:2,behind:1,relation:'diverged'});
 assert.deepEqual(cloudBranchRelation(rows,'d','a'),{baseCommit:'a',ahead:2,behind:0,relation:'ahead'});
 assert.deepEqual(cloudBranchRelation(rows,'a','d'),{baseCommit:'a',ahead:0,behind:2,relation:'behind'});
 assert.deepEqual(cloudBranchRelation(rows,'d','d'),{baseCommit:'d',ahead:0,behind:0,relation:'identical'});
 assert.equal(cloudCommitHistory(rows.filter(x=>x.commit_id!=='a'),'d'),null);
 assert.equal(cloudCommitHistory([{commit_id:'x',parent_id:'y'},{commit_id:'y',parent_id:'x'}],'x'),null);
 assert.equal(cloudBranchRelation([{commit_id:'x',parent_id:null},{commit_id:'y',parent_id:null}],'x','y'),null);
});


test('ZIP and three-way previews fail closed on case-aliased directory paths without altering snapshots',()=>{
 const base={name:'Fixture',files:[],active:null};
 const left={name:'Fixture',files:[{path:'Src/a',source:'a'}],active:'Src/a'};
 const right={name:'Fixture',files:[{path:'src/b',source:'b'}],active:'src/b'};
 const both={...left,files:[...left.files,...right.files]};const original=JSON.stringify(both);
 assert.equal(cloudReleaseZip(both),null);
 const review=cloudThreeWayReview(base,left,right);
 assert.equal(review.hasConflicts,true);assert.deepEqual(review.pathConflicts,[['Src/a','src/b']]);
 assert.deepEqual(cloudResolvePreview(base,left,right,[],null),{ok:false,code:'CONFLICT'});
 assert.equal(JSON.stringify(both),original);
 assert.ok(cloudReleaseZip({...both,files:[{path:'src/a',source:'a'},{path:'src/b',source:'b'}]}));
});
