import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {deflateSync} from 'node:zlib';
import {nativeGitSmoke} from '../scripts/studio-native-git-smoke.mjs';
import {GitStoreError,nativeGitIdentity} from '../studio/native-git-store.mjs';
import {inspectGitPack,inspectGitBundle,receiveCommand,packetLine,gitLimits} from '../studio/native-git-pack.mjs';
import {initialGitRepository} from '../studio/native-git-process.mjs';
import {createNativeGitService,createNativeGitApi,createNativeGitGrants,readNativeGitBody} from '../studio/native-git-service.mjs';
import {createNativeGitApp} from '../studio/native-git-app.mjs';

const user=()=>({ownerId:randomUUID(),sessionId:randomUUID(),aal:'aal2',anonymous:false,revoked:false,mfaAt:Date.now(),expiresAt:Date.now()+240000});
// Test-only store. The PostgreSQL job runs the SAME native HTTP smoke against
// the restricted SQL implementation, including concurrent CAS and rollback.
function fixtureStore(active){
 const records=new Map();
 const allow=session=>{if(!nativeGitIdentity(session)||!active.has(session.sessionId))throw new GitStoreError('ACCESS_DENIED')};
 const clone=record=>({...record,bundle:Buffer.from(record.bundle),refs:{...record.refs}});
 const get=(session,id)=>{allow(session);const row=records.get(id);if(!row||row.ownerId!==session.ownerId)throw new GitStoreError('ACCESS_DENIED');return clone(row)};
 return {
  async list(session){allow(session);return [...records.values()].filter(r=>r.ownerId===session.ownerId).map(({bundle,digest,ownerId,...r})=>r)},
  async get(...args){return get(...args)},
  async create(session,name,value){allow(session);const repositoryId=randomUUID();records.set(repositoryId,{ownerId:session.ownerId,repositoryId,name,revision:1,...value});return {repositoryId,revision:1}},
  async commit(session,id,revision,value,stillAllowed){
   const previous=get(session,id);
   if(!stillAllowed())throw new GitStoreError('ACCESS_DENIED');
   if(previous.revision!==revision)throw new GitStoreError('CONFLICT');
   if(value.command.old!==(previous.refs[value.command.ref]||'0'.repeat(40)))throw new GitStoreError('CONFLICT');
   const next={...previous,...value,revision:revision+1};records.set(id,next);return next.revision;
  }
 };
}
test('native HTTPS push preserves canonical Git data and enforces write boundaries',async()=>{
 const a=user(),b=user(),active=new Set([a.sessionId,b.sessionId]);
 await nativeGitSmoke({store:fixtureStore(active),a,b,active});
});
test('canonical Git adapters remain disabled until explicitly connected',async()=>{
 const req=new Request('https://studio.veyrost.com/git-repositories');
 for(const handler of [createNativeGitService(),createNativeGitApi(),createNativeGitApp()])assert.equal((await handler(req)).status,503);
 assert.throws(()=>createNativeGitService({enabled:true,isolated:true,origin:'https://account.veyrost.com'}));
});
test('pack admission checks checksum, trailing bytes, declared size and actual inflation',async()=>{
 const value=await initialGitRepository();
 assert.ok(inspectGitBundle(value.bundle,value.refs).count>0);
 const pack=value.bundle.subarray(value.bundle.indexOf('\n\n')+2);
 for(const changed of [pack.subarray(0,-1),Buffer.concat([pack,Buffer.from([0])]),Buffer.from(pack)]){
  if(changed.length===pack.length)changed[20]^=1;
  assert.throws(()=>inspectGitPack(changed));
 }
 // Blob size 1 deliberately lies about a much larger deflate stream. Inflation
 // is capped before a native Git process or a DB transaction is started.
 const header=Buffer.alloc(12);header.write('PACK');header.writeUInt32BE(2,4);header.writeUInt32BE(1,8);
 const data=Buffer.concat([header,Buffer.from([0x31]),deflateSync(Buffer.alloc(gitLimits.object+1,65))]);
 assert.throws(()=>inspectGitPack(Buffer.concat([data,createHash('sha1').update(data).digest()])));
 // Delta instruction bytes consume memory/CPU even when their reconstructed
 // size header says zero. They share a separate cumulative inflate budget.
 const deltaHeader=Buffer.alloc(12);deltaHeader.write('PACK');deltaHeader.writeUInt32BE(2,4);deltaHeader.writeUInt32BE(17,8);
 let size=gitLimits.object;
 const objectHeader=[0x70|(size&15)];size=Math.floor(size/16);
 while(size){objectHeader[objectHeader.length-1]|=128;objectHeader.push(size&127);size=Math.floor(size/128)}
 const entry=Buffer.concat([Buffer.from(objectHeader),Buffer.alloc(20),deflateSync(Buffer.alloc(gitLimits.object))]);
 const amplified=Buffer.concat([deltaHeader,...Array.from({length:17},()=>entry)]);
 assert.throws(()=>inspectGitPack(Buffer.concat([amplified,createHash('sha1').update(amplified).digest()])));
});
test('receive admission rejects main, deletes, multiple refs and push options',()=>{
 const old='1'.repeat(40),next='2'.repeat(40),line=(ref,tail='report-status')=>packetLine(old+' '+next+' '+ref+'\0'+tail+'\n');
 assert.equal(receiveCommand(Buffer.concat([line('refs/heads/work'),Buffer.from('0000')])).ref,'refs/heads/work');
 for(const input of [
  Buffer.concat([line('refs/heads/main'),Buffer.from('0000')]),
  Buffer.concat([packetLine(old+' '+'0'.repeat(40)+' refs/heads/work\0report-status\n'),Buffer.from('0000')]),
  Buffer.concat([line('refs/heads/work'),line('refs/heads/second'),Buffer.from('0000')]),
  Buffer.concat([line('refs/heads/work','report-status push-options'),Buffer.from('0000')])
 ])assert.throws(()=>receiveCommand(input));
});
test('Git input yields to cancellation and enforces its deadline on ready tiny chunks',async()=>{
 let cancelled=false,tick=false;
 const body=new ReadableStream({pull(c){c.enqueue(new Uint8Array([1]))},cancel(){cancelled=true}});
 const req=new Request('https://fixture.invalid',{method:'POST',body,duplex:'half'});
 const timer=setTimeout(()=>{tick=true},0);
 try{await assert.rejects(()=>readNativeGitBody(req,gitLimits.input,10));assert.equal(tick,true);assert.equal(cancelled,true)}
 finally{clearTimeout(timer)}
 const empty=new Request('https://fixture.invalid',{method:'POST',body:new ReadableStream({pull(c){c.enqueue(new Uint8Array())}}),duplex:'half'});
 await assert.rejects(()=>readNativeGitBody(empty,1024));
});
test('Git input cleanup cannot wait forever for an untrusted cancellation promise',{timeout:5000},async()=>{
 let cancelled=false;
 const body=new ReadableStream({pull(c){c.enqueue(new Uint8Array([1]))},cancel(){cancelled=true;return new Promise(()=>{})}});
 const req=new Request('https://fixture.invalid',{method:'POST',body,duplex:'half'});
 await assert.rejects(()=>readNativeGitBody(req,gitLimits.input,10));
 assert.equal(cancelled,true);
});
test('grant revocation during the final live-store read prevents releasing Git bytes',async()=>{
 const a=user(),active=new Set([a.sessionId]),store=fixtureStore(active);
 const created=await store.create(a,'Fixture',await initialGitRepository()),id=created.repositoryId;
 const broker=createNativeGitGrants({store}),grant=await broker.issue(a,id,'read');
 let calls=0;
 const reader={...store,async get(...args){const value=await store.get(...args);if(++calls===2)broker.revoke(a.ownerId,id);return value}};
 const service=createNativeGitService({enabled:true,isolated:true,origin:'https://git.example.invalid',store:reader,broker,admit:async()=>true});
 const response=await service(new Request('https://git.example.invalid/git/'+id+'.git/info/refs?service=git-upload-pack',{
  headers:{authorization:'Basic '+Buffer.from('studio:'+grant.secret).toString('base64')}}));
 assert.equal(calls,2);assert.equal(response.status,401);
});
