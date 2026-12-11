import test from 'node:test';
import assert from 'node:assert/strict';
import {credentialFindings} from '../studio/credential-preflight.mjs';
import {encryptCredential,decryptCredential} from '../studio/vault-crypto.mjs';
const file=(path,source='')=>[{path,source}];
const key=new Uint8Array(32).fill(7);
const context=()=>({ownerId:'12345678-1234-1234-1234-123456789abc',projectId:'87654321-1234-1234-1234-123456789abc',environment:'development',name:'EXAMPLE',version:1,keyId:'fixture'});
test('rejects path ambiguity without leaking path or source',()=>{
 for(const path of ['.git\\config','a/../b','/absolute','a//b','a\u0000b'])assert.deepEqual(credentialFindings(file(path,'private fixture')),['INVALID_FILE']);
 assert.deepEqual(credentialFindings(file('src/.GIT/config')),['RESERVED_GIT_PATH']);
});
test('rejects conventional credential files and additional private key names',()=>{
 for(const path of ['.git-credentials','.netrc','nested/_netrc'])assert.deepEqual(credentialFindings(file(path)),['CREDENTIAL_FILE']);
 for(const path of ['id_ecdsa','id_dsa'])assert.deepEqual(credentialFindings(file(path)),['PRIVATE_KEY_FILE']);
});
test('recognizes selected additional token formats without returning values',()=>{
 for(const fake of ['sk-'+'proj-'+'a'.repeat(25),'sk-'+'svcacct-'+'b'.repeat(25),'npm'+'_'+'c'.repeat(36)])assert.deepEqual(credentialFindings(file('config.txt',fake)),['CREDENTIAL_PATTERN']);
});
test('npmrc literal auth rejected but environment references and registry config allowed',()=>{
 for(const line of ['//registry.example/:_authToken=synthetic','_auth=fixture','_password="fixture"'])assert.deepEqual(credentialFindings(file('.npmrc',line)),['CREDENTIAL_PATTERN']);
 assert.deepEqual(credentialFindings(file('.npmrc','registry=https://registry.example/\n//registry.example/:_authToken=${NPM_TOKEN}\n# _auth=comment\n_auth=\n')),[]);
 assert.deepEqual(credentialFindings(file('.env.example','DATABASE_URL=')),[]);
});
test('vault round trips UTF-8 including leading BOM and upper byte bound',async()=>{
 for(const value of ['\ufefffixture','Тест 🌐','a'.repeat(8192)]){const c=context();assert.equal(await decryptCredential(key,c,await encryptCredential(key,c,value)),value)}
});
test('vault rejects malformed Unicode and excessive UTF-8 input',async()=>{
 for(const value of ['\ud800','😀'.repeat(2049),'a'.repeat(8193),''])await assert.rejects(encryptCredential(key,context(),value),/Invalid credential size/);
});
test('vault context rejects non-string fields',async()=>{
 for(const field of ['ownerId','projectId','name','keyId']){const c=context();c[field]=[c[field]];await assert.rejects(encryptCredential(key,c,'fixture'),/Invalid credential context/)}
});
test('vault envelope key ID remains consistent when caller context changes during encryption',async()=>{
 const c=context();const pending=encryptCredential(key,c,'fixture');c.keyId='changed';const envelope=await pending;assert.equal(envelope.keyId,'fixture');assert.equal(await decryptCredential(key,context(),envelope),'fixture');
});
test('vault rejects noncanonical encoding and out-of-bound ciphertext',async()=>{
 const c=context(),envelope=await encryptCredential(key,c,'x');const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';const last=alphabet.indexOf(envelope.ciphertext.at(-1));assert.equal(last%4,0);
 await assert.rejects(decryptCredential(key,c,{...envelope,ciphertext:envelope.ciphertext.slice(0,-1)+alphabet[last+1]}),/Invalid envelope/);
 for(const ciphertext of ['AA','A'.repeat(10945)])await assert.rejects(decryptCredential(key,c,{...envelope,ciphertext}),/Invalid envelope/);
});
test('vault authenticates all context fields and rejects wrong key or tampering',async()=>{
 const c=context(),envelope=await encryptCredential(key,c,'fixture');
 for(const patch of [{ownerId:c.projectId},{projectId:c.ownerId},{environment:'staging'},{name:'OTHER'},{version:2},{keyId:'other'}])await assert.rejects(decryptCredential(key,{...c,...patch},envelope));
 await assert.rejects(decryptCredential(new Uint8Array(32).fill(8),c,envelope));
 const first=envelope.ciphertext[0]==='A'?'B':'A';await assert.rejects(decryptCredential(key,c,{...envelope,ciphertext:first+envelope.ciphertext.slice(1)}));
});
