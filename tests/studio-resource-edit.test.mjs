import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../studio/ide-worker.mjs';
const base='https://studio.veyrost.com';
const html=await(await worker.fetch(new Request(base),{})).text();
const js=await(await worker.fetch(new Request(base+'/studio.js'),{})).text();
test('cloud save snapshots identity and revision before asynchronous work',()=>{
 assert.match(js,/workspace=state,baseSlot=loadedSlot,baseRevision=revision,baseProjectId=loadedProjectId/);
 assert.match(js,/workspace!==state\|\|version!==editVersion\|\|baseSlot!==loadedSlot\|\|baseRevision!==revision\|\|baseProjectId!==loadedProjectId/);
 assert.match(js,/nextSlot\(rows,baseSlot\)/);
 assert.match(js,/\.eq\("project_id",baseProjectId\)\.eq\("revision",baseRevision\)/);
 assert.match(js,/if\(workspace===state\)\{loadedSlot=s/);
});
test('cloud open and backup restore refuse a stale workspace',()=>{
 assert.match(js,/version!==editVersion\)\{say\("Workspace changed; open cancelled/);
 assert.match(js,/epoch!==authEpoch\|\|version!==editVersion\)\{say\("Workspace changed; import cancelled/);
 assert.match(js,/authBusy=true;status\(\)/);
});
test('resource inventory editing is project-bound and filter is available',()=>{
 for(const id of ['resource-filter','resource-submit','resource-cancel'])assert.ok(html.includes('id="'+id+'"'));
 assert.match(js,/resourceEdit\.workspace!==state\|\|resourceEdit\.version!==editVersion/);
 assert.match(js,/resourceEdit\?config\.resources\.map/);
});
