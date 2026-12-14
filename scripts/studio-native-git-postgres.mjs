import {readFileSync} from 'node:fs';
import {userInfo} from 'node:os';
import {randomBytes,randomUUID,createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {buildStandalonePlan} from './studio-standalone-postgres-plan.mjs';
import {createNativeGitStore} from '../studio/native-git-store.mjs';
import {nativeGitReceive,nativeGitMerge} from '../studio/native-git-process.mjs';
import {packetLine} from '../studio/native-git-pack.mjs';
import {nativeGitWorkspaceSmoke} from './studio-native-git-workspace-smoke.mjs';
import {nativeGitSmoke} from './studio-native-git-smoke.mjs';
const {Pool}=createRequire(import.meta.url)('pg');
const [root,port]=process.argv.slice(2);
assert.match(root,/^\/tmp\/studio-native-pg\.[a-zA-Z0-9]{8}$/);
assert.match(port,/^\d{4,5}$/);
const tls={ca:readFileSync(root+'/data/server.crt'),rejectUnauthorized:true,servername:'localhost'};
const base={host:'127.0.0.1',port:Number(port),ssl:tls};
const adminConfig={...base,user:userInfo().username,password:readFileSync(root+'/admin','utf8').trim()};
const bootstrap=new Pool({...adminConfig,database:'postgres'});
try{
 assert.equal((await bootstrap.query("select current_setting('cluster_name') as name")).rows[0].name,'studio-native-git-fixture');
 await bootstrap.query('create database veyrost_studio');
}finally{await bootstrap.end()}
const admin=new Pool({...adminConfig,database:'veyrost_studio',max:1});
let pool;
try{
 await admin.query(buildStandalonePlan('veyrost_studio'));
 await admin.query(readFileSync('studio/native-git-storage.sql','utf8'));
 await admin.query(readFileSync('studio/native-git-review.sql','utf8'));
 await admin.query(readFileSync('studio/native-git-lifecycle.sql','utf8'));
 const secret=randomBytes(32).toString('hex');
 await admin.query("alter role studio_git_runtime_backend login password '"+secret+"'");
 pool=new Pool({...base,database:'veyrost_studio',user:'studio_git_runtime_backend',password:secret,max:2,
  enableChannelBinding:true,connectionTimeoutMillis:5000,statement_timeout:5000,query_timeout:6500,
  options:'-c search_path=pg_catalog'});
 const makeUser=()=>({ownerId:randomUUID(),sessionId:randomUUID(),mfaAt:Date.now(),expiresAt:Date.now()+240000,
  aal:'aal2',anonymous:false,revoked:false});
 const a=makeUser(),b=makeUser(),active=new Set([a.sessionId,b.sessionId]);
 const issuer='https://native-fixture.example.invalid/auth/v1';
 await admin.query('insert into studio_identity_private.authority(issuer) values($1)',[issuer]);
 for(const user of [a,b])await admin.query('insert into studio_identity_private.subjects(id,issuer) values($1,$2)',[user.ownerId,issuer]);
 const store=createNativeGitStore({pool,verifyLiveSession:async(_,i)=>active.has(i.sessionId)});
 const result=await nativeGitSmoke({store,a,b,active,report:message=>console.log(message)});
 await nativeGitWorkspaceSmoke({store,a,b,active,repositoryId:result.repositoryId});
 const expiry=result.expiryPull,expiryRepo=await store.get(a,result.repositoryId);
 const expiryCandidate=await nativeGitMerge(expiryRepo,expiry);
 const expiryBudget=(await admin.query('select bytes from studio_git_private.global_budget')).rows[0].bytes;
 await admin.query("update studio_git_private.pull_requests set approved_at=clock_timestamp()-interval '6 minutes' where owner_id=$1 and repository_id=$2 and pull_id=$3",[a.ownerId,result.repositoryId,expiry.pullId]);
 await assert.rejects(()=>store.mergePull(a,result.repositoryId,expiry.pullId,expiryRepo.revision,expiry.sourceOid,expiry.targetOid,expiryCandidate,()=>true),{code:'ACCESS_DENIED'});
 assert.equal((await store.get(a,result.repositoryId)).revision,expiryRepo.revision);
 assert.equal((await admin.query('select bytes from studio_git_private.global_budget')).rows[0].bytes,expiryBudget);
 await store.closePull(a,result.repositoryId,expiry.pullId);
 assert.equal((await admin.query(`select (select bytes from studio_git_private.global_budget)=sum(octet_length(bundle)) as ok from studio_git_private.repositories`)).rows[0].ok,true);
 assert.equal((await admin.query(`select not exists(select from studio_git_private.repositories r where r.revision<>(select count(*) from studio_git_private.audit a where a.owner_id=r.owner_id and a.repository_id=r.repository_id)) as ok`)).rows[0].ok,true);
 console.log('PASS native approval expiry preserves quota and refs; every accepted revision has exactly one audit record');
 // SQL owns the last authorization/CAS check; a false final lease predicate
 // must roll back both the accepted data and its quota reservation.
 const before=(await admin.query('select bytes from studio_git_private.global_budget')).rows[0].bytes;
 const current=await store.get(a,result.repositoryId);
 let checks=0;
 const emptyPack=Buffer.alloc(12);emptyPack.write('PACK');emptyPack.writeUInt32BE(2,4);
 const request=Buffer.concat([packetLine('0'.repeat(40)+' '+current.refs['refs/heads/main']+' refs/heads/final-check\0report-status-v2\n'),Buffer.from('0000'),emptyPack,createHash('sha1').update(emptyPack).digest()]);
 const candidate=await nativeGitReceive(current,request);
 await assert.rejects(()=>store.commit(a,result.repositoryId,current.revision,candidate,()=>++checks<3));
 assert.equal(checks,3,'Final lease check must run after the SQL mutation');
 assert.equal((await store.get(a,result.repositoryId)).revision,current.revision);
 assert.equal((await admin.query('select bytes from studio_git_private.global_budget')).rows[0].bytes,before);
 // Budget replacement may shrink; INSERT constraints must not reject a legal
 // negative delta before an existing owner's row can be updated.
 await admin.query('begin');
 await admin.query("select set_config('studio_git.owner_id',$1,true)",[a.ownerId]);
 await admin.query("set local role studio_git_owner");
 const prior=(await admin.query('select bytes from studio_git_private.owner_budget where owner_id=$1',[a.ownerId])).rows[0].bytes;
 await admin.query('select studio_git_private.reserve($1,-1,0)',[a.ownerId]);
 assert.equal(Number((await admin.query('select bytes from studio_git_private.owner_budget where owner_id=$1',[a.ownerId])).rows[0].bytes),Number(prior)-1);
 await admin.query('rollback');
 const drift=async(sql,undo)=>{
  await admin.query(sql);try{await assert.rejects(()=>store.list(a))}finally{await admin.query(undo)}
  assert.equal((await store.list(a)).length,1);
 };
 await drift('alter table studio_git_private.repositories no force row level security','alter table studio_git_private.repositories force row level security');
 await drift('alter table studio_git_private.pull_requests no force row level security','alter table studio_git_private.pull_requests force row level security');
 await drift('grant update(title) on studio_git_private.pull_requests to studio_git_runtime','revoke update(title) on studio_git_private.pull_requests from studio_git_runtime');
 await drift('grant update(name) on studio_git_private.repositories to studio_git_runtime','revoke update(name) on studio_git_private.repositories from studio_git_runtime');
 await drift('grant studio_git_owner to studio_git_runtime_backend','revoke studio_git_owner from studio_git_runtime_backend');
 await drift('alter table studio_git_private.repositories disable trigger archived_repository_guard','alter table studio_git_private.repositories enable trigger archived_repository_guard');
 await drift('alter table studio_git_private.pull_requests disable trigger archived_review_guard','alter table studio_git_private.pull_requests enable trigger archived_review_guard');
 assert.equal((await admin.query("select count(*)::int as count from studio_git_private.audit where operation in ('rename','archive','unarchive') and repository_name is not null and archived is not null")).rows[0].count,4);
 const connection=await pool.connect();
 try{
  await connection.query('begin');await connection.query('set local role studio_git_runtime');
  await connection.query("select set_config('studio_git.owner_id',$1,true)",[b.ownerId]);
  assert.equal((await connection.query('select repository_id from studio_git_private.repositories where repository_id=$1',[result.repositoryId])).rows.length,0);
  await assert.rejects(()=>connection.query('update studio_git_private.repositories set name=$1',['denied']));
  await connection.query('rollback');
 }finally{connection.release()}
 console.log('PASS native Git PostgreSQL TLS/SCRAM, RLS, CAS, quota rollback, shrinking bundle budget and privilege drift');
}finally{await pool?.end();await admin.end()}
