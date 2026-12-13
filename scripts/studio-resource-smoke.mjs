import assert from 'node:assert/strict';
import {Pool} from 'pg';

export async function resourceSmoke(pool,owner,other,repository){
 const control=new Pool({max:1});
 const links=[crypto.randomUUID(),crypto.randomUUID()];
 async function reserve(index,request=crypto.randomUUID(),who=owner,env='development'){
  const client=await pool.connect();
  try{
   await client.query('begin');
   await client.query('set local role studio_repo_runtime');
   await client.query("select set_config('studio_repo.owner_id',$1,true)",[who]);
   await client.query('select studio_repo_private.reserve_metadata($1,$2,$3,$4)',[repository,links[index],env,request]);
   await client.query('commit');
   return 'reserved';
  }catch(e){await client.query('rollback');return e.code}
  finally{client.release()}
 }
 try{
  await control.query("insert into studio_repo_private.provider_caps(provider,hard_limit) values('github',2)");
  for(const link of links)await control.query(`insert into studio_repo_private.resource_links
    (owner_id,repository_id,link_id,provider,environment,mode,active,adapter_verified,scope_verified,hard_limit)
    values($1,$2,$3,'github','development','bring-your-own',true,true,true,2)`,[owner,repository,link]);
  assert.equal(await reserve(0),'42501');
  await control.query('update studio_repo_private.resource_links set user_consent=true');
  assert.equal(await reserve(0),'54000');
  await control.query("update studio_repo_private.provider_caps set free_until=clock_timestamp()+interval '2 minutes'");
  assert.equal(await reserve(0,crypto.randomUUID(),other),'42501');
  assert.equal(await reserve(0,crypto.randomUUID(),owner,'production'),'42501');
  const nonce=crypto.randomUUID();
  assert.equal(await reserve(0,nonce),'reserved');
  assert.equal(await reserve(0,nonce),'23505');
  assert.deepEqual((await Promise.all([reserve(0),reserve(1)])).sort(),['54000','reserved']);
  await control.query('update studio_repo_private.resource_links set active=false');
  assert.equal(await reserve(1),'42501');
  const {rows}=await control.query(`select used,(select sum(used)::int from studio_repo_private.resource_links) as total,
   (select count(*)::int from studio_repo_private.resource_receipts) as receipts from studio_repo_private.provider_caps`);
  assert.deepEqual(rows,[{used:2,total:2,receipts:2}]);
  console.log('PASS resource consent, expired verification, tenant, replay, final slot race, revocation and ledger rollback');
 }finally{await control.end()}
}
