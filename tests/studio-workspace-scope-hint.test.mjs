import test from 'node:test';
import assert from 'node:assert/strict';
import {workspaceScopeHint} from '../studio/workspace-scope-hint.mjs';
const owner='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',other='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb';
const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222';
test('one-use private workspace hint names no company or identity and matches only freshly authorized counterpart',async()=>{
 const map=new Map(),key='studio.scope.projects.v1',rows=[{id:a},{id:b}];
 const old=Object.getOwnPropertyDescriptor(globalThis,'sessionStorage');
 Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:{getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)}});
 try{
  const h=workspaceScopeHint(),send=await h.prepare(owner,b);assert.equal(typeof send,'function');assert.equal(map.size,0);
  send();const encoded=map.get(key);assert.ok(encoded.length<160);for(const raw of [owner,a,b])assert.ok(!encoded.includes(raw));
  assert.equal(await h.consume(owner,rows),b);assert.equal(map.size,0);assert.equal(await h.consume(owner,rows),null);
  send();assert.equal(await h.consume(other,rows),false);
  send();assert.equal(await h.consume(owner,[{id:a}]),false);
  for(const when of [Date.now()-45000,Date.now()+60000]){const entry=JSON.parse(encoded);entry[0]=when;map.set(key,JSON.stringify(entry));assert.equal(await h.consume(owner,rows),false);}
  map.set(key,'not-json');assert.equal(await h.consume(owner,rows),false);
  assert.equal(await h.prepare('not-a-subject',b),null);
 }finally{if(old)Object.defineProperty(globalThis,'sessionStorage',old);else delete globalThis.sessionStorage;}
});
