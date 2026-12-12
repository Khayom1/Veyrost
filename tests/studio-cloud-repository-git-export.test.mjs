import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {cloudGitExport,cloudGitRepositoryExport} from '../studio/cloud-repository-git-export.mjs';
const root='11111111-1111-4111-8111-111111111111',head='22222222-2222-4222-8222-222222222222';
const rows=[{commit_id:head,parent_id:root,message:'Second',workspace:{files:[{path:'src/a.txt',source:'Салом\n'},{path:'empty',source:''}]}},{commit_id:root,parent_id:null,message:'Initial',workspace:{files:[{path:'old.txt',source:'old'},{path:'src/a.txt',source:'a'}]}}];
test('cloud export imports into real Git with history, Unicode, deletion, empty file and strict integrity',t=>{
 const output=cloudGitExport(rows,head);assert.ok(output);assert.equal(Buffer.byteLength(output.stream),output.byteLength);
 const cwd=mkdtempSync(join(tmpdir(),'studio-cloud-git-'));t.after(()=>rmSync(cwd,{recursive:true,force:true}));
 const git=(args,input)=>{const p=spawnSync('git',args,{cwd,input,encoding:'utf8',timeout:10000});assert.equal(p.status,0,p.stderr||String(p.error));return p.stdout};
 git(['init','--bare']);git(['fast-import','--quiet'],output.stream);assert.equal(git(['rev-list','--count',output.ref]).trim(),'2');
 assert.equal(git(['show',output.ref+':src/a.txt']),'Салом\n');assert.equal(git(['show',output.ref+'^:old.txt']),'old');
 assert.equal(git(['ls-tree','-r','--name-only',output.ref]),'empty\nsrc/a.txt\n');assert.equal(git(['show',output.ref+':empty']),'');
 assert.equal(git(['log','-1','--format=%s',output.ref]).trim(),'Second');git(['fsck','--strict']);
 assert.deepEqual(cloudGitExport(rows,head),output);
});
test('cloud export refuses incomplete history, invalid paths, invalid messages and non-text data',()=>{
 for(const bad of [rows.slice(0,1),[{...rows[0],message:'bad\ncommand'},rows[1]],[{...rows[0],workspace:{files:[{path:'.git/config',source:'x'}]}},rows[1]],[{...rows[0],workspace:{files:[{path:'x',source:'\0'}]}},rows[1]],[{...rows[0],workspace:{files:[{path:'a',source:'x'},{path:'A/b',source:'x'}]}},rows[1]]])assert.equal(cloudGitExport(bad,head),null);
 assert.equal(cloudGitExport(rows,root),null);
});

const sibling='33333333-3333-4333-8333-333333333333';
const graph=[...rows,{...rows[0],commit_id:sibling}];
const refs=[{name:'main',head},{name:'feature',head:sibling},{name:'studio-export-tmp',head:root}];
const tags=[{name:'v1',commit_id:root},{name:'v2',commit_id:head}];
test('full cloud graph export preserves divergent refs, tags, distinct siblings and no scratch branch',t=>{
 const out=cloudGitRepositoryExport(graph,refs,tags);assert.ok(out);assert.equal(out.snapshotCount,3);assert.equal(out.branchCount,3);assert.equal(out.tagCount,2);assert.equal(Buffer.byteLength(out.stream),out.byteLength);
 assert.deepEqual(cloudGitRepositoryExport([...graph].reverse(),[...refs].reverse(),[...tags].reverse()),out);
 const cwd=mkdtempSync(join(tmpdir(),'studio-cloud-repo-'));t.after(()=>rmSync(cwd,{recursive:true,force:true}));
 const git=(args,input)=>{const p=spawnSync('git',args,{cwd,input,encoding:'utf8',timeout:10000});assert.equal(p.status,0,p.stderr||String(p.error));return p.stdout.trim()};
 git(['init','--bare','--initial-branch=main']);git(['fast-import','--quiet'],out.stream);
 assert.equal(git(['for-each-ref','--format=%(refname)']),'refs/heads/feature\nrefs/heads/main\nrefs/heads/studio-export-tmp\nrefs/tags/v1\nrefs/tags/v2');
 assert.notEqual(git(['rev-parse','main']),git(['rev-parse','feature']));
 assert.equal(git(['rev-parse','main^']),git(['rev-parse','feature^']));
 assert.equal(git(['rev-parse','v2']),git(['rev-parse','main']));assert.equal(git(['rev-parse','v1']),git(['rev-parse','main^']));
 assert.equal(git(['rev-list','--all','--count']),'3');git(['fsck','--strict']);
});
test('full export rejects missing parents, cycles, dangling snapshots, conflicting refs and unsafe paths',()=>{
 for(const bad of [graph.slice(0,1),[{...graph[0],parent_id:head},...graph.slice(1)],[...graph,{...graph[0],commit_id:'44444444-4444-4444-8444-444444444444'}],[{...graph[0],workspace:{files:[{path:'.git./config',source:'x'}]}},...graph.slice(1)],[{...graph[0],workspace:{files:[{path:'CON.txt',source:'x'}]}},...graph.slice(1)]])assert.equal(cloudGitRepositoryExport(bad,refs,tags),null);
 assert.equal(cloudGitRepositoryExport(graph,[...refs,{name:'main/sub',head}],tags),null);
 assert.equal(cloudGitRepositoryExport(graph,refs,[{name:'v1',commit_id:'bad'}]),null);
 assert.equal(cloudGitRepositoryExport(graph,refs.filter(x=>x.name!=='main'),tags),null);
});

test('single-chain and full-graph Git exports share portable path rejection',()=>{
 for(const path of ['.git./config','CON.txt','git~1/x','trailing.']){
  const bad=[{...rows[0],workspace:{files:[{path,source:'fixture'}]}},rows[1]];
  assert.equal(cloudGitExport(bad,head),null);
  assert.equal(cloudGitRepositoryExport(bad,[{name:'main',head}],[]),null);
 }
});


test('Git exports reject case-aliased directories even when leaf names differ',()=>{
 for(const files of [[{path:'Src/a.txt',source:'a'},{path:'src/b.txt',source:'b'}],[{path:'src/Lib/a',source:'a'},{path:'src/lib/b',source:'b'}]]){
  const bad=[{...rows[0],workspace:{files}},rows[1]];
  assert.equal(cloudGitExport(bad,head),null);
  assert.equal(cloudGitRepositoryExport(bad,[{name:'main',head}],[]),null);
 }
 const valid=[{...rows[0],workspace:{files:[{path:'src/a',source:'a'},{path:'src/b',source:'b'}]}},rows[1]];
 assert.ok(cloudGitExport(valid,head));assert.ok(cloudGitRepositoryExport(valid,[{name:'main',head}],[]));
});
