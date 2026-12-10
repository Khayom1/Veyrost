import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtemp,mkdir,writeFile,readFile,readdir,rm,symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {buildStudioRelease,verifyStudioRelease,studioReleaseModules} from '../scripts/studio-release.mjs';
async function fixture(t){
 const home=await mkdtemp(join(tmpdir(),'studio-release-'));t.after(()=>rm(home,{recursive:true,force:true}));
 const root=join(home,'repo');await mkdir(join(root,'studio'),{recursive:true});
 const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
 git('init','-q');git('config','user.name','Fixture');git('config','user.email','fixture@example.invalid');
 for(const name of studioReleaseModules())await writeFile(join(root,'studio',name),'// fixture '+name+'\n');
 await writeFile(join(root,'studio','mcp-storage-candidate.sql'),'-- never package\n');
 git('add','.');git('commit','-qm','fixture');
 return {home,root,git,commit:git('rev-parse','HEAD')};
}
test('Studio artifact uses exact committed allowlist, ignores untracked edits and candidate SQL',async t=>{
 const f=await fixture(t),out=join(f.home,'out');
 await writeFile(join(f.root,'studio','ide-worker.mjs'),'// working tree edit\n');
 const result=await buildStudioRelease({root:f.root,destination:out,commit:f.commit});
 assert.equal(result.modules.length,6);assert.equal(result.commit,f.commit);
 assert.deepEqual((await readdir(out)).sort(),[...studioReleaseModules(),'manifest.json'].sort());
 assert.equal(await readFile(join(out,'ide-worker.mjs'),'utf8'),'// fixture ide-worker.mjs\n');
 assert.match(result.artifactSha256,/^[0-9a-f]{64}$/);
 const other=await buildStudioRelease({root:f.root,destination:join(f.home,'out2'),commit:f.commit});assert.deepEqual(other,result);
 await assert.rejects(buildStudioRelease({root:f.root,destination:out,commit:f.commit}),/new real output/);
 await assert.rejects(buildStudioRelease({root:f.root,destination:join(f.root,'out'),commit:f.commit}),/outside the repository/);
 await assert.rejects(buildStudioRelease({root:f.root,destination:join(f.home,'bad'),commit:'HEAD'}),/Exact Git commit/);
});
test('Studio artifact rejects symlinked release module before writing output',async t=>{
 const f=await fixture(t),path=join(f.root,'studio','public-github.mjs');await rm(path);await symlink('ide-worker.mjs',path);
 f.git('add','.');f.git('commit','-qm','symlink fixture');
 await assert.rejects(buildStudioRelease({root:f.root,destination:join(f.home,'out'),commit:f.git('rev-parse','HEAD')}),/Missing or non-regular release module/);
 assert.ok(!(await readdir(f.home)).includes('out'));
});
test('Studio artifact verification fails closed on changed bytes and extra files',async t=>{
 const f=await fixture(t),out=join(f.home,'out');await buildStudioRelease({root:f.root,destination:out,commit:f.commit});
 await writeFile(join(out,'ide-worker.mjs'),'// tampered\n');
 await assert.rejects(verifyStudioRelease(out,f.commit,f.root));
 const other=join(f.home,'out2');await buildStudioRelease({root:f.root,destination:other,commit:f.commit});
 await writeFile(join(other,'candidate.sql'),'-- extra\n');
 await assert.rejects(verifyStudioRelease(other,f.commit,f.root));
});

