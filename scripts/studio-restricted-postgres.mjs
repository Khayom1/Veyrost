import {readFileSync} from 'node:fs';
import {userInfo} from 'node:os';
import {randomBytes,randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import {Pool} from 'pg';
import {buildStandalonePlan} from './studio-standalone-postgres-plan.mjs';
import {openStudioPostgres} from '../studio/restricted-postgres.mjs';
import {identityWriter} from '../studio/account-gateway.mjs';
import {createCloudRepositoryStore} from '../studio/cloud-repository-store.mjs';

const [, ,root,port]=process.argv;
assert.match(root,/^\/tmp\/studio-pg\.[a-zA-Z0-9]{8}$/);
const database='veyrost_studio',issuer='https://issuer.example.invalid/auth/v1';
const tls={ca:readFileSync(root+'/data/server.crt'),rejectUnauthorized:true,servername:'localhost'};
const local={host:'127.0.0.1',port:Number(port),ssl:tls};
const options={...local,user:userInfo().username,password:readFileSync(root+'/admin','utf8').trim()};
const bootstrap=new Pool({...options,database:'postgres'});
try{
 assert.equal((await bootstrap.query("select current_setting('cluster_name') as name")).rows[0].name,'studio-restricted-fixture');
 await bootstrap.query('create database veyrost_studio');
}finally{await bootstrap.end()}

const admin=new Pool({...options,database,max:1});
const secret=()=>randomBytes(32).toString('hex');
const settings={host:'ep-fixture.region.neon.tech',repositoryPassword:secret(),identityPassword:secret()};
class FixturePool extends Pool{
 constructor(o){
  assert.equal(o.host,settings.host);
  assert.equal(o.ssl.rejectUnauthorized,true);
  assert.equal(o.ssl.servername,o.host);
  assert.equal(o.enableChannelBinding,true);
  assert.equal(o.port,5432);
  assert.equal(o.database,database);
  super({...o,...local,ssl:{...o.ssl,...tls,servername:o.host}});
 }
}
let db;
try{
 assert.equal((await admin.query("select current_setting('cluster_name') as name")).rows[0].name,'studio-restricted-fixture');
 await admin.query(buildStandalonePlan(database));
 for(const name of ['identity-enrollment','backend-roles'])
  await admin.query(readFileSync('studio/'+name+'.sql','utf8'));
 const connect=()=>openStudioPostgres(settings,FixturePool);
 await assert.rejects(connect(),/admission failed/);
 await admin.query('insert into studio_identity_private.authority(issuer) values ($1)',[issuer]);
 // Hex-only ephemeral credentials for this disposable cluster.
 await admin.query("alter role studio_repo_runtime_backend login password '"+settings.repositoryPassword+"'");
 await admin.query("alter role studio_identity_login_backend login password '"+settings.identityPassword+"'");
 db=await connect();
 const enroll=identityWriter(db.identityPool,db.identityLogin);
 const identity=()=>({ownerId:randomUUID(),sessionId:randomUUID(),mfaAt:Date.now(),expiresAt:Date.now()+240000,aal:'aal2',anonymous:false,revoked:false});
 const a=identity(),b=identity();
 assert.equal(await enroll('https://wrong.example.invalid/auth/v1',a.ownerId),false);
 for(const user of [a,b])assert.equal(await enroll(issuer,user.ownerId),true);
 const active=new Set([a.sessionId,b.sessionId]);
 const store=createCloudRepositoryStore({...db,verifyLiveSession:async(_,i)=>active.has(i.sessionId)});
 const workspace={name:'Isolated',files:[{path:'a.txt',source:'hello'}],active:'a.txt'};
 const created=await store.execute(a,{action:'create',name:'Isolated',workspace});
 assert.equal(created.ok,true);
 const get={action:'get',repositoryId:created.repositoryId};
 assert.equal((await store.execute(a,get)).ok,true);
 assert.equal((await store.execute(b,get)).code,'NOT_FOUND');
 const {reviewPushSmoke}=await import('./studio-review-push-smoke.mjs');
 await reviewPushSmoke({root,a,b,store,created,active});
 active.delete(a.sessionId);
 assert.equal((await store.execute(a,get)).code,'ACCESS_DENIED');
 const {syntheticStudioPair}=await import('./studio-account-pair-synthetic.mjs');
 await syntheticStudioPair({issuer,pool:db.pool,writer:db.identityPool,repositoryLogin:db.login,identityLogin:db.identityLogin});
 const drift=async(sql,undo,pool)=>{
  await admin.query(sql);
  await assert.rejects(async()=>{(await pool.connect()).release()},/admission failed/);
  await admin.query(undo);
  (await pool.connect()).release();
 };
 await drift('grant studio_identity_writer to studio_repo_runtime_backend','revoke studio_identity_writer from studio_repo_runtime_backend',db.pool);
 await drift('grant select(id) on studio_identity_private.subjects to studio_identity_writer','revoke select(id) on studio_identity_private.subjects from studio_identity_writer',db.identityPool);
 await drift('alter table studio_repo_private.repositories no force row level security','alter table studio_repo_private.repositories force row level security',db.pool);
 await drift('grant update on studio_repo_private.repositories to studio_repo_runtime','revoke update on studio_repo_private.repositories from studio_repo_runtime',db.pool);
 await drift('alter role studio_identity_login_backend bypassrls','alter role studio_identity_login_backend nobypassrls',db.identityPool);
 console.log('PASS TLS, SCRAM, locked logins, separate pools, enrollment, owner isolation, revocation and five privilege changes');
}finally{await db?.close();await admin.end()}
