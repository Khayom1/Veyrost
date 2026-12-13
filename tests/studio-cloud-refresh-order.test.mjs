import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../studio/ide-worker.mjs';
const js=await (await worker.fetch(new Request('https://studio.veyrost.com/studio.js'),{})).text();
const start=js.indexOf('let cloudRefreshSequence=0;');
const end=js.indexOf('\nfunction cloudLibraryFilter(',start);
assert.ok(start>=0&&end>start,'served refresh implementation found');
const setup=new Function(`
 let user={id:'fixture-owner'},authEpoch=1,cloudChecked=false,rows=[];
 const pending=[],notices=[];
 let renders=0;
 const sb={from:table=>({select:()=>({eq:(column,owner)=>({order:()=>new Promise((resolve,reject)=>pending.push({resolve,reject,table,column,owner}))})})})};
 const renderCloud=()=>{renders++},status=()=>{},say=message=>notices.push(message);
 `+js.slice(start,end)+`
 return {refresh,pending,notices,snapshot:()=>({rows,cloudChecked,renders}),signout:()=>{authEpoch++;user=null;rows=[];cloudChecked=false}};
 `);
const ok=slot=>({data:[{slot}],error:null});
const fail={data:null,error:{message:'fixture'}};
function startPair(){
 const x=setup(),older=x.refresh(),newer=x.refresh();
 assert.equal(x.pending.length,2);
 for(const p of x.pending)assert.deepEqual([p.table,p.column,p.owner],['studio_projects','owner_id','fixture-owner']);
 return {x,older,newer};
}
test('late successful cloud refresh cannot overwrite newest result',async()=>{
 const {x,older,newer}=startPair();x.pending[1].resolve(ok(2));assert.equal(await newer,true);
 x.pending[0].resolve(ok(1));assert.equal(await older,false);
 assert.deepEqual(x.snapshot(),{rows:[{slot:2}],cloudChecked:true,renders:1});
});
test('late provider error cannot clear newer successful cloud list',async()=>{
 const {x,older,newer}=startPair();x.pending[1].resolve(ok(2));await newer;
 x.pending[0].resolve(fail);assert.equal(await older,false);
 assert.deepEqual(x.snapshot(),{rows:[{slot:2}],cloudChecked:true,renders:1});assert.deepEqual(x.notices,[]);
});
test('late rejected request cannot clear newer successful cloud list',async()=>{
 const {x,older,newer}=startPair();x.pending[1].resolve(ok(2));await newer;
 x.pending[0].reject(new Error('fixture'));assert.equal(await older,false);
 assert.deepEqual(x.snapshot(),{rows:[{slot:2}],cloudChecked:true,renders:1});assert.deepEqual(x.notices,[]);
});
test('newest error remains fail-closed despite older successful result',async()=>{
 const {x,older,newer}=startPair();x.pending[1].resolve(fail);assert.equal(await newer,false);
 x.pending[0].resolve(ok(1));assert.equal(await older,false);
 assert.deepEqual(x.snapshot(),{rows:[],cloudChecked:false,renders:1});assert.equal(x.notices.length,1);
});
test('in-flight refreshes cannot restore rows after account invalidation',async()=>{
 const {x,older,newer}=startPair();x.signout();x.pending[1].resolve(ok(2));x.pending[0].resolve(ok(1));
 assert.deepEqual(await Promise.all([older,newer]),[false,false]);
 assert.deepEqual(x.snapshot(),{rows:[],cloudChecked:false,renders:0});assert.deepEqual(x.notices,[]);
});
