import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {runInNewContext} from 'node:vm';

// Exercise the actual nested transport function without executing the DOM UI.
// Only synthetic bytes are sent, to disposable loopback HTTP servers.
const source=await readFile(new URL('../studio/native-git-import-client.mjs',import.meta.url),'utf8');
const start=source.indexOf(' async function api(data,payload,task){');
const end=source.indexOf(' function reset(){',start);
assert.ok(start>=0&&end>start,'Import transport function not found');
const transport=source.slice(start,end);
const payload=new Uint8Array([0,255,1,128,42]);
const data={action:'inspect'};
async function listen(handler,t){
 const server=createServer(handler);server.listen(0,'127.0.0.1');await once(server,'listening');
 t.after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));});
 return `http://127.0.0.1:${server.address().port}`;
}
function apiAt(origin){
 return runInNewContext(`(${transport.trim()})`,{
  TextEncoder,Uint8Array,DataView,Response,
  // Node 22 undici can detach typed-array bodies while replaying a redirect.
  // A Blob preserves exactly the same bytes and lets this test observe replay.
  fetch:(path,options)=>fetch(new URL(path,origin),{...options,body:new Blob([options.body])}),
  bounded:fn=>fn(),same:task=>!task.controller.signal.aborted,
  cancel:response=>{void response.body?.cancel().catch(()=>{});},
  responseJson:response=>response.json()
 });
}
const task=()=>({controller:new AbortController()});
const readBody=async req=>{const chunks=[];for await(const chunk of req)chunks.push(chunk);return Buffer.concat(chunks);};
const json=(res,value)=>{res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify(value));};
function assertEnvelope(body){
 const size=body.readUInt32BE(0);
 assert.deepEqual(JSON.parse(body.subarray(4,4+size).toString('utf8')),data);
 assert.deepEqual(body.subarray(4+size),Buffer.from(payload));
}
test('private import sends the exact binary envelope to its intended endpoint',async t=>{
 let body,path,method,type;
 const origin=await listen(async(req,res)=>{path=req.url;method=req.method;type=req.headers['content-type'];body=await readBody(req);json(res,{ok:true});},t);
 assert.equal((await apiAt(origin)(data,payload,task())).ok,true);
 assert.equal(path,'/api/native-import');assert.equal(method,'POST');
 assert.equal(type,'application/vnd.veyrost.git-import');assertEnvelope(body);
});
for(const status of [307,308])for(const crossOrigin of [false,true]){
 test(`private import refuses ${status} ${crossOrigin?'cross-origin':'same-origin'} redirect without forwarding bytes`,async t=>{
  let redirected=0,initial=0,body;
  const sink=async(req,res)=>{redirected++;await readBody(req);json(res,{ok:true});};
  const destination=crossOrigin?await listen(sink,t):null;
  const origin=await listen(async(req,res)=>{
   if(req.url!=='/api/native-import')return sink(req,res);
   initial++;body=await readBody(req);res.writeHead(status,{location:destination?destination+'/sink':'/sink'});res.end();
  },t);
  const outcome=await apiAt(origin)(data,payload,task()).then(()=> 'resolved',()=> 'rejected');
  assert.equal(initial,1);assertEnvelope(body);
  assert.equal(redirected,0,'Redirect destination must never receive private bundle bytes');
  assert.equal(outcome,'rejected');
 });
}
