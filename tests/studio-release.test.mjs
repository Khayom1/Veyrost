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
 await assert.rejects(verifyStudioRelease(out,f.commit));
 const other=join(f.home,'out2');await buildStudioRelease({root:f.root,destination:other,commit:f.commit});
 await writeFile(join(other,'candidate.sql'),'-- extra\n');
 await assert.rejects(verifyStudioRelease(other,f.commit));
});
