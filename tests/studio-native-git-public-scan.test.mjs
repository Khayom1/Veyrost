import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFile} from 'node:child_process';
import {createHash} from 'node:crypto';
import {initialGitRepository,nativeGitPublicationObjects} from '../studio/native-git-process.mjs';
import {inspectPublicGitCandidate} from '../studio/native-git-public-scan.mjs';
import {inspectGitBundle,gitLimits} from '../studio/native-git-pack.mjs';
async function git(dir,args,input){
 return new Promise((resolve,reject)=>{
  const child=execFile('git',['-c','core.hooksPath=/dev/null','-c','commit.gpgsign=false',...args],
   {cwd:dir,encoding:'buffer',timeout:15000,maxBuffer:8*1024*1024,env:{PATH:process.env.PATH,
    GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null',GIT_TERMINAL_PROMPT:'0',
    GIT_AUTHOR_NAME:'Synthetic publisher',GIT_AUTHOR_EMAIL:'publisher@example.invalid',
    GIT_COMMITTER_NAME:'Synthetic publisher',GIT_COMMITTER_EMAIL:'publisher@example.invalid'}},
   (error,out)=>error?reject(Error('Synthetic Git fixture rejected')):resolve(out));
  child.stdin.on('error',()=>{});child.stdin.end(input);
 });
}
async function packed(dir){
 const oid=(await git(dir,['rev-parse','refs/heads/main'])).toString().trim();
 const ids=await git(dir,['cat-file','--batch-all-objects','--batch-check=%(objectname)']);
 const pack=await git(dir,['pack-objects','--stdout'],ids);
 const bundle=Buffer.concat([Buffer.from('# v2 git bundle\n'+oid+' refs/heads/main\n\n'),pack]);
 return {bundle,refs:{'refs/heads/main':oid}};
}
test('publication inventory preserves original Git object IDs and returns bounded scan counts',async()=>{
 const snapshot=await initialGitRepository(),inventory=await nativeGitPublicationObjects(snapshot),scan=await inspectPublicGitCandidate(snapshot);
 assert.ok(inventory.objects.length>=3);
 assert.equal(inventory.expandedBytes,inventory.objects.reduce((n,o)=>n+o.bytes.length,0));
 for(const o of inventory.objects)assert.equal(createHash('sha1').update(o.type+' '+o.bytes.length+'\0').update(o.bytes).digest('hex'),o.oid);
 assert.deepEqual(scan.findings,[]);assert.equal(scan.objects,inventory.objects.length);
 assert.equal(scan.digest,createHash('sha256').update(snapshot.bundle).digest('hex'));
 assert.equal(Object.hasOwn(scan,'data'),false);
});
test('literal screening reads historical and unreachable binary objects, not only branch tips',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'native-public-scan-'));
 const token='ghp_'+'x'.repeat(36),privateHeader='-----BEGIN '+'OPENSSH PRIVATE KEY-----';
 try{
  await git(dir,['init','--initial-branch=main','--template=','.']);
  await writeFile(join(dir,'README.md'),'Public-safe current text; a short ghp_ example is not a token.\n');
  await git(dir,['add','README.md']);await git(dir,['commit','-m','Initial synthetic history']);
  await writeFile(join(dir,'history.txt'),token);await git(dir,['add','history.txt']);await git(dir,['commit','-m','Historical candidate']);
  await git(dir,['rm','history.txt']);await git(dir,['commit','-m','Remove from current tree']);
  await git(dir,['hash-object','-w','--stdin'],Buffer.concat([Buffer.from([0,255,0]),Buffer.from(privateHeader)]));
  const snapshot=await packed(dir);inspectGitBundle(snapshot.bundle,snapshot.refs);
  assert.equal((await git(dir,['ls-tree','-r','--name-only','HEAD'])).toString().includes('history.txt'),false);
  const scan=await inspectPublicGitCandidate(snapshot);
  assert.deepEqual(scan.findings.map(x=>x.kind),['github-token','private-key']);
  assert.ok(scan.findings.every(x=>x.objects>=1));
  const publicShape=JSON.stringify(scan);assert.equal(publicShape.includes(token),false);assert.equal(publicShape.includes(privateHeader),false);
  assert.equal(publicShape.includes('history.txt'),false);
 }finally{await rm(dir,{recursive:true,force:true})}
});
test('publication inventory refuses malformed bundles and over-limit reconstructed objects',async()=>{
 await assert.rejects(()=>nativeGitPublicationObjects({bundle:Buffer.from('invalid bundle'),refs:{'refs/heads/main':'a'.repeat(40)}}));
 const dir=await mkdtemp(join(tmpdir(),'native-public-limit-'));
 try{
  await git(dir,['init','--initial-branch=main','--template=','.']);
  await writeFile(join(dir,'large.txt'),'x'.repeat(gitLimits.object+1));await git(dir,['add','large.txt']);await git(dir,['commit','-m','Oversized synthetic blob']);
  const snapshot=await packed(dir);
  await assert.rejects(()=>nativeGitPublicationObjects(snapshot));
 }finally{await rm(dir,{recursive:true,force:true})}
});
