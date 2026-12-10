import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {cloudGitExport} from '../studio/cloud-repository-git-export.mjs';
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
