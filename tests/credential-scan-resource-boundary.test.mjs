import assert from 'node:assert/strict';
import test from 'node:test';
import {execFileSync} from 'node:child_process';
import {credentialFindings} from '../studio/credential-preflight.mjs';
import {credentialLabels} from '../scripts/credential-audit.mjs';

test('credential scans finish within a bounded process lifetime on repeated JWT prefixes',()=>{
 const studio=new URL('../studio/credential-preflight.mjs',import.meta.url).href;
 const audit=new URL('../scripts/credential-audit.mjs',import.meta.url).href;
 const code=`import assert from 'node:assert/strict'; import {credentialFindings} from ${JSON.stringify(studio)}; import {credentialLabels} from ${JSON.stringify(audit)}; const source='eyJ'.repeat(300000); assert.deepEqual(credentialFindings([{path:'fixture.txt',source}]),[]); assert.deepEqual(credentialLabels(source),[]);`;
 execFileSync(process.execPath,['--input-type=module','-e',code],{timeout:10000,stdio:'pipe'});
});

test('both scanners detect synthetic privileged JWTs amid other tokens without flagging public roles',()=>{
 const jwt=role=>[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify({role})).toString('base64url'),'A'.repeat(32)].join('.');
 for(const role of ['anon','service_role']){
  const source='eyJ'.repeat(10000)+' '+jwt(role)+'.tail';
  assert.equal(credentialFindings([{path:'fixture.txt',source}]).includes('CREDENTIAL_PATTERN'),role==='service_role');
  assert.equal(credentialLabels(source).includes('SERVICE_ROLE_JWT'),role==='service_role');
 }
});
