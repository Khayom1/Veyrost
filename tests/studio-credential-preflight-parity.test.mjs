import test from 'node:test';
import assert from 'node:assert/strict';
import {credentialFindings} from '../studio/credential-preflight.mjs';
const file=(path,source='')=>[{path,source}];
const jwt=role=>[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify({role})).toString('base64url'),'a'.repeat(32)].join('.');
const fixtures=()=>['GOC'+'SPX-'+'a'.repeat(28),'xkey'+'sib-'+'b'.repeat(64)+'-'+'c'.repeat(16),'sb'+'p_'+'d'.repeat(40),jwt('service_role')];
test('preflight rejects additional credential classes in source and paths without disclosing values',()=>{
 for(const value of fixtures()){
  assert.deepEqual(credentialFindings(file('config.txt',value)),['CREDENTIAL_PATTERN']);
  assert.deepEqual(credentialFindings(file('fixtures/'+value+'.txt')),['CREDENTIAL_PATTERN']);
 }
});
test('preflight does not classify ordinary public or malformed JWTs and placeholder strings as credentials',()=>{
 for(const value of [jwt('anon'),jwt('authenticated'),'eyJ'+'a'.repeat(20)+'.eyJ'+'b'.repeat(20)+'.'+'c'.repeat(32),'GOC'+'SPX-example','sb'+'p_example','xkey'+'sib-example'])assert.deepEqual(credentialFindings(file('config.txt',value)),[]);
});
test('preflight detects reserved directory aliases and credential directory components',()=>{
 for(const path of ['nested/.env/config','nested/.ENV.local/config','.netrc/config','nested/.git-credentials/config'])assert.deepEqual(credentialFindings(file(path)),['CREDENTIAL_FILE']);
 for(const path of ['nested/GIT~1/config','nested/.GIT/config'])assert.deepEqual(credentialFindings(file(path)),['RESERVED_GIT_PATH']);
 assert.deepEqual(credentialFindings(file('nested/.env.example','DATABASE_URL=')),[]);
});
