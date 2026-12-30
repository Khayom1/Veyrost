import test from 'node:test';
import assert from 'node:assert/strict';
import {chmod,lstat,mkdtemp,mkdir,rm,symlink,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {productSessionStore} from '../hosting/account-product-client.mjs';
import {openStudioNodeState} from '../studio/team-node-state.mjs';
import {validStudioNodeRegistration,startStudioNodeDeployment} from '../scripts/studio-node-deploy.mjs';

const base={clientId:randomUUID(),issuer:'https://issuer.example.invalid/auth/v1',dbHost:'127.0.0.1',dbPort:5432,
 appPort:9443,healthPort:9081,enablePersonal:false,bridgeModule:'/etc/veyrost-studio/authority.mjs'};
test('no local issuer, raw credentials, route changes or test overrides',()=>{
 assert.ok(validStudioNodeRegistration(base));
 for(const changes of [{issuer:'http://127.0.0.1:54321/auth/v1'},{issuer:'https://127.0.0.1/auth/v1'},
  {issuer:'https://issuer.invalid/auth/v1?foo'},{issuer:'https://attacker@issuer.invalid/auth/v1'},
  {appPort:80},{appPort:base.healthPort},{dbHost:'a/b'},{password:'wrong'},{origin:'https://different.test'},{local:true}])
  assert.equal(validStudioNodeRegistration({...base,...changes}),false,JSON.stringify(changes));
});
test('actual gateway store survives reopening, commits real products and rolls back synchronous transactions',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'studio-state-test-'));let first,second;
 try{
  first=await openStudioNodeState(dir);assert.equal(first.healthy(),true);
  const actor=randomUUID(),session={subject:actor,expiresAt:Date.now()+30000};
  const one=productSessionStore(first.storage);one.grant(actor,['repository']);assert.ok(one.create('synthetic-handle',session));
  assert.throws(()=>first.storage.transactionSync(()=>{first.storage.sql.exec('DELETE FROM product_grants');throw Error('failed');}),/failed/);
  assert.throws(()=>first.storage.transactionSync(async()=>42),/Asynchronous/);
  await assert.rejects(openStudioNodeState(dir),/locked/);
  assert.equal((await lstat(join(dir,'studio-authority.sqlite3'))).mode&0o777,0o600);
  first.close();second=await openStudioNodeState(dir);
  const two=productSessionStore(second.storage);assert.equal(two.admit('synthetic-handle','repository').subject,actor);
  two.revoke(actor);assert.equal(two.admit('synthetic-handle','repository'),null);
 }finally{first?.close();second?.close();await rm(dir,{recursive:true,force:true});}
});
test('rejects symlink/private state failures and unprotected credentials before any deployment',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'studio-state-reject-'));
 try{
  const unprivate=join(dir,'unprivate');await mkdir(unprivate);await chmod(unprivate,0o755);
  await assert.rejects(openStudioNodeState(unprivate),/Private Studio state directory/);
  const bogus=join(dir,'bogus');await writeFile(bogus,'outside state',{mode:0o600});
  await symlink(bogus,join(dir,'studio-authority.sqlite3'));
  await assert.rejects(openStudioNodeState(dir),/Studio state ownership/);
  await symlink(bogus,join(dir,'registration.json'));
  await assert.rejects(startStudioNodeDeployment({credentialsDirectory:dir,stateDirectory:dir}),/ELOOP|non-root/);
 }finally{await rm(dir,{recursive:true,force:true});}
});
