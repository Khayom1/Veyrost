import {readFileSync} from 'node:fs';
import {userInfo} from 'node:os';
import {randomBytes,randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {buildStandalonePlan} from './studio-standalone-postgres-plan.mjs';
import {createProfileStore} from '../studio/profile-store.mjs';
import {createStudioProfileBackend} from '../studio/profile-app.mjs';
import {profileBrowserAcceptance} from './studio-profile-browser.mjs';
const {Pool}=createRequire(import.meta.url)('pg');
const [root,port]=process.argv.slice(2);
assert.match(root,/^\/tmp\/studio-profile-pg\.[a-zA-Z0-9]{8}$/);assert.match(port,/^\d{4,5}$/);
const base={host:'127.0.0.1',port:Number(port),ssl:{ca:readFileSync(root+'/data/server.crt'),rejectUnauthorized:true,servername:'localhost'}};
const adminConfig={...base,user:userInfo().username,password:readFileSync(root+'/admin','utf8').trim()};
const bootstrap=new Pool({...adminConfig,database:'postgres'});
try{
 assert.equal((await bootstrap.query("select current_setting('cluster_name') name")).rows[0].name,'studio-profile-fixture');
 assert.match((await bootstrap.query('show server_version')).rows[0].server_version,/^17\./);
 await bootstrap.query('create database veyrost_studio');
}finally{await bootstrap.end()}
const admin=new Pool({...adminConfig,database:'veyrost_studio',max:1});let pool;
try{
 await admin.query(buildStandalonePlan('veyrost_studio'));
 await admin.query(readFileSync('studio/collaboration-schema.sql','utf8'));
 await admin.query(readFileSync('studio/profile-schema.sql','utf8'));
 const password=randomBytes(32).toString('hex');
 await admin.query("alter role studio_collab_runtime_backend login password '"+password+"'");
 pool=new Pool({...base,database:'veyrost_studio',user:'studio_collab_runtime_backend',password,max:2,
  enableChannelBinding:true,connectionTimeoutMillis:5000,query_timeout:6500,statement_timeout:5000,options:'-c search_path=pg_catalog'});
 const user=(ownerId=randomUUID())=>({ownerId,sessionId:randomUUID(),mfaAt:Date.now(),expiresAt:Date.now()+240000,aal:'aal2',anonymous:false,revoked:false});
 const a=user(),b=user(),c=user(),users=[a,b,c],active=new Set(users.map(u=>u.sessionId)),issuer='https://profile-fixture.example.invalid/auth/v1';
 await admin.query('insert into studio_identity_private.authority(issuer) values($1)',[issuer]);
 for(const u of users)await admin.query('insert into studio_identity_private.subjects(id,issuer) values($1,$2)',[u.ownerId,issuer]);
 let proofs=0;
 const verify=async(conn,i)=>{proofs++;return active.has(i.sessionId)&&(await conn.query("select current_setting('studio_repo.owner_id',true)=$1 bound",[i.ownerId])).rows[0].bound===true};
 const store=createProfileStore({pool,verifyLiveSession:verify}),run=(u,v)=>store.run(u,v),get=async u=>(await run(u,{action:'get'})).profile;
 const edit=async(u,action,values={})=>{const p=await get(u);return run(u,{action,revision:p.revision,...(['save','withdraw'].includes(action)?{expectedUsername:p.username}:{}),...values})};
 const lookup=username=>store.publicRead({action:'lookup',username}),search=(query='',after='')=>store.publicRead({action:'search',query,after});
 const denied=fn=>assert.rejects(fn,{code:'ACCESS_DENIED'});
 await run(a,{action:'create',username:'developer-one',displayName:'First developer',biography:'Private original biography'});
 await run(b,{action:'create',username:'developer-two',displayName:'Second developer',biography:'Private second biography'});
 assert.equal(await get(c),null);
 assert.equal((await get(b)).username,'developer-two');
 await assert.rejects(()=>run(c,{action:'create',username:'developer-one',displayName:'Collision',biography:''}),{code:'CONFLICT'});
 await assert.rejects(()=>run(c,{action:'create',username:'account',displayName:'Reserved',biography:''}),{code:'INVALID_ARGUMENTS'});
 await assert.rejects(()=>run(b,{action:'save',revision:1,expectedUsername:'developer-one',displayName:'Forged',biography:'',subjectId:a.ownerId}),{code:'INVALID_ARGUMENTS'});
 const beforeAnonymous=proofs;
 assert.deepEqual(await lookup('developer-one'),{profile:null});assert.deepEqual(await lookup('unknown-person'),{profile:null});
 assert.deepEqual((await search()).profiles,[]);assert.equal(proofs,beforeAnonymous);
 console.log('PASS private-by-default profiles, immutable unique/reserved username, three Account subjects and anonymous metadata absence');

 await assert.rejects(()=>edit(a,'publish',{confirmation:'PUBLISH developer-two'}),{code:'INVALID_ARGUMENTS'});
 await edit(a,'save',{displayName:'Public <img src=x onerror=alert(1)>',biography:'Published literal <script>not executable</script>'});
 await edit(a,'publish',{confirmation:'PUBLISH developer-one'});
 const publicA=(await lookup('developer-one')).profile;
 assert.deepEqual(Object.keys(publicA).sort(),['biography','displayName','username']);
 for(const u of users)assert.equal(JSON.stringify(publicA).includes(u.ownerId),false);
 const uniqueDraft='PRIVATE-DRAFT-ONLY fixture@example.invalid';
 await edit(a,'save',{displayName:'Unpublished next name',biography:uniqueDraft});
 assert.deepEqual((await lookup('developer-one')).profile,publicA);
 assert.equal((await search('Unpublished')).profiles.length,0);assert.equal((await search('PRIVATE-DRAFT-ONLY')).profiles.length,0);
 assert.equal(JSON.stringify(await search()).includes(uniqueDraft),false);
 await edit(a,'publish',{confirmation:'PUBLISH developer-one'});
 assert.equal((await lookup('developer-one')).profile.biography,uniqueDraft);
 await edit(a,'withdraw');assert.deepEqual(await lookup('developer-one'),{profile:null});
 assert.equal((await search()).profiles.length,0);
 const withdrawn=(await get(a)).revision;await edit(a,'withdraw');assert.equal((await get(a)).revision,withdrawn);
 console.log('PASS explicit saved-snapshot consent, draft isolation, exact public allowlist and withdrawal without deleting private records');

 const version=(await get(a)).revision;
 const raced=await Promise.allSettled([
  run(a,{action:'save',revision:version,expectedUsername:'developer-one',displayName:'Race first',biography:'First candidate'}),
  run(a,{action:'save',revision:version,expectedUsername:'developer-one',displayName:'Race second',biography:'Second candidate'})
 ]);
 assert.equal(raced.filter(x=>x.status==='fulfilled').length,1);assert.equal(raced.find(x=>x.status==='rejected').reason.code,'CONFLICT');
 let checked=0;const late=createProfileStore({pool,verifyLiveSession:async(conn,i)=>++checked===1&&await verify(conn,i)});
 const prior=await get(a);
 await denied(()=>late.run(a,{action:'save',revision:prior.revision,expectedUsername:prior.username,displayName:'Must roll back',biography:''}));
 assert.deepEqual(await get(a),prior);
 active.delete(a.sessionId);await denied(()=>get(a));active.add(a.sessionId);
 await denied(()=>run({...a,mfaAt:Date.now()-300001},{action:'get'}));
 await denied(()=>store.run(a,{action:'get'},()=>false));
 console.log('PASS one-winner draft CAS, final-proof rollback, revoked/stale session and cancellation');
 let resume,finished,lateRejected=false;const pause=new Promise(r=>{resume=r}),lateDone=new Promise(r=>{finished=r});
 const hung=createProfileStore({pool,verifyLiveSession:async(conn,i)=>{
  await pause;try{return await verify(conn,i)}catch{lateRejected=true;return false}finally{finished()}
 }});
 const began=Date.now();await assert.rejects(()=>hung.run(a,{action:'get'}),{code:'UNAVAILABLE'});
 assert.ok(Date.now()-began<6000);assert.equal((await get(a)).username,'developer-one');
 resume();await lateDone;assert.equal(lateRejected,true);
 assert.equal((await get(a)).username,'developer-one');
 console.log('PASS hung live verifier has a bounded deadline, releases the pool and cannot query a reused connection');


 await edit(b,'publish',{confirmation:'PUBLISH developer-two'});
 const reader=await pool.connect();let withdrawing;
 try{
  await reader.query('begin');await reader.query('set local role studio_collab_runtime');
  const value=(await reader.query("select studio_profile_private.public_command('lookup',$1::jsonb) result",[JSON.stringify({username:'developer-two'})])).rows[0].result;
  assert.equal(value.profile.username,'developer-two');
  let finished=false;withdrawing=edit(b,'withdraw').then(v=>{finished=true;return v});
  let waiting=false;
  for(let n=0;n<30&&!waiting;n++){
   waiting=(await admin.query("select exists(select from pg_locks where locktype='advisory' and classid=87125907 and objid=1 and mode='ExclusiveLock' and not granted) yes")).rows[0].yes;
   if(!waiting)await new Promise(resolve=>setTimeout(resolve,10));
  }
  assert.equal(waiting,true);assert.equal(finished,false);await reader.query('commit');
 }finally{try{await reader.query('rollback')}catch{}reader.release()}
 await withdrawing;assert.deepEqual(await lookup('developer-two'),{profile:null});
 console.log('PASS anonymous admitted read orders before withdrawal; later lookup and search exclude it');

 for(const [change,restore] of [
  ['grant select(public_name) on studio_profile_private.profiles to studio_collab_runtime','revoke select(public_name) on studio_profile_private.profiles from studio_collab_runtime'],
  ['alter table studio_profile_private.profiles no force row level security','alter table studio_profile_private.profiles force row level security'],
  ['alter role studio_collab_owner bypassrls','alter role studio_collab_owner nobypassrls'],
  ['alter role studio_collab_runtime_backend connection limit 3','alter role studio_collab_runtime_backend connection limit 2'],
  ['grant execute on function studio_profile_private.public_command(text,jsonb) to public','revoke execute on function studio_profile_private.public_command(text,jsonb) from public']
 ]){
  await admin.query(change);await denied(()=>get(a));await denied(()=>lookup('developer-one'));await admin.query(restore);
 }
 const direct=await pool.connect();
 try{
  await direct.query('begin');await direct.query('set local role studio_collab_runtime');
  await assert.rejects(()=>direct.query('select subject_id from studio_profile_private.profiles'),{code:'42501'});await direct.query('rollback');
  await direct.query('begin');await direct.query('set local role studio_collab_runtime');
  await assert.rejects(()=>direct.query("select studio_profile_private.command('get','{}')"),{code:'42501'});await direct.query('rollback');
 }finally{direct.release()}
 await assert.rejects(()=>admin.query("update studio_profile_private.profiles set username='changed-owner' where subject_id=$1",[a.ownerId]),{code:'42501'});
 await assert.rejects(()=>admin.query("delete from studio_profile_private.events where subject_id=$1",[a.ownerId]),{code:'42501'});
 assert.equal((await admin.query("select count(*)=0 empty from studio_collab_private.memberships")).rows[0].empty,true);
 console.log('PASS FORCE RLS, role/column/public-function drift, direct SQL denial and immutable identity/audit without organization membership');

 for(const u of users)Object.assign(u,{mfaAt:Date.now(),expiresAt:Date.now()+240000});
 await profileBrowserAcceptance({pool,verify,users,active});
 // Exercise global limits with valid synthetic records, after browser acceptance.
 await edit(a,'save',{displayName:'A',biography:''});await edit(b,'save',{displayName:'B',biography:''});
 await edit(c,'publish',{confirmation:'PUBLISH '+(await get(c)).username});
 const burst=user();active.add(burst.sessionId);
 await admin.query('insert into studio_identity_private.subjects(id,issuer) values($1,$2)',[burst.ownerId,issuer]);
 await run(burst,{action:'create',username:'burst-profile',displayName:'Burst fixture',biography:''});
 await edit(burst,'publish',{confirmation:'PUBLISH burst-profile'});
 await admin.query("insert into studio_profile_private.events(subject_id,revision,action) select $1,n,'save' from generate_series(3,24) n",[burst.ownerId]);
 await admin.query('update studio_profile_private.profiles set revision=24 where subject_id=$1',[burst.ownerId]);
 await assert.rejects(()=>edit(burst,'save',{displayName:'Rate denied',biography:''}),{code:'CAPACITY'});
 await edit(burst,'withdraw');assert.deepEqual(await lookup('burst-profile'),{profile:null});
 console.log('PASS persistent per-subject write budget does not block privacy withdrawal');
 const bytes=async()=>Number((await admin.query('select studio_profile_private.stored_bytes() n')).rows[0].n);
 const makeBytes=n=>'🧭'.repeat(Math.floor(n/4))+['','a','é','€'][n%4];
 const fields=['A'+'🧭'.repeat(39),'🧭'.repeat(256),'B'+'🧭'.repeat(39),'🧭'.repeat(256)];
 const per=11+fields.reduce((n,v)=>n+Buffer.byteLength(v),0),limit=262144;
 const available=limit-(await bytes())-1200,count=Math.floor(available/per),bulk=[];
 assert.ok(count>90&&count<128);
 for(let n=0;n<count;n++){
  const id=randomUUID(),username='fixture-'+String(n).padStart(3,'0');bulk.push(id);
  await admin.query('insert into studio_identity_private.subjects(id,issuer) values($1,$2)',[id,issuer]);
  await admin.query('insert into studio_profile_private.profiles(subject_id,username,display_name,biography,published,public_name,public_biography) values($1,$2,$3,$4,true,$5,$6)',[id,username,...fields]);
  await admin.query("insert into studio_profile_private.events(subject_id,revision,action,occurred_at) values($1,1,'create',clock_timestamp()-interval '2 hours')",[id]);
 }
 let remainder=limit-(await bytes())-1200;
 if(remainder>0&&remainder<12){
  await admin.query('update studio_profile_private.profiles set public_biography=$1 where subject_id=$2',[makeBytes(1024-(12-remainder)),bulk.at(-1)]);remainder=12;
 }
 if(remainder){
  const id=randomUUID();bulk.push(id);let left=remainder-12;const chunks=[];
  for(const cap of [156,1024,156,1024]){const n=Math.min(left,cap);chunks.push(makeBytes(n));left-=n}
  assert.equal(left,0);
  await admin.query('insert into studio_identity_private.subjects(id,issuer) values($1,$2)',[id,issuer]);
  await admin.query("insert into studio_profile_private.profiles(subject_id,username,display_name,biography,published,public_name,public_biography) values($1,'quota-tail',$2,$3,true,$4,$5)",[id,'A'+chunks[0],chunks[1],'B'+chunks[2],chunks[3]]);
  await admin.query("insert into studio_profile_private.events(subject_id,revision,action,occurred_at) values($1,1,'create',clock_timestamp()-interval '2 hours')",[id]);
 }
 assert.equal(await bytes(),limit-1200);
 const aRevision=(await get(a)).revision,bRevision=(await get(b)).revision;
 const capacity=await Promise.allSettled([
  run(a,{action:'save',revision:aRevision,expectedUsername:'developer-one',displayName:'A',biography:'🧭'.repeat(200)}),
  run(b,{action:'save',revision:bRevision,expectedUsername:'developer-two',displayName:'B',biography:'🧭'.repeat(200)})
 ]);
 assert.equal(capacity.filter(x=>x.status==='fulfilled').length,1);assert.equal(capacity.find(x=>x.status==='rejected').reason.code,'CAPACITY');
 assert.equal(await bytes(),limit-400);assert.equal((await get(a)).revision+(await get(b)).revision,aRevision+bRevision+1);
 const cProfile=await get(c);
 await admin.query("insert into studio_profile_private.events(subject_id,revision,action,occurred_at) select $1,n,'save',clock_timestamp()-interval '2 hours' from generate_series($2::int,256) n",[c.ownerId,cProfile.revision+1]);
 await admin.query('update studio_profile_private.profiles set revision=256 where subject_id=$1',[c.ownerId]);
 await assert.rejects(()=>edit(c,'save',{displayName:'Over cap',biography:''}),{code:'CAPACITY'});
 await edit(c,'withdraw');assert.equal((await get(c)).revision,257);assert.deepEqual(await lookup((await get(c)).username),{profile:null});
 // A global audit cap cannot trap an existing public snapshot online.
 const have=Number((await admin.query('select count(*) n from studio_profile_private.events')).rows[0].n),missing=8192-have;
 assert.ok(missing<bulk.length*200);
 await admin.query("insert into studio_profile_private.events(subject_id,revision,action,occurred_at) select ($1::uuid[])[((n-1)/200)+1],((n-1)%200)+2,'save',clock_timestamp()-interval '2 hours' from generate_series(1,$2::int) n",[bulk,missing]);
 await admin.query('update studio_profile_private.profiles p set revision=(select max(e.revision) from studio_profile_private.events e where e.subject_id=p.subject_id) where p.subject_id=any($1::uuid[])',[bulk]);
 const quotaUser=user(bulk[0]);active.add(quotaUser.sessionId);
 await assert.rejects(()=>edit(quotaUser,'save',{displayName:'Refused ordinary edit',biography:''}),{code:'CAPACITY'});
 const publicName=(await get(quotaUser)).username;await edit(quotaUser,'withdraw');
 assert.deepEqual(await lookup(publicName),{profile:null});assert.equal(Number((await admin.query('select count(*) n from studio_profile_private.events')).rows[0].n),8193);
 const publicPage=await search('fixture-');assert.equal(publicPage.profiles.length,11);
 const nextPage=await search('fixture-',publicPage.profiles[9].username);assert.equal(nextPage.profiles.length,11);
 assert.equal(new Set([...publicPage.profiles.slice(0,10),...nextPage.profiles.slice(0,10)].map(p=>p.username)).size,20);
 assert.equal((await search('.*')).profiles.length,0);
 assert.ok([...publicPage.profiles,...nextPage.profiles].every(p=>Object.keys(p).sort().join(',')==='biography,displayName,username'));
 console.log('PASS actual UTF-8 global quota race/CAS rollback, per-profile/global withdrawal reserve and anonymous keyset search');

 const before=(await admin.query('select count(*)::int profiles from studio_profile_private.profiles')).rows;
 await pool.end();pool=null;
 await admin.query('alter role studio_collab_runtime_backend nologin');
 const stopped=new Pool({...base,database:'veyrost_studio',user:'studio_collab_runtime_backend',password,max:1,connectionTimeoutMillis:2000});
 try{await assert.rejects(()=>stopped.query('select 1'),{code:'28000'})}finally{await stopped.end()}
 const disabled=createStudioProfileBackend();
 for(const path of ['/profile','/api/profile','/developers','/api/developers?query=&after='])assert.equal((await disabled.fetch(new Request('https://studio.veyrost.com'+path))).status,503);
 assert.deepEqual((await admin.query('select count(*)::int profiles from studio_profile_private.profiles')).rows,before);
 console.log('PASS route/pool/NOLOGIN rollback retains private profiles/audit; no production resource or DNS mutation');
}finally{await pool?.end();await admin.end()}
