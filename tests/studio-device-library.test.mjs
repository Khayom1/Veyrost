import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../studio/ide-worker.mjs';
const base='https://studio.veyrost.com';
const html=await(await worker.fetch(new Request(base),{})).text();
const js=await(await worker.fetch(new Request(base+'/studio.js'),{})).text();
test('device library is explicit, local and separate from cloud projects',()=>{
 for(const id of ['device-library','device-save','editor-device-save','device-list','new-project-name'])assert.ok(html.includes('id="'+id+'"'));
 assert.match(js,/indexedDB\.open\("veyrost-studio-device-v1",1\)/);
 assert.match(js,/if\(user\|\|deviceBusy\|\|busy\)return/);
 assert.match(js,/!deviceId&&!confirm\(tr\("deviceConsent"\)\)/);
 assert.match(js,/\$\("device-library"\)\.hidden=!!user/);
 assert.match(js,/deviceTransaction\("readwrite"/);
 assert.match(js,/existing\?\.revision!==expected/);
 assert.match(js,/generation===deviceGeneration/);
});
test('editor limits individual source size',()=>{
 assert.match(html,/id="source" maxlength="1048576"/);
 assert.match(js,/!localFileFits\(e\.target\.value\)/);
});
