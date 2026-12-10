import test from 'node:test';
import assert from 'node:assert/strict';
import {cloudTree,cloudFile,cloudSearch,cloudFileDiff,cloudFileHistory} from '../studio/cloud-repository-reads.mjs';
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
