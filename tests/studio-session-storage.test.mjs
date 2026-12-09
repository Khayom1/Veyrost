import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../studio/ide-worker.mjs';
const js=await(await worker.fetch(new Request('https://studio.veyrost.com/studio.js'),{})).text();
test('session save rejects flagged credentials before browser storage and accurately reports failure',()=>{
 const source=js.match(/function localSave\(\)\{[^\n]+/)[0];
 const stored=[],messages=[];
 const state={files:[{path:'.env.production',source:'PLACEHOLDER='}]};
 const run=new Function('state','credentialFindings','sessionStorage','say','tr','user','let sessionSaved=false;'+source+';return [localSave(),sessionSaved];');
 assert.deepEqual(run(state,()=>['CREDENTIAL_FILE'],{setItem:(...a)=>stored.push(a)},m=>messages.push(m),x=>x,null),[false,false]);
 assert.equal(stored.length,0);
 assert.deepEqual(run(state,()=>[],{setItem:(...a)=>stored.push(a)},()=>{},x=>x,null),[true,true]);
 assert.equal(stored.length,1);
 assert.deepEqual(run(state,()=>[],{setItem(){throw Error('quota')}},()=>{},x=>x,null),[false,false]);
});
test('keyboard save does not announce success after failed persistence',()=>{
 assert.match(js,/if\(localSave\(\)\)say\(tr\("sessionSaved"\)\)/);
});
