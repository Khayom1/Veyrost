import test from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {nativeGitCompare,nativeGitMerge,initialGitRepository} from '../studio/native-git-process.mjs';
import {nativeGitReviewAction} from '../studio/native-git-review.mjs';

test('review input is exact and a cancelled action cannot reach storage',async()=>{
 let reads=0;
 const store={listPulls(){reads++;return []}},repositoryId=randomUUID();
 for(const data of [null,[],{action:'pulls'},{action:'pulls',repositoryId,ownerId:randomUUID()},
  {action:'pullCompare',repositoryId,pullId:'invalid'},{action:'pullMerge',repositoryId,pullId:randomUUID()}]){
  await assert.rejects(()=>nativeGitReviewAction({store,data,stillAllowed:()=>true}),{code:'INVALID_ARGUMENTS'});
 }
 await assert.rejects(()=>nativeGitReviewAction({store,data:{action:'pulls',repositoryId},stillAllowed:()=>false}),{code:'ACCESS_DENIED'});
 assert.equal(reads,0);
});

test('native review refuses changed heads before native execution',()=>{
 const sourceOid='1'.repeat(40),targetOid='2'.repeat(40),snapshot={refs:{'refs/heads/main':targetOid,'refs/heads/work':sourceOid}};
 for(const fn of [nativeGitCompare,nativeGitMerge]){
  assert.throws(()=>fn(snapshot,{sourceRef:'refs/heads/work',sourceOid:'3'.repeat(40),targetOid}),{code:'CONFLICT'});
  assert.throws(()=>fn(snapshot,{sourceRef:'refs/heads/main',sourceOid:targetOid,targetOid}),{code:'CONFLICT'});
 }
});

test('native entrypoints share a two-operation process budget',async()=>{
 const running=[initialGitRepository(),initialGitRepository()];
 await assert.rejects(()=>initialGitRepository(),{code:'BUSY'});
 const completed=await Promise.all(running);
 assert.equal(completed.length,2);
 assert.ok((await initialGitRepository()).bundle.length>0,'Capacity must be released after cleanup');
});

test('complete reviews reject oversized output and invalid UTF-8 instead of truncating or replacing it',async()=>{
 const root=await mkdtemp(join(tmpdir(),'studio-review-bounds-'));
 const env={PATH:process.env.PATH,HOME:root,GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null',GIT_TERMINAL_PROMPT:'0',
  GIT_AUTHOR_NAME:'Fixture',GIT_AUTHOR_EMAIL:'fixture@example.invalid',GIT_COMMITTER_NAME:'Fixture',GIT_COMMITTER_EMAIL:'fixture@example.invalid'};
 const git=async args=>(await promisify(execFile)('git',['-c','core.hooksPath=/dev/null',...args],{cwd:root,env,encoding:'buffer',timeout:10000,maxBuffer:4*1024*1024})).stdout;
 try{
  await git(['init','--template=','--initial-branch=main']);await writeFile(join(root,'README.md'),'Fixture\n');
  await git(['add','README.md']);await git(['commit','-m','Initial']);
  const targetOid=(await git(['rev-parse','HEAD'])).toString().trim();
  await git(['checkout','-b','work']);
  for(const [bytes,code] of [[Buffer.from('long review line\n'.repeat(12000)),'CAPACITY'],[Buffer.from([255,254,10]),'INVALID_ARGUMENTS']]){
   await writeFile(join(root,'review.txt'),bytes);await git(['add','review.txt']);await git(['commit','-m','Review boundary']);
   const sourceOid=(await git(['rev-parse','HEAD'])).toString().trim();
   await git(['bundle','create','--version=2','fixture.bundle','refs/heads/main','refs/heads/work']);
   const snapshot={bundle:await readFile(join(root,'fixture.bundle')),refs:{'refs/heads/main':targetOid,'refs/heads/work':sourceOid}};
   await assert.rejects(()=>nativeGitCompare(snapshot,{sourceRef:'refs/heads/work',sourceOid,targetOid}),{code});
  }
 }finally{await rm(root,{recursive:true,force:true})}
});
