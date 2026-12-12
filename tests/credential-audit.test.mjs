import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,writeFileSync,symlinkSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {auditIndex,credentialLabels,scanCredentialBytes} from '../scripts/credential-audit.mjs';
const token='gh'+'p_'+'A'.repeat(36);
const jwt=role=>[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify({role,iss:'fixture'})).toString('base64url'),'Z'.repeat(32)].join('.');
const withRepo=fn=>{const root=mkdtempSync(join(tmpdir(),'veyrost-audit-'));const git=(...args)=>execFileSync('git',args,{cwd:root,stdio:'ignore'});try{git('init','-q');return fn(root,git)}finally{rmSync(root,{recursive:true,force:true})}};
test('detects high-confidence provider formats and service-role JWT without returning values',()=>{
 for(const [value,label] of [[token,'GITHUB_TOKEN'],['sk-'+'proj-'+'A'.repeat(25),'OPENAI_KEY'],['npm'+'_'+'b'.repeat(36),'NPM_TOKEN'],['sbp'+'_'+'c'.repeat(40),'SUPABASE_ACCESS_TOKEN'],['-----BEGIN '+'DSA PRIVATE KEY-----','PRIVATE_KEY'],[jwt('service_role'),'SERVICE_ROLE_JWT']]){
  const out=credentialLabels(value);assert.deepEqual(out,[label]);assert.ok(!JSON.stringify(out).includes(value));
 }
 assert.deepEqual(credentialLabels(jwt('anon')),[]);
});
test('NUL bytes and UTF-16 encodings do not bypass scanner',()=>{
 for(const bytes of [Buffer.concat([Buffer.from([0,1,2]),Buffer.from(token)]),Buffer.from(token,'utf16le'),Buffer.from(token,'utf16le').swap16()])assert.deepEqual(scanCredentialBytes(bytes),['GITHUB_TOKEN']);
});
test('index audit scans staged blobs, never follows worktree symlinks or reads unstaged data',()=>withRepo((root,git)=>{
 writeFileSync(join(root,'source.txt'),'safe');git('add','source.txt');
 writeFileSync(join(root,'source.txt'),token);
 symlinkSync('source.txt',join(root,'link'));git('add','link');
 const clean=auditIndex(root);assert.equal(clean.status,'PASS');assert.equal(clean.checked,2);
 git('add','source.txt');const result=auditIndex(root);assert.equal(result.status,'FINDINGS');assert.deepEqual(result.findings,[{path:'source.txt',label:'GITHUB_TOKEN'}]);assert.ok(!JSON.stringify(result).includes(token));
}));
test('credential-like path is redacted and identical blobs remain individually accounted',()=>withRepo((root,git)=>{
 for(const name of [token,'other.txt'])writeFileSync(join(root,name),'safe');git('add','--all');
 const result=auditIndex(root);assert.equal(result.checked,2);assert.equal(result.uniqueBlobs,1);assert.deepEqual(result.findings,[{path:'[redacted path]',label:'GITHUB_TOKEN'}]);assert.ok(!JSON.stringify(result).includes(token));
}));
test('empty index is not represented as a passed scan',()=>withRepo(root=>assert.equal(auditIndex(root).status,'UNVERIFIED')));
