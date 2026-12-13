import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../studio/ide-worker.mjs';
const origin='https://studio.veyrost.com';
const js=await (await worker.fetch(new Request(origin+'/studio.js'),{})).text();
const html=await (await worker.fetch(new Request(origin+'/'),{})).text();
const start=js.indexOf('function cloudLibraryFilter(');
const end=js.indexOf('\nfunction renderCloud(',start);
assert.ok(start>=0&&end>start);
const filter=new Function(js.slice(start,end)+';return cloudLibraryFilter')();
const rows=[{slot:2,name:'Alpha API',updated_at:'2026-12-08T00:00:00Z'},{slot:1,name:'Лоиҳаи Нав',updated_at:'2026-12-10T00:00:00Z'},{slot:3,name:'Beta API',updated_at:'2026-12-09T00:00:00Z'}];
test('cloud list matches normalized case and multiple name terms',()=>{
 assert.deepEqual(filter(rows,'  API  ALPHA ','newest').map(r=>r.slot),[2]);
 assert.deepEqual(filter(rows,'ЛОИҲАИ','newest').map(r=>r.slot),[1]);
 assert.deepEqual(filter(rows,'missing','newest'),[]);
});
test('sort by date or name without mutating the authorized rows',()=>{
 assert.deepEqual(filter(rows,'','newest').map(r=>r.slot),[1,3,2]);
 assert.deepEqual(filter(rows,'','oldest').map(r=>r.slot),[2,3,1]);
 assert.deepEqual(filter(rows.slice(0,3).filter(r=>r.slot!==1),'','name').map(r=>r.slot),[2,3]);
 assert.deepEqual(rows.map(r=>r.slot),[2,1,3]);
});
test('equal timestamps have stable slot ordering',()=>{
 const tied=[{slot:4,name:'Same',updated_at:'invalid'},{slot:2,name:'Same',updated_at:'invalid'}];
 for(const order of ['newest','oldest','name'])assert.deepEqual(filter(tied,'',order).map(r=>r.slot),[2,4]);
});
test('cloud controls are labeled, initially hidden and have a live count',()=>{
 assert.match(html,/<div id="cloud-library-controls"[^>]* hidden>/);
 assert.match(html,/<label for="cloud-filter" data-t="deviceFilter">/);
 assert.match(html,/<label for="cloud-sort" data-t="deviceSort">/);
 assert.match(html,/<p id="cloud-list-count" role="status" hidden>/);
});
test('filter is client-only, list fail-closed and account reset clears it',()=>{
 assert.ok(js.includes('const available=!!user&&cloudChecked'));
 assert.ok(js.includes('id==="cloud-list"?filtered:rows'));
 assert.ok(js.includes('$("cloud-filter").oninput=()=>renderCloud(true)'));
 assert.ok(js.includes('$("cloud-sort").onchange=()=>renderCloud(true)'));
 assert.ok(js.includes('$("cloud-filter").value="";$("cloud-sort").value="newest"'));
 assert.ok(js.includes('cloudChecked=false;rows=[];renderCloud();status();say("Cloud list unavailable.")'));
});
