import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp,mkdir,readFile,writeFile,rm,symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';

const exec=promisify(execFile);
const script=fileURLToPath(new URL('../scripts/studio-git-bundle-preflight.mjs',import.meta.url));
const run=path=>exec(process.execPath,[script,path],{timeout:40000});
const git=(cwd,...args)=>exec('git',['-c','core.hooksPath=/dev/null',...args],{cwd,encoding:'buffer',env:{
 PATH:process.env.PATH,GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null',GIT_ALLOW_PROTOCOL:'file',
 GIT_AUTHOR_NAME:'Fixture',GIT_COMMITTER_NAME:'Fixture',GIT_AUTHOR_EMAIL:'fixture@example.invalid',
 GIT_COMMITTER_EMAIL:'fixture@example.invalid'
}});
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const text=bytes=>bytes.toString().trim();

test('offline CLI preflight is deterministic for two independent Git sources and matches an offline mirror',async()=>{
 const root=await mkdtemp(join(tmpdir(),'studio-bundle-cli-'));
 try{
  for(const sourceName of ['first','second']){
   const source=join(root,sourceName);await mkdir(source);await git(source,'init','-q','-b','main');
   const binary=Buffer.from([0,255,128,10,sourceName.length]);await writeFile(join(source,'data.bin'),binary);
   await git(source,'add','data.bin');await git(source,'commit','-qm',sourceName);
   await git(source,'checkout','-qb','feature');await git(source,'commit','-qm','feature','--allow-empty');
   await git(source,'checkout','-q','main');await git(source,'merge','--no-ff','feature','-m','merge');
   const bundle=join(root,sourceName+'.bundle');
   await git(source,'bundle','create','--version=2',bundle,'--all');
   const bytes=await readFile(bundle),{stdout}=await run(bundle),receipt=JSON.parse(stdout);
   assert.equal((await run(bundle)).stdout,stdout);
   assert.equal(receipt.schema,'studio.git-bundle-preflight.v1');
   assert.equal(receipt.accepted,true);assert.equal(receipt.dryRun,true);assert.equal(receipt.repositoryCreated,false);
   assert.equal(receipt.digest,sha(bytes));assert.equal(receipt.bundleBytes,bytes.length);
   assert.ok(receipt.objects>=5);assert.ok(receipt.expandedBytes>0);
   assert.ok(receipt.notTransferred.includes('external-lfs-objects-and-submodule-repositories'));
   assert.equal(stdout.includes(root),false);assert.equal(stdout.includes('fixture@example.invalid'),false);
   const mirror=join(root,sourceName+'.git');
   await git(root,'clone','-q','--mirror','--',bundle,mirror);await git(mirror,'fsck','--strict');
   for(const [ref,oid] of Object.entries(receipt.refs)){
    assert.equal(text((await git(source,'rev-parse',ref)).stdout),oid);
    assert.equal(text((await git(mirror,'rev-parse',ref)).stdout),oid);
   }
   assert.equal(Object.keys(receipt.refs).length,2);
   assert.deepEqual((await git(mirror,'show','refs/heads/main:data.bin')).stdout,binary);
   assert.ok(text((await git(mirror,'rev-list','--merges','refs/heads/main')).stdout));
   assert.deepEqual(await readFile(bundle),bytes);
   if(sourceName==='first'){
    await git(source,'tag','v1');const tagged=join(root,'tagged.bundle');
    await git(source,'bundle','create','--version=2',tagged,'--all');
    await assert.rejects(()=>run(tagged),error=>error.code===1&&JSON.parse(error.stdout).code==='UNSUPPORTED_BUNDLE');
   }
  }
  const bad=join(root,'bad.bundle');await writeFile(bad,Buffer.alloc(64));
  await assert.rejects(()=>run(bad),error=>error.code===1&&JSON.parse(error.stdout).code==='INVALID_BUNDLE');
  const linked=join(root,'linked.bundle');await symlink('first.bundle',linked);
  for(const path of [linked,root,join(root,'missing')])
   await assert.rejects(()=>run(path),error=>error.code===2&&JSON.parse(error.stdout).code==='LOCAL_FILE_UNREADABLE'&&!error.stdout.includes(path));
 }finally{await rm(root,{recursive:true,force:true});}
});
