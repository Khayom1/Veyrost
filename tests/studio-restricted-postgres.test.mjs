import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {openStudioPostgres} from '../studio/restricted-postgres.mjs';

const options=()=>({host:'ep-fixture.region.neon.tech',repositoryPassword:randomUUID(),identityPassword:randomUUID()});

test('Studio rejects alternate endpoints and shared credentials before opening a pool',async()=>{
 const config=options();
 let opened=0;
 class Pool{constructor(){opened++}}
 for(const host of ['localhost','postgres://example.invalid','ep-test.neon.tech.evil.invalid',
  'ep-test-pooler.region.neon.tech','ep-test.region.neon.tech?sslmode=disable','ep-test.region.neon.tech:5432']){
  await assert.rejects(openStudioPostgres({...config,host},Pool),/admission failed/);
 }
 for(const identityPassword of [config.repositoryPassword,null,'short',config.identityPassword+'\n']){
  await assert.rejects(openStudioPostgres({...config,identityPassword},Pool),/admission failed/);
 }
 assert.equal(opened,0);
});

test('Studio discards plaintext connections and does not expose driver errors',async()=>{
 let discarded=0,closed=0;
 class Pool{
  on(){}
  async connect(){return {
   async query(sql){return sql.includes('pg_stat_ssl')?{rows:[{ssl:false,version:'TLSv1.3'}]}:{}},
   release(destroy){assert.equal(destroy,true);discarded++}
  }}
  async end(){closed++}
 }
 await assert.rejects(openStudioPostgres(options(),Pool),/admission failed/);
 assert.equal(discarded,1);
 assert.equal(closed,1);
 class Failed extends Pool{async connect(){throw Error('private connection detail')}}
 await assert.rejects(openStudioPostgres(options(),Failed),{message:'Studio database admission failed'});
 assert.equal(closed,2);
});
