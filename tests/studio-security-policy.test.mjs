import test from 'node:test';
import assert from 'node:assert/strict';
import {credentialFindings} from '../studio/credential-preflight.mjs';
import worker from '../studio/ide-worker.mjs';
const base='https://studio.veyrost.com';
test('preflight blocks credential material without returning values',()=>{
 const files=[{path:'.env.production',source:'EXAMPLE=placeholder'},{path:'config.txt',source:['-----BEGIN ','PRIVATE KEY-----'].join('')},{path:'config2.txt',source:'gh'+'p_'+'x'.repeat(36)}];
 assert.deepEqual(credentialFindings(files),['CREDENTIAL_FILE','PRIVATE_KEY_MATERIAL','CREDENTIAL_PATTERN']);
 assert.deepEqual(credentialFindings([{path:'.env.example',source:'DATABASE_URL='},{path:'.veyrost/resources.json',source:'{}'}]),[]);
 assert.deepEqual(credentialFindings([{path:'.git/config',source:''}]),['RESERVED_GIT_PATH']);
});
test('session termination clears private state and controls',async()=>{
 const js=await(await worker.fetch(new Request(base+'/studio.js'),{})).text();
 assert.match(js,/onAuthStateChange/);
 assert.match(js,/event==="SIGNED_OUT"/);
 assert.match(js,/function clearAccount\(message\)/);
 assert.match(js,/sessionStorage\.removeItem\("veyrost.studio.lab.session.v1"\)/);
 assert.match(js,/credentialFindings\(w.files\)/);
 assert.match(js,/credentialFindings\(workspace.files\)/);
});
test('Studio privacy notice is served with no-store and honest limitations',async()=>{
 const r=await worker.fetch(new Request(base+'/studio-policy'),{});
 assert.equal(r.status,200);
 assert.equal(r.headers.get('Cache-Control'),'no-store');
 assert.match(await r.text(),/without application-level encryption/);
});