// A harmless synthetic Worker implements the smoke contract, so a forged artifact
// cannot be rejected merely because the fixture happens to be non-executable.
async function executableFixture(t){
 const f=await fixture(t);
 const scanner='export function credentialFindings(){return [];}\n';
 const script=scanner.replace('export function','function').trim()+'\n';
 const worker=`export default {async fetch(req){const p=new URL(req.url).pathname;const headers={'cache-control':'no-store','x-content-type-options':'nosniff','x-robots-tag':'noindex'};const publicPaths=['/','/studio.css','/studio.js','/boot.js','/healthz','/studio-policy','/about','/sitemap.xml','/robots.txt'];if(publicPaths.includes(p))return new Response(req.method==='HEAD'?null:p==='/studio.js'?${JSON.stringify(script)}:'fixture',{headers});if(p==='/api/capabilities')return Response.json({cloud:true,git:false});if(['/api/git/commit','/github/marketplace/webhook'].includes(p))return new Response(null,{status:503,headers});return new Response(null,{status:404,headers});}};\n`;
 await writeFile(join(f.root,'studio','credential-preflight.mjs'),scanner);
 await writeFile(join(f.root,'studio','ide-worker.mjs'),worker);
 f.git('add','.');f.git('commit','-qm','executable fixture');f.commit=f.git('rev-parse','HEAD');
 return f;
}
test('trusted commit accepts an intact executable artifact',async t=>{
 const f=await executableFixture(t),out=join(f.home,'out');
 const built=await buildStudioRelease({root:f.root,destination:out,commit:f.commit});
 const verified=await verifyStudioRelease(out,f.commit,f.root);
 assert.equal(verified.artifactSha256,built.artifactSha256);assert.equal(verified.externalCalls,0);assert.equal(verified.deployed,false);
});
test('rejects a self-consistent replacement artifact even when its manifest is rehashed',async t=>{
 const f=await executableFixture(t),out=join(f.home,'out');
 await buildStudioRelease({root:f.root,destination:out,commit:f.commit});
 const path=join(out,'public-github.mjs'),manifestPath=join(out,'manifest.json');
 const bytes=Buffer.from('// harmless substituted fixture\n');await writeFile(path,bytes);
 const {createHash}=await import('node:crypto');const digest=x=>createHash('sha256').update(x).digest('hex');
 const manifest=JSON.parse(await readFile(manifestPath,'utf8'));const item=manifest.modules.find(x=>x.name==='public-github.mjs');
 manifest.totalBytes+=bytes.length-item.bytes;item.bytes=bytes.length;item.sha256=digest(bytes);delete manifest.artifactSha256;manifest.artifactSha256=digest(JSON.stringify(manifest));
 await writeFile(manifestPath,JSON.stringify(manifest,null,2)+'\n');
 await assert.rejects(verifyStudioRelease(out,f.commit,f.root),/manifest does not match committed source/);
});
test('rejects artifact symlink and hardlink even if bytes are unchanged',async t=>{
 const f=await executableFixture(t);
 for(const kind of ['symlink','hardlink']){
  const out=join(f.home,kind);await buildStudioRelease({root:f.root,destination:out,commit:f.commit});
  const path=join(out,'public-github.mjs'),copy=join(f.home,kind+'.mjs');await writeFile(copy,await readFile(path));await rm(path);
  if(kind==='symlink')await symlink(copy,path);else{const {link}=await import('node:fs/promises');await link(copy,path)}
  await assert.rejects(verifyStudioRelease(out,f.commit,f.root),/not a regular single-link artifact file/);
 }
});
test('rejects a symlinked manifest and an oversized manifest',async t=>{
 const f=await executableFixture(t);
 const out=join(f.home,'out');await buildStudioRelease({root:f.root,destination:out,commit:f.commit});
 const path=join(out,'manifest.json'),copy=join(f.home,'manifest-copy.json');await writeFile(copy,await readFile(path));await rm(path);await symlink(copy,path);
 await assert.rejects(verifyStudioRelease(out,f.commit,f.root),/not a regular single-link artifact file/);
 await rm(path);await writeFile(path,' '.repeat(16385));
 await assert.rejects(verifyStudioRelease(out,f.commit,f.root),/artifact file exceeds size limit/);
});
test('requires a separately trusted source repository',async t=>{
 const f=await executableFixture(t),out=join(f.home,'out');await buildStudioRelease({root:f.root,destination:out,commit:f.commit});
 await assert.rejects(verifyStudioRelease(out,f.commit),/Trusted source repository required/);
});
