import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {createServer,connect} from 'node:tls';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {randomUUID} from 'node:crypto';
import {requirePostgresTls} from '../studio/postgres-transport.mjs';
import {openStudioPostgres} from '../studio/restricted-postgres.mjs';
import {createNativeGitStore} from '../studio/native-git-store.mjs';

const host='ep-fixture.region.neon.tech';
let root,server,certificate;
const sockets=new Set();
before(async()=>{
 root=await mkdtemp(join(tmpdir(),'studio-transport-'));
 await promisify(execFile)('openssl',['req','-x509','-nodes','-newkey','rsa:2048','-days','1',
  '-keyout',join(root,'key'),'-out',join(root,'cert'),'-subj','/CN='+host,
  '-addext','subjectAltName=DNS:'+host],{timeout:10000});
 certificate=await readFile(join(root,'cert'));
 server=createServer({key:await readFile(join(root,'key')),cert:certificate},socket=>{
  sockets.add(socket);socket.on('error',()=>{});socket.on('close',()=>sockets.delete(socket));
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
});
after(async()=>{
 for(const socket of sockets)socket.destroy();
 if(server)await new Promise(resolve=>server.close(resolve));
 await rm(root,{recursive:true,force:true});
});
async function client({trusted=true}={}){
 const socket=connect({host:'127.0.0.1',port:server.address().port,servername:host,
  ...(trusted?{ca:certificate,rejectUnauthorized:true}:{rejectUnauthorized:false})});
 sockets.add(socket);socket.on('error',()=>{});socket.on('close',()=>sockets.delete(socket));
 await new Promise((resolve,reject)=>{socket.once('secureConnect',resolve);socket.once('error',reject)});
 return {connection:{stream:socket},connectionParameters:{host,ssl:{rejectUnauthorized:true,servername:host}}};
}

test('TLS admission verifies a real encrypted socket, certificate and exact hostname',async()=>{
 const c=await client();
 requirePostgresTls(c,host);
 requirePostgresTls(c);
 assert.throws(()=>requirePostgresTls(c,'ep-other.region.neon.tech'),/TLS required/);
 assert.throws(()=>requirePostgresTls({...c,connectionParameters:{host,ssl:{rejectUnauthorized:false}}}),/TLS required/);
 assert.throws(()=>requirePostgresTls({...c,connection:{stream:{encrypted:true,authorized:true}}}),/TLS required/);
 const untrusted=await client({trusted:false});
 assert.equal(untrusted.connection.stream.authorized,false);
 assert.throws(()=>requirePostgresTls(untrusted),/TLS required/);
 c.connection.stream.destroy();
 assert.throws(()=>requirePostgresTls(c),/TLS required/);
});

test('restricted pools accept verified client TLS without trusting server-side proxy TLS metadata',async()=>{
 const c=await client();let checks=0,closed=0;
 const queries=[];
 class Pool{
  on(){}
  async connect(){return {...c,async query(sql){
   queries.push(sql);
   if(sql.includes('pg_stat_ssl'))throw Error('Proxy metadata cannot attest client TLS');
   if(sql.includes('with objects')){checks++;return {rows:[{ok:true}]}}
   return {rows:[]};
  },release(){}}}
  async end(){closed++}
 }
 const db=await openStudioPostgres({host,repositoryPassword:randomUUID(),identityPassword:randomUUID()},Pool);
 (await db.pool.connect()).release();
 assert.equal(checks,3,'Both initial connections and every subsequent checkout must be validated');
 assert.equal(queries.some(sql=>sql.includes('pg_stat_ssl')),false);
 c.connection.stream.destroy();
 await assert.rejects(()=>db.pool.connect(),/admission failed/);
 await db.close();assert.equal(closed,2);
});

test('native Git uses client TLS and retains before/after live-session checks',async()=>{
 const c=await client();let liveChecks=0,discarded=0;
 const queries=[];
 const pool={async connect(){return {...c,async query(sql){
  queries.push(sql);
  if(sql.includes('pg_stat_ssl'))throw Error('Proxy metadata cannot attest client TLS');
  return {rows:sql.includes('as ok')?[{ok:true}]:[]};
 },release(destroy){if(destroy)discarded++}}}};
 const store=createNativeGitStore({pool,verifyLiveSession:async()=>{liveChecks++;return true}});
 const identity={ownerId:randomUUID(),sessionId:randomUUID(),mfaAt:Date.now(),expiresAt:Date.now()+240000,
  aal:'aal2',anonymous:false,revoked:false};
 assert.deepEqual(await store.list(identity),[]);
 assert.equal(liveChecks,2);
 c.connection.stream.destroy();
 await assert.rejects(()=>store.list(identity));
 assert.equal(discarded,1);
 assert.equal(queries.filter(sql=>sql.includes('select repository_id')).length,1);
});
