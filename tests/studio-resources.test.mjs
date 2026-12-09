import test from 'node:test';
import assert from 'node:assert/strict';
import {PROVIDERS,validateResources,makeEnvExample} from '../studio/resources.mjs';
import {encryptCredential,decryptCredential} from '../studio/vault-crypto.mjs';
const row={provider:'postgres',alias:'app-db',environment:'development',references:['DATABASE_URL']};
const cfg=resources=>({version:1,resources});
test('valid provider catalog and isolated environment references',()=>{
 assert.equal(PROVIDERS.length,24);
 assert.deepEqual(validateResources(cfg([row])),cfg([row]));
 assert.ok(validateResources(cfg([row,{...row,environment:'production'}])));
 assert.equal(validateResources(cfg([row,{...row,alias:'other'}])),null);
 assert.equal(validateResources(cfg([row,row])),null);
 assert.equal(validateResources(cfg([{...row,provider:'unknown'}])),null);
 assert.equal(validateResources(cfg([{...row,environment:'other'}])),null);
});
test('manifest rejects credential fields, URLs and malformed references; exports blank values',()=>{
 for(const invalid of [{...row,token:'sample'},{...row,alias:'https://example.com'},{...row,references:['DATABASE_URL=sample']},{...row,references:['https://example.com']},{...row,references:['A','A']}])assert.equal(validateResources(cfg([invalid])),null);
 assert.equal(makeEnvExample(cfg([row]),'production'),'# Reference names only. Do not commit actual secret values.\n\n');
 assert.equal(makeEnvExample(cfg([row]),'development'),'# Reference names only. Do not commit actual secret values.\nDATABASE_URL=\n');
});
test('vault candidate encrypts synthetic data, rejects cross-tenant, project, environment and version substitution',async()=>{
 const key=new Uint8Array(32).fill(7);
 const c={ownerId:'11111111-1111-4111-8111-111111111111',projectId:'22222222-2222-4222-8222-222222222222',environment:'development',name:'DATABASE_URL',version:1,keyId:'test-key'};
 const value='synthetic-placeholder';
 const a=await encryptCredential(key,c,value),b=await encryptCredential(key,c,value);
 assert.notEqual(a.iv,b.iv);
 assert.notEqual(a.ciphertext,b.ciphertext);
 assert.ok(!JSON.stringify(a).includes(value));
 assert.equal(await decryptCredential(key,c,a),value);
 for(const diff of [{ownerId:'33333333-3333-4333-8333-333333333333'},{projectId:'33333333-3333-4333-8333-333333333333'},{environment:'production'},{name:'OTHER_KEY'},{version:2},{keyId:'other'}])await assert.rejects(decryptCredential(key,{...c,...diff},a));
 await assert.rejects(decryptCredential(new Uint8Array(32).fill(8),c,a));
 await assert.rejects(decryptCredential(key,c,{...a,ciphertext:(a.ciphertext[0]==='A'?'B':'A')+a.ciphertext.slice(1)}));
});
