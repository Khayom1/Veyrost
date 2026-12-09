import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../studio/ide-worker.mjs';
const base='https://studio.veyrost.com';
const html=await(await worker.fetch(new Request(base),{})).text();
const js=await(await worker.fetch(new Request(base+'/studio.js'),{})).text();
test('device library is explicit, local and separate from cloud projects',()=>{
 for(const id of ['device-library','device-save','editor-device-save','device-list','new-project-name'])assert.ok(html.includes('id="'+id+'"'));
 assert.match(js,/indexedDB\.open\("veyrost-studio-device-v1",1\)/);
 assert.match(js,/async function saveDevice\(\)\{if\(user\|\|deviceBusy\|\|busy\|\|authBusy\)return/);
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

test('device actions reflect all transaction and authentication guards',()=>{
 const start=js.indexOf('function syncDeviceActionState()'),end=js.indexOf('\nfunction deviceMessage',start);
 assert.ok(start>=0&&end>start);
 const run=new Function('user','deviceBusy','busy','authBusy','q','$',js.slice(start,end)+';syncDeviceActionState()');
 const buttons=[{},{}],clear={},list={setAttribute(k,v){this[k]=v}},versions={children:{length:2},setAttribute(k,v){this[k]=v}};
 const get=id=>({'device-clear-versions':clear,'device-list':list,'device-version-list':versions}[id]);
 for(const [user,deviceBusy,busy,authBusy] of [[null,false,false,false],[null,true,false,false],[null,false,true,false],[null,false,false,true],[{},false,false,false]]){
  run(user,deviceBusy,busy,authBusy,()=>buttons,get);
  const blocked=!!(user||deviceBusy||busy||authBusy);
  assert.ok(buttons.every(b=>b.disabled===blocked));
  assert.equal(clear.disabled,blocked);
  assert.equal(list['aria-busy'],String(deviceBusy));
  assert.equal(versions['aria-busy'],String(deviceBusy));
 }
 versions.children.length=1;
 run(null,false,false,false,()=>buttons,get);
 assert.equal(clear.disabled,true);
 assert.ok(buttons.every(b=>!b.disabled));
});
