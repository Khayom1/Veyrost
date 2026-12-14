import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,chmod,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {execFile} from 'node:child_process';
import {randomUUID,createHash} from 'node:crypto';
import {nativeGitDraft,nativeGitDraftBranch} from '../studio/native-git-process.mjs';
const git=(cwd,args,input)=>new Promise((resolve,reject)=>{
 const child=execFile('git',['-c','core.hooksPath=/dev/null','-c','credential.helper=',...args],{
  cwd,timeout:10000,maxBuffer:8*1024*1024,encoding:'buffer',env:{PATH:process.env.PATH,GIT_CONFIG_NOSYSTEM:'1',
   GIT_CONFIG_GLOBAL:'/dev/null',GIT_TERMINAL_PROMPT:'0',GIT_AUTHOR_NAME:'Synthetic draft author',
   GIT_AUTHOR_EMAIL:'synthetic@example.invalid',GIT_COMMITTER_NAME:'Synthetic draft author',GIT_COMMITTER_EMAIL:'synthetic@example.invalid'}},
  (error,out)=>error?reject(error):resolve(out));child.stdin.on('error',()=>{});child.stdin.end(input);
});
const raw=(kind,path,content=null,target=null)=>({id:randomUUID(),kind,path,target,content});
test('real Git drafts preserve binary OIDs/history/modes and publish only staged canonical objects without checkout or filters',async()=>{
 const root=await mkdtemp('/tmp/native-draft-process-'),source=join(root,'source'),output=join(root,'output');
 try{
  await mkdir(source);await git(source,['init','--quiet','--initial-branch=main']);
  const binary=Buffer.from([0,255,1,128,0,10]);
  await writeFile(join(source,'README.md'),'Original README\n');await writeFile(join(source,'binary.bin'),binary);
  await writeFile(join(source,'run.sh'),'#!/bin/sh\nexit 0\n');await chmod(join(source,'run.sh'),0o755);
  await writeFile(join(source,'A.txt'),'A\n');await writeFile(join(source,'B.txt'),'B\n');
  await writeFile(join(source,'.gitattributes'),'*.txt filter=untrusted diff=untrusted\n');
  await git(source,['add','.']);await git(source,['commit','--quiet','-m','Canonical base']);
  const main=(await git(source,['rev-parse','HEAD'])).toString().trim();
  await git(source,['checkout','--quiet','-b','work']);
  await writeFile(join(source,'feature.txt'),'Feature\n');await git(source,['add','.']);await git(source,['commit','--quiet','-m','Feature']);
  await git(source,['checkout','--quiet','-b','topic','main']);
  await writeFile(join(source,'topic.txt'),'Topic\n');await git(source,['add','.']);await git(source,['commit','--quiet','-m','Topic']);
  await git(source,['checkout','--quiet','work']);await git(source,['merge','--quiet','--no-ff','topic','-m','Original two-parent merge']);
  const oid=(await git(source,['rev-parse','HEAD'])).toString().trim(),ref='refs/heads/work';
  const refs=Object.fromEntries((await git(source,['for-each-ref','--format=%(refname) %(objectname)'])).toString().trim().split('\n').map(v=>v.split(' ')));
  await git(source,['bundle','create','--version=2',join(root,'base.bundle'),...Object.keys(refs)]);
  const snapshot={bundle:await readFile(join(root,'base.bundle')),refs};
  const created=await nativeGitDraftBranch(snapshot,{ref:'refs/heads/browser',baseRef:'refs/heads/main',baseOid:main});
  assert.equal(created.refs['refs/heads/browser'],main);assert.equal(created.refs['refs/heads/main'],main);
  await assert.rejects(()=>nativeGitDraftBranch(snapshot,{ref,baseRef:'refs/heads/main',baseOid:main}),{code:'CONFLICT'});
  const changes=[raw('write','README.md','Changed from canonical draft\n'),raw('rename','binary.bin',null,'renamed.bin'),
   raw('write','run.sh','#!/bin/sh\nexit 7\n'),raw('create','--literal.txt','Literal path; no shell $(touch /tmp/never)\n'),
   raw('create','private-uncommitted.txt','Never publish this unstaged text\n')];
  const preview=await nativeGitDraft(snapshot,{ref,oid,changes});
  assert.match(preview.diff,/\+Changed from canonical draft/);assert.equal(preview.changes[2].mode,'100755');
  assert.equal(preview.changes.every(c=>c.staged===false),true);
  const staged=preview.changes.map((c,i)=>({...c,staged:i<4}));
  const result=await nativeGitDraft(snapshot,{ref,oid,changes:staged,message:'Commit staged canonical files'});
  assert.equal(result.command.old,oid);assert.notEqual(result.command.next,oid);
  assert.equal(result.refs['refs/heads/main'],main);assert.equal(result.refs['refs/heads/topic'],refs['refs/heads/topic']);
  assert.equal(result.remainingChanges.length,1);assert.equal(result.remainingChanges[0].path,'private-uncommitted.txt');
  await mkdir(output);await git(output,['init','--bare','--quiet']);await writeFile(join(output,'result.bundle'),result.bundle);
  await git(output,['bundle','unbundle','result.bundle']);
  for(const [name,value]of Object.entries(result.refs))await git(output,['update-ref',name,value]);
  const next=result.command.next;
  assert.equal((await git(output,['show',next+':README.md'])).toString(),'Changed from canonical draft\n');
  assert.deepEqual(await git(output,['show',next+':renamed.bin']),binary);
  assert.equal((await git(output,['rev-parse',next+':renamed.bin'])).toString(),(await git(output,['rev-parse',oid+':binary.bin'])).toString());
  assert.match((await git(output,['ls-tree',next,'run.sh'])).toString(),/^100755 blob /);
  assert.equal((await git(output,['rev-list','--parents','-n','1',next])).toString().trim().split(' ').slice(1).join(''),oid);
  assert.equal((await git(output,['rev-list','--parents','-n','1',oid])).toString().trim().split(' ').length,3);
  const secret=Buffer.from('Never publish this unstaged text\n'),uncommitted=createHash('sha1').update('blob '+secret.length+'\0').update(secret).digest('hex');
  await assert.rejects(()=>git(output,['cat-file','-e',uncommitted]));
  await assert.rejects(()=>git(output,['show',next+':private-uncommitted.txt']));
  await git(output,['fsck','--strict']);
  await assert.rejects(()=>nativeGitDraft(snapshot,{ref,oid,changes:[raw('write','binary.bin','Silent binary conversion')]}));
  await assert.rejects(()=>nativeGitDraft(snapshot,{ref,oid,changes:[raw('create','README.md/child','bad'),raw('create','README.md.extra','adjacent')]}),{code:'CONFLICT'});
  await assert.rejects(()=>nativeGitDraft(snapshot,{ref,oid,changes:staged.map((c,i)=>i===0?{...c,baseOid:'a'.repeat(40)}:c),message:'Forged base'}),{code:'CONFLICT'});
  const rename=await nativeGitDraft(snapshot,{ref,oid,changes:[raw('rename','A.txt',null,'B.txt'),raw('remove','B.txt')]});
  await assert.rejects(()=>nativeGitDraft(snapshot,{ref,oid,changes:rename.changes.map((c,i)=>({...c,staged:i===0})),message:'Unsafe subset'}),{code:'CONFLICT'});
  const both=await nativeGitDraft(snapshot,{ref,oid,changes:rename.changes.map(c=>({...c,staged:true})),message:'Safe indivisible rename and removal'});
  assert.notEqual(both.refs[ref],oid);
  await assert.rejects(()=>nativeGitDraft(snapshot,{ref,oid,changes:preview.changes,message:'Nothing staged'}),{code:'INVALID_ARGUMENTS'});
 }finally{await rm(root,{recursive:true,force:true});}
});
