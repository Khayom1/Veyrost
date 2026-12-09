import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../studio/ide-worker.mjs';
const url='https://studio.veyrost.com';
const html=await(await worker.fetch(new Request(url),{})).text();
const js=await(await worker.fetch(new Request(url+'/studio.js'),{})).text();
const code=js.slice(js.indexOf('function nextSlot('),js.indexOf('async function saveCloud('));
const nextSlot=new Function(code+';return nextSlot')();
test('new projects automatically select an unused slot without overwriting an existing workspace',()=>{
 assert.equal(nextSlot([],null),1);
 assert.equal(nextSlot([{slot:1},{slot:3}],null),2);
 assert.equal(nextSlot([{slot:1},{slot:3}],3),3);
 assert.equal(nextSlot(Array.from({length:10},(_,i)=>({slot:i+1})),null),null);
});
test('one-click workflow requires explicit consent before transmitting a cloud snapshot to GitHub',()=>{
 assert.match(js,/if\(sync&&!confirm\(/);
 assert.match(js,/if\(sync\)await commitSnapshot\(s,revision,epoch,loadedProjectId\)/);
 assert.match(js,/editVersion===version/);
 assert.match(js,/if\(!user\)\{pendingCloudSave=sync\?/);
 assert.match(js,/if\(gitConfigured\)await connectGit\(\)/);
});
test('integration center provides real controls and fails closed without configuration',async()=>{
 for(const id of ['integration-summary','supabase-status','github-integration-status','check-integrations','integration-connect','cloud-connect','save-sync']){
  assert.ok(html.includes('id="'+id+'"'),id);
  assert.ok(js.includes('$("'+id+'")'),id);
 }
 assert.match(html,/id="save-sync"[^>]*disabled/);
 assert.equal((await(await worker.fetch(new Request(url+'/api/capabilities'),{})).json()).git,false);
});
