import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {mkdtemp,mkdir,writeFile,readFile,chmod,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {createServer,request as httpsRequest,Agent} from 'node:https';
import {createStudioProductBackend} from '../studio/product-backend.mjs';
import {createNativeGitDraftBackend} from '../studio/native-git-draft-app.mjs';
import {createNativeGitStore} from '../studio/native-git-store.mjs';
import {createNativeGitBranchStore} from '../studio/native-git-branch-store.mjs';
import {nativeGitBranchLifecycle} from '../studio/native-git-process.mjs';
import {branchBrowserAcceptance} from './studio-native-git-branch-browser.mjs';

const origin='https://studio.veyrost.com';
const mainRef='refs/heads/main';
const ref=name=>'refs/heads/'+name;
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const uuid=()=>randomUUID();
const deadline=(promise,label,ms=10000)=>{
 let timer;
 return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Fixture deadline: '+label)),ms);})])
  .finally(()=>clearTimeout(timer));
};

// Runs only inside the existing disposable, network-isolated PostgreSQL fixture.
// Account identity/admission is synthetic; Git, SQL, TLS and Chromium are real.
export async function canonicalBranchAcceptance({admin,pool,orgPool,native,org,broker,verify,active,issuer,git,gitOrigin,clientRoot,fixtureRoot}){
 assert.equal((await admin.query("select current_setting('cluster_name') as name,current_database() as database")).rows[0].name,'studio-native-draft-fixture');
 assert.equal((await admin.query('select current_database() as name')).rows[0].name,'veyrost_studio');
 assert.match(fixtureRoot,/^\/tmp\/studio-native-draft-pg\.[A-Za-z0-9]{8}$/);
 assert.match(clientRoot,/^\/tmp\/studio-native-draft-client-/);
 const work=await mkdtemp(join(clientRoot,'branch-lifecycle-'));
 const cert=readFileSync(fixtureRoot+'/data/server.crt'),key=readFileSync(fixtureRoot+'/data/server.key');
 const keys=['owner','administrator','maintainer','developer','reviewer','readonly','former','outside'];
 const users=Object.fromEntries(keys.map(name=>[name,{ownerId:uuid(),sessionId:uuid(),mfaAt:Date.now(),expiresAt:Date.now()+240000,aal:'aal2',anonymous:false,revoked:false}]));
 for(const user of Object.values(users)){
  await admin.query('insert into studio_identity_private.subjects(id,issuer) values($1,$2)',[user.ownerId,issuer]);
  active.add(user.sessionId);
 }
 const gatewayFor=check=>({
  auth:async()=>new Response(null,{status:404}),revocation:Object.freeze({}),
  verifyBrowserSession:async cookie=>{
   const match=/(?:^|;\s*)branch-fixture=(owner|administrator|maintainer|developer|reviewer|readonly|former|outside)(?:;|$)/.exec(cookie||'');
   const user=users[match?.[1]];return user&&active.has(user.sessionId)?user:null;
  },
  verifyLiveSession:check
 });
 const products=[];
 function productWith(nativePool=pool,check=verify,gitBranches=true){
  const product=createStudioProductBackend({enabled:true,gitBranches,isolatedGit:true,gitOrigin,
   collaborationPool:orgPool,nativePool,gateway:gatewayFor(check),admit:async()=>true,gitAdmit:async()=>true});
  products.push(product);return product;
 }
 const product=productWith();
 const agent=new Agent({ca:cert,rejectUnauthorized:true,servername:'localhost',keepAlive:false});
 let server,base,requests=0;
 const evidence=[];
 const rowTables=(await admin.query("select n.nspname as schema,c.relname as name from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname=any($1::text[]) and c.relkind='r' order by n.nspname,c.relname",
  [['studio_git_private','studio_git_collab_private','studio_git_draft_private','studio_git_branch_private','studio_collab_private']])).rows;
 assert.ok(rowTables.some(t=>t.schema==='studio_git_branch_private'&&t.name==='operations'),'New immutable operation journal must be present');
 for(const t of rowTables){assert.match(t.schema,/^[a-z_]+$/);assert.match(t.name,/^[a-z_]+$/);}
 const fingerprintSql='select jsonb_object_agg(name,rows order by name) as value from ('+
  rowTables.map(t=>"select '"+t.schema+'.'+t.name+"'::text as name,coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text),'[]'::jsonb) as rows from "+t.schema+'.'+t.name+' t').join(' union all ')+') all_tables';
 const fingerprint=async()=>sha(JSON.stringify((await admin.query(fingerprintSql)).rows[0].value));
 async function check(name,workFn){
  await workFn();evidence.push(name);console.log('PASS canonical branch: '+name);
 }
 function headers(who,extra={}){
  return {origin,'content-type':'application/json',cookie:'branch-fixture='+who,...extra};
 }
 function requestFor(who,path,data,extra={}){
  return new Request(origin+path,{method:'POST',headers:headers(who,extra),body:JSON.stringify(data)});
 }
 async function invoke(target,who,data,path='/api/native-draft'){
  const response=await target.fetch(requestFor(who,path,data)),body=await response.json();
  return {status:response.status,body};
 }
 async function http(path,{method='GET',body=null,headers:extra={}}={}){
  assert.ok(path.startsWith('/')&&!path.startsWith('//'),'Fixture requests must be local paths');
  requests++;
  return deadline(new Promise((resolve,reject)=>{
   const req=httpsRequest(base+path,{method,agent,headers:extra},res=>{
    const parts=[];let bytes=0;
    res.on('data',chunk=>{bytes+=chunk.length;if(bytes>2*1024*1024){req.destroy(Error('Fixture response bound'));return;}parts.push(chunk);});
    res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,bytes:Buffer.concat(parts)}));
    res.on('error',reject);
   });
   req.on('error',reject);req.setTimeout(9000,()=>req.destroy(Error('Fixture transport timeout')));
   req.end(body);
  }),'actual HTTPS request '+path);
 }
 async function post(who,data,status=200,path='/api/native-draft'){
  const result=await http(path,{method:'POST',headers:headers(who),body:JSON.stringify(data)});
  let body;try{body=JSON.parse(result.bytes.toString('utf8'));}catch{throw Error('Expected bounded JSON for '+data.action);}
  assert.equal(result.status,status,data.action+' expected '+status+', got '+result.status+' '+String(body?.error||''));
  return body;
 }
 const snapshot=(who,id)=>native.get(users[who],id);
 const state=(who,id)=>post(who,{action:'branchState',repositoryId:id});
 const outcome=(who,id,operationId)=>post(who,{action:'branchOutcome',repositoryId:id,operationId});
 async function action(who,id,kind,name,extra={}){
  const repository=await snapshot(who,id);
  return {action:kind,repositoryId:id,revision:repository.revision,
   ...(kind==='restoreBranch'?{}:{ref:ref(name),oid:repository.refs[ref(name)]}),
   operationId:uuid(),...extra};
 }
 async function renamed(who,id,name,next){
  const data=await action(who,id,'renameBranch',name,{newRef:ref(next)});
  return {data,value:await post(who,data)};
 }
 async function deleted(who,id,name){
  const data=await action(who,id,'deleteBranch',name,{confirmation:name});
  return {data,value:await post(who,data)};
 }
 async function restored(who,id,receipt){
  const data=await action(who,id,'restoreBranch',null,{receiptId:receipt.receiptId,confirmation:receipt.ref.slice(11)});
  return {data,value:await post(who,data)};
 }
 async function unchanged(who,data,status,code){
  const before=await fingerprint(),body=await post(who,data,status);
  if(Array.isArray(code))assert.ok(code.includes(body.error),data.action+' returned '+body.error);
  else assert.equal(body.error,code);
  assert.equal(await fingerprint(),before,'Denied '+data.action+' changed persisted data/counters');
  return body;
 }
 async function createBranch(who,id,name,baseName='main'){
  const repository=await snapshot(who,id),baseRef=ref(baseName);
  return post(who,{action:'createBranch',repositoryId:id,revision:repository.revision,baseRef,baseOid:repository.refs[baseRef],ref:ref(name)});
 }
 async function openDraft(who,id,name){
  const repository=await snapshot(who,id);
  return post(who,{action:'open',repositoryId:id,revision:repository.revision,ref:ref(name),oid:repository.refs[ref(name)]});
 }
 const discard=async(who,draft)=>post(who,{action:'discard',draftId:draft.draftId,revision:draft.revision});
 const orgView=who=>org.run(users[who],{action:'get',orgId});
 async function orgEdit(who,actionName,extra={}){
  const current=await orgView(who);
  return org.run(users[who],{action:actionName,orgId,revision:current.organization.revision,...extra});
 }
 async function acl(who,id,actionName,extra={}){
  const current=await native.collaborate(users[who],{action:'accessView',repositoryId:id},()=>true);
  return native.collaborate(users[who],{action:actionName,repositoryId:id,accessRevision:current.access.accessRevision,...extra},()=>true);
 }
 async function pullOpen(who,id,name){
  const repository=await snapshot(who,id);
  return post(who,{action:'pullOpen',repositoryId:id,revision:repository.revision,sourceRef:ref(name),title:'Synthetic branch lifecycle review'},200,'/api/native-git');
 }
 const pullClose=(who,id,pullId)=>post(who,{action:'pullClose',repositoryId:id,pullId},200,'/api/native-git');
 async function mergeReview(author,reviewer,id,name){
  const opened=await pullOpen(author,id,name);
  let detail=await post(reviewer,{action:'pullDetail',repositoryId:id,pullId:opened.pullId},200,'/api/native-git');
  await post(reviewer,{action:'pullApprove',repositoryId:id,pullId:opened.pullId,sourceOid:detail.pull.sourceOid,targetOid:detail.pull.targetOid},200,'/api/native-git');
  detail=await post(author,{action:'pullDetail',repositoryId:id,pullId:opened.pullId},200,'/api/native-git');
  await post(author,{action:'pullMerge',repositoryId:id,pullId:opened.pullId,revision:detail.repository.revision,sourceOid:detail.pull.sourceOid,targetOid:detail.pull.targetOid},200,'/api/native-git');
  return opened.pullId;
 }
 async function cloneAndInspect(who,id,label){
  const folder=join(work,'clone-'+label);
  await git(work,['clone','--quiet',gitOrigin+'/git/'+id+'.git',folder],await broker.issue(users[who],id,'read'));
  await git(folder,['fsck','--strict']);
  return folder;
 }
 function publicationBarrier(){
  let release,entered;const waiting=new Promise(resolve=>{entered=resolve;}),hold=new Promise(resolve=>{release=resolve;});
  let armed=true;
  const wrapped={options:pool.options,async connect(){
   const c=await pool.connect(),query=c.query.bind(c);
   return {connection:c.connection,ssl:c.ssl,connectionParameters:c.connectionParameters,release:value=>c.release(value),
    async query(...args){
     if(armed&&typeof args[0]==='string'&&args[0].startsWith('select studio_git_branch_private.publish(')){
      armed=false;entered();await deadline(hold,'release final publication',7000);
     }
     return query(...args);
    }};
  }};
  return {target:productWith(wrapped),entered:()=>deadline(waiting,'reach final branch SQL',15000),release};
 }
 let orgId,fixture;
 try{
  server=createServer({key,cert},async(req,res)=>{
   try{
    const parts=[];let size=0;
    for await(const part of req){if((size+=part.length)>1024*1024){res.writeHead(413).end();return;}parts.push(part);}
    const response=await product.fetch(new Request(origin+req.url,{method:req.method,headers:req.headers,
     ...(['GET','HEAD'].includes(req.method)?{}:{body:Buffer.concat(parts)})}));
    res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
   }catch{res.writeHead(503).end();}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));base='https://127.0.0.1:'+server.address().port;
  console.log('BRANCH_ACCEPTANCE_VERSIONS '+JSON.stringify({node:process.version,git:(await git(work,['--version'])).toString().trim(),postgres:(await admin.query('show server_version')).rows[0].server_version}));

  const source=join(work,'source');await mkdir(source);await git(source,['init','--quiet','--initial-branch=main']);
  const binary=Buffer.from([0,255,128,1,13,10,0]);
  await writeFile(join(source,'README.md'),'# Canonical branch acceptance\n');
  await writeFile(join(source,'binary.bin'),binary);await writeFile(join(source,'run.sh'),'#!/bin/sh\nexit 0\n');await chmod(join(source,'run.sh'),0o755);
  await writeFile(join(source,'.gitattributes'),'*.txt filter=untrusted diff=untrusted\n');
  await git(source,['add','.']);await git(source,['commit','--quiet','-m','Synthetic immutable base']);
  const baseOid=(await git(source,['rev-parse','HEAD'])).toString().trim();
  await git(source,['checkout','--quiet','-b','merged-ff']);await writeFile(join(source,'ff.txt'),'Fast-forward lineage\n');
  await git(source,['add','.']);await git(source,['commit','--quiet','-m','Fast-forward branch']);
  const ffOid=(await git(source,['rev-parse','HEAD'])).toString().trim();
  await git(source,['checkout','--quiet','main']);await git(source,['merge','--quiet','--ff-only','merged-ff']);
  await git(source,['checkout','--quiet','-b','merged-diverged',baseOid]);await writeFile(join(source,'side.txt'),'Independent side lineage\n');
  await git(source,['add','.']);await git(source,['commit','--quiet','-m','Divergent branch']);
  const sideOid=(await git(source,['rev-parse','HEAD'])).toString().trim();
  await git(source,['checkout','--quiet','main']);await git(source,['merge','--quiet','--no-ff','merged-diverged','-m','Retained two-parent merge']);
  const mainOid=(await git(source,['rev-parse','HEAD'])).toString().trim();
  assert.equal((await git(source,['rev-list','--parents','-n','1',mainOid])).toString().trim().split(' ').length,3);
  for(const name of ['work','release','spare'])await git(source,['branch',name,'main']);
  await git(source,['checkout','--quiet','-b','unmerged']);await writeFile(join(source,'unmerged.txt'),'Unmerged history must remain\n');
  await git(source,['add','.']);await git(source,['commit','--quiet','-m','Unmerged branch']);
  const unmergedOid=(await git(source,['rev-parse','HEAD'])).toString().trim();
  await git(source,['checkout','--quiet','main']);
  const refs=Object.fromEntries((await git(source,['for-each-ref','--format=%(refname) %(objectname)','refs/heads/'])).toString().trim().split('\n').map(line=>line.split(' ')));
  // Seed main at the common ancestor: the existing receive policy requires
  // every new branch tip to descend from the current canonical main.
  await git(source,['update-ref',mainRef,baseOid,mainOid]);
  try{await git(source,['bundle','create','--version=2',join(work,'fixture.bundle'),mainRef]);}
  finally{await git(source,['update-ref',mainRef,mainOid,baseOid]);}
  fixture={bundle:await readFile(join(work,'fixture.bundle')),refs:{[mainRef]:baseOid}};
  async function seedRepository(who,name){
   // Initial creation deliberately accepts main only. Additional refs enter
   // through the normal authenticated Git service, with real CAS/audit/budgets.
   const id=(await native.create(users[who],name,fixture)).repositoryId;
   for(const branch of Object.keys(refs).filter(branch=>branch!==mainRef)){
    await git(source,['push','--quiet',gitOrigin+'/git/'+id+'.git',branch+':'+branch],
     await broker.issue(users[who],id,'write',branch));
   }
   // Personal review permits the owner to approve. This existing flow advances
   // main by fast-forward to the original two-parent work tip, without adding
   // a temporary ref or using the lifecycle feature to bootstrap its own tests.
   await mergeReview(who,who,id,'work');
   assert.deepEqual((await snapshot(who,id)).refs,refs);
   return id;
  }
  const personal=await seedRepository('owner','Branch lifecycle personal');
  const shared=await seedRepository('owner','Branch lifecycle shared');
  const races=await seedRepository('owner','Branch lifecycle races');
  const browserId=await seedRepository('owner','Branch lifecycle browser <img onerror=bad>');
  orgId=(await org.run(users.owner,{action:'create',slug:'branch-'+uuid().slice(0,8),name:'Branch acceptance organization',description:''})).orgId;
  for(const role of ['administrator','maintainer','developer','reviewer','readonly','former']){
   const invite=await orgEdit('owner','invite',{recipient:users[role].ownerId,role:role==='former'?'administrator':role,hours:1});
   await org.run(users[role],{action:'accept',token:invite.token});
  }
  for(const id of [shared,races,browserId]){
   const repository=await snapshot('owner',id);
   await native.collaborate(users.owner,{action:'accessAdopt',repositoryId:id,revision:repository.revision,accessRevision:0,orgId,confirmation:repository.name},()=>true);
   for(const role of ['maintainer','developer','reviewer','readonly'])await acl('owner',id,'accessGrant',{kind:'subject',target:users[role].ownerId,role});
   await acl('owner',id,'accessSettings',{requiredApprovals:1,protectedRefs:[mainRef,ref('release'),ref('reserved-name')]});
  }

  await check('explicit default-off/missing-schema capabilities and real composed HTTPS workspace assets',async()=>{
   const enabled=await post('owner',{action:'repositories'});
   assert.deepEqual(enabled.branchLifecycle,{enabled:true,limits:{refs:16,revisions:128,journalEvents:512,journalBytes:1048576}});
   const disabled=createNativeGitDraftBackend({enabled:true,isolated:true,pool,gateway:gatewayFor(verify),admit:async()=>true});
   const old=await invoke(disabled,'owner',{action:'repositories'});
   assert.equal(old.status,200);assert.deepEqual(old.body.branchLifecycle,{enabled:false});
   assert.equal((await invoke(disabled,'owner',{action:'branchState',repositoryId:personal})).status,503);disabled.stop();
   const disabledComposition=productWith(pool,verify,false);
   assert.equal((await invoke(disabledComposition,'owner',{action:'branchState',repositoryId:personal})).status,503);
   const before=await fingerprint();
   await admin.query('alter schema studio_git_branch_private rename to branch_fixture_missing');
   try{
    const unavailable=await post('owner',{action:'repositories'},503);assert.equal(unavailable.error,'UNAVAILABLE');
    await post('owner',{action:'branchState',repositoryId:personal},503);
   }finally{await admin.query('alter schema branch_fixture_missing rename to studio_git_branch_private');}
   assert.equal(await fingerprint(),before);
   const page=await http('/git-workspace');
   assert.equal(page.status,200);assert.match(page.headers['content-type'],/^text\/html; charset=utf-8$/);
   assert.match(page.bytes.toString(),/src="\/native-git-workspace\.js"/);
   assert.match(page.bytes.toString(),/href="\/native-git-workspace\.css"/);
   for(const [path,type]of [['/native-git-workspace.js','text/javascript'],['/native-git-workspace.css','text/css']]){
    const resource=await http(path);assert.equal(resource.status,200);
    assert.equal(resource.headers['content-type'],type+'; charset=utf-8');assert.ok(resource.bytes.length>100);
    assert.equal(resource.headers['cache-control'],'private, no-store');assert.equal(resource.headers['x-content-type-options'],'nosniff');
   }
   for(const path of ['/native-git-workspace.js/extra','/native-git-workspace.css?unexpected=1','/native-git-workspace.map','/studio/native-git-branch.sql']){
    assert.equal((await http(path)).status,404);
   }
   assert.equal((await http('/native-git-workspace.js',{method:'POST',body:'{}',headers:headers('owner')})).status,404);
  });

  await check('current write authority across roles, organization adoption and former-custodian denial',async()=>{
   for(const who of ['owner','administrator','maintainer','developer']){
    const result=await renamed(who,shared,'work','role-'+who);
    assert.equal(result.value.repository.refs[ref('role-'+who)],mainOid);assert.equal(result.value.outcome.operationId,result.data.operationId);
    await renamed(who,shared,'role-'+who,'work');
   }
   for(const who of ['reviewer','readonly','outside']){
    const data=await action('owner',shared,'renameBranch','work',{newRef:ref('denied-'+who)});
    await unchanged(who,data,403,'ACCESS_DENIED');
   }
   const formerId=await seedRepository('former','Former custodian fixture');
   const before=await snapshot('former',formerId);
   await native.collaborate(users.former,{action:'accessAdopt',repositoryId:formerId,revision:before.revision,accessRevision:0,orgId,confirmation:before.name},()=>true);
   await orgEdit('owner','remove_member',{subjectId:users.former.ownerId});
   const data=await action('owner',formerId,'renameBranch','work',{newRef:ref('custodian-denied')});
   await unchanged('former',data,403,'ACCESS_DENIED');
   const legacy=createNativeGitStore({pool,verifyLiveSession:verify});
   await assert.rejects(()=>legacy.get(users.former,formerId),{code:'ACCESS_DENIED'});
  });

  let deletedReceipt;
  await check('native rename, merged deletion, durable private outcome, advanced-main exact-tip restore and fresh Git clone',async()=>{
   const oldRead=await broker.issue(users.owner,personal,'read');
   const renamedResult=await renamed('owner',personal,'work','renamed-work');
   const expected={...refs};delete expected[ref('work')];expected[ref('renamed-work')]=mainOid;
   assert.deepEqual(renamedResult.value.repository.refs,expected);
   await assert.rejects(()=>git(work,['ls-remote','--heads',gitOrigin+'/git/'+personal+'.git'],oldRead));
   const deletion=await deleted('owner',personal,'merged-ff');deletedReceipt=deletion.value.receipt;
   assert.equal(deletedReceipt.ref,ref('merged-ff'));assert.equal(deletedReceipt.oid,ffOid);
   assert.equal(deletion.value.outcome.receiptId,deletedReceipt.receiptId);
   const persisted=await outcome('owner',personal,deletion.data.operationId);
   assert.equal(persisted.outcome.kind,'delete');assert.equal(persisted.outcome.oid,ffOid);
   const afterReload=await state('owner',personal);
   assert.ok(afterReload.receipts.some(r=>r.receiptId===deletedReceipt.receiptId));
   await unchanged('owner',deletion.data,409,'CONFLICT');
   await mergeReview('owner','owner',personal,'unmerged');
   assert.equal((await snapshot('owner',personal)).refs[mainRef],unmergedOid);
   const restoration=await restored('owner',personal,deletedReceipt);
   assert.equal(restoration.value.repository.refs[ref('merged-ff')],ffOid);
   assert.notEqual(restoration.value.repository.refs[ref('merged-ff')],restoration.value.repository.refs[mainRef]);
   const restoredState=await state('owner',personal),record=restoredState.receipts.find(r=>r.receiptId===deletedReceipt.receiptId);
   assert.equal(record.restoredRevision,restoration.value.repository.revision);assert.ok(record.restoredAt);
   const folder=await cloneAndInspect('owner',personal,'personal');
   await assert.rejects(()=>git(folder,['show-ref','--verify','refs/remotes/origin/work']));
   assert.equal((await git(folder,['rev-parse','refs/remotes/origin/renamed-work'])).toString().trim(),mainOid);
   assert.equal((await git(folder,['rev-parse','refs/remotes/origin/merged-ff'])).toString().trim(),ffOid);
   assert.deepEqual(await git(folder,['show',mainOid+':binary.bin']),binary);
   assert.match((await git(folder,['ls-tree',mainOid,'run.sh'])).toString(),/^100755 blob /);
   for(const oid of [baseOid,ffOid,sideOid,mainOid,unmergedOid])await git(folder,['cat-file','-e',oid+'^{commit}']);
   assert.equal((await git(folder,['rev-list','--parents','-n','1',mainOid])).toString().trim().split(' ').length,3);
  });

  await check('immutable closed/merged review history survives cleanup; receipts cannot be replayed or superseded',async()=>{
   const list=await post('owner',{action:'pulls',repositoryId:personal},200,'/api/native-git');
   const merged=list.pulls.find(p=>p.sourceRef===ref('unmerged')&&p.status==='merged');assert.ok(merged);
   const before=await post('owner',{action:'pullDetail',repositoryId:personal,pullId:merged.pullId},200,'/api/native-git');
   const first=await deleted('owner',personal,'unmerged');
   const after=await post('owner',{action:'pullDetail',repositoryId:personal,pullId:merged.pullId},200,'/api/native-git');
   for(const field of ['pullId','number','title','authorId','sourceRef','sourceOid','targetOid','status','mergedOid'])assert.deepEqual(after.pull[field],before.pull[field]);
   await restored('owner',personal,first.value.receipt);
   const second=await deleted('owner',personal,'unmerged');
   const old=await action('owner',personal,'restoreBranch',null,{receiptId:first.value.receipt.receiptId,confirmation:'unmerged'});
   await unchanged('owner',old,409,'BRANCH_RECEIPT_INVALID');
   await createBranch('owner',personal,'unmerged');
   const reused=await action('owner',personal,'restoreBranch',null,{receiptId:second.value.receipt.receiptId,confirmation:'unmerged'});
   await unchanged('owner',reused,409,['BRANCH_NAME_TAKEN','BRANCH_RECEIPT_INVALID']);
   await renamed('owner',personal,'unmerged','reused-moved');
   const movedAway=await action('owner',personal,'restoreBranch',null,{receiptId:second.value.receipt.receiptId,confirmation:'unmerged'});
   await unchanged('owner',movedAway,409,'BRANCH_RECEIPT_INVALID');
   assert.equal((await state('owner',personal)).receipts.find(r=>r.receiptId===second.value.receipt.receiptId).invalidated,true);
  });

  await check('strict shapes, current revision/OID, names, protections, confirmations and unmerged-history rejection preserve all state',async()=>{
   const good=await action('owner',shared,'renameBranch','work',{newRef:ref('safe-name')});
   for(const data of [{...good,ownerId:users.outside.ownerId},{...good,role:'owner'},{...good,force:true},
    {...good,newRef:ref('../escape')},{...good,newRef:'refs/tags/nope'},{...good,newRef:ref('bad.lock')},
    {...good,operationId:'not-a-uuid'},{...good,revision:0}]){
    await unchanged('owner',data,400,'INVALID_ARGUMENTS');
   }
   await unchanged('owner',{...good,revision:good.revision-1},409,'CONFLICT');
   await unchanged('owner',{...good,oid:'a'.repeat(40)},409,'CONFLICT');
   for(const [name,target]of [['main','main-renamed'],['release','release-renamed'],['work','reserved-name']]){
    const data=await action('owner',shared,'renameBranch',name,{newRef:ref(target)});
    await unchanged('owner',data,409,'BRANCH_PROTECTED');
   }
   await unchanged('owner',await action('owner',shared,'renameBranch','work',{newRef:ref('spare')}),409,'BRANCH_NAME_TAKEN');
   await unchanged('owner',await action('owner',shared,'renameBranch','work',{newRef:ref('spare/child')}),409,'BRANCH_NAME_TAKEN');
   await unchanged('owner',await action('owner',shared,'deleteBranch','unmerged',{confirmation:'unmerged'}),409,'BRANCH_UNMERGED');
   await unchanged('owner',await action('owner',shared,'deleteBranch','spare',{confirmation:'wrong-branch'}),400,'INVALID_ARGUMENTS');
   const forged=await action('owner',personal,'restoreBranch',null,{receiptId:uuid(),confirmation:'merged-ff'});
   await unchanged('owner',forged,409,'BRANCH_RECEIPT_INVALID');
   const stateBefore=await fingerprint();
   const denied=await http('/api/native-draft',{method:'POST',headers:headers('owner',{origin:'https://attacker.invalid'}),body:JSON.stringify(good)});
   assert.equal(denied.status,403);assert.equal(await fingerprint(),stateBefore);
   const bearer=await http('/api/native-draft',{method:'POST',headers:headers('owner',{authorization:'Bearer synthetic'}),body:JSON.stringify(good)});
   assert.equal(bearer.status,403);assert.equal(await fingerprint(),stateBefore);
  });

  await check('actor-private drafts block rename/delete without content, actor or draft-ID disclosure',async()=>{
   const opened=await openDraft('developer',shared,'work');
   const secret='Retained synthetic private draft '+uuid();
   const saved=await post('developer',{action:'save',draftId:opened.draft.draftId,revision:opened.draft.revision,
    changes:[{id:uuid(),kind:'create',path:'private-branch-draft.txt',target:null,content:secret}]});
   for(const data of [
    await action('owner',shared,'renameBranch','work',{newRef:ref('draft-blocked')}),
    await action('owner',shared,'deleteBranch','work',{confirmation:'work'})
   ]){
    const reply=await unchanged('owner',data,409,'BRANCH_DRAFT_BLOCKED'),text=JSON.stringify(reply);
    for(const privateValue of [secret,opened.draft.draftId,users.developer.ownerId])assert.equal(text.includes(privateValue),false);
   }
   assert.equal((await post('developer',{action:'get',draftId:opened.draft.draftId})).draft.changes[0].content,secret);
   await discard('developer',saved.draft);
   const empty=await openDraft('owner',shared,'work');
   await unchanged('owner',await action('owner',shared,'deleteBranch','work',{confirmation:'work'}),409,'BRANCH_DRAFT_BLOCKED');
   await discard('owner',empty.draft);
  });

  await check('open and approved reviews block source rename; close is explicit and preserves history',async()=>{
   const opened=await pullOpen('owner',shared,'unmerged');
   await unchanged('owner',await action('owner',shared,'renameBranch','unmerged',{newRef:ref('review-blocked')}),409,'BRANCH_REVIEW_BLOCKED');
   const detail=await post('reviewer',{action:'pullDetail',repositoryId:shared,pullId:opened.pullId},200,'/api/native-git');
   await post('reviewer',{action:'pullApprove',repositoryId:shared,pullId:opened.pullId,sourceOid:detail.pull.sourceOid,targetOid:detail.pull.targetOid},200,'/api/native-git');
   await unchanged('owner',await action('owner',shared,'renameBranch','unmerged',{newRef:ref('review-blocked')}),409,'BRANCH_REVIEW_BLOCKED');
   await pullClose('owner',shared,opened.pullId);
   await renamed('owner',shared,'unmerged','review-closed');
   const closed=await post('owner',{action:'pullDetail',repositoryId:shared,pullId:opened.pullId},200,'/api/native-git');
   assert.equal(closed.pull.status,'closed');assert.equal(closed.pull.sourceRef,ref('unmerged'));assert.equal(closed.pull.sourceOid,unmergedOid);
  });

  await check('receipts and outcome queries remain actor-private after shared deletion and role changes',async()=>{
   const removed=await deleted('developer',shared,'merged-ff');
   const own=await outcome('developer',shared,removed.data.operationId);assert.equal(own.outcome.receiptId,removed.value.receipt.receiptId);
   assert.equal((await outcome('owner',shared,removed.data.operationId)).outcome,null);
   assert.equal((await state('owner',shared)).receipts.some(r=>r.receiptId===removed.value.receipt.receiptId),false);
   const managerView=await native.collaborate(users.administrator,{action:'accessView',repositoryId:shared},()=>true);
   assert.ok(managerView.audit.some(event=>event.action==='deleteBranch'),'Authorized manager retains canonical change evidence');
   const managerJson=JSON.stringify(managerView);
   assert.equal(managerJson.includes(removed.data.operationId),false,'Private operation ID leaked through manager audit');
   assert.equal(managerJson.includes(removed.value.receipt.receiptId),false,'Private recovery receipt leaked through manager audit');
   await unchanged('owner',await action('owner',shared,'restoreBranch',null,{receiptId:removed.value.receipt.receiptId,confirmation:'merged-ff'}),409,'BRANCH_RECEIPT_INVALID');
   await acl('owner',shared,'accessRevoke',{kind:'subject',target:users.developer.ownerId});
   await post('developer',{action:'branchState',repositoryId:shared},403);
   await acl('owner',shared,'accessGrant',{kind:'subject',target:users.developer.ownerId,role:'developer'});
   await restored('developer',shared,removed.value.receipt);
  });

  await check('concurrent rename requests publish exactly one canonical state and one operation receipt',async()=>{
   const first=await action('owner',races,'renameBranch','work',{newRef:ref('race-left')});
   const second={...first,newRef:ref('race-right'),operationId:uuid()};
   const before=await snapshot('owner',races);
   const results=await Promise.all([invoke(product,'owner',first),invoke(product,'owner',second)]);
   assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
   assert.equal(results.find(r=>r.status===409).body.error,'CONFLICT');
   const after=await snapshot('owner',races);assert.equal(after.revision,before.revision+1);assert.equal(Object.hasOwn(after.refs,ref('work')),false);
   assert.equal([ref('race-left'),ref('race-right')].filter(name=>Object.hasOwn(after.refs,name)).length,1);
   const receipts=await Promise.all([outcome('owner',races,first.operationId),outcome('owner',races,second.operationId)]);
   assert.equal(receipts.filter(r=>r.outcome!==null).length,1);
  });


  await check('concurrent exact-request retries have one revision/charge; different payload reuse cannot mutate again',async()=>{
   const data=await action('owner',races,'renameBranch','merged-diverged',{newRef:ref('same-operation')});
   const before=await snapshot('owner',races);
   const countBefore=Number((await admin.query('select count(*) as n from studio_git_branch_private.operations')).rows[0].n);
   const replies=await Promise.all([invoke(product,'owner',data),invoke(product,'owner',data)]);
   assert.deepEqual(replies.map(r=>r.status).sort(),[200,409]);
   assert.equal(replies.find(r=>r.status===409).body.error,'CONFLICT');
   const current=await snapshot('owner',races);
   assert.equal(current.revision,before.revision+1);
   assert.equal(Number((await admin.query('select count(*) as n from studio_git_branch_private.operations')).rows[0].n),countBefore+1);
   const original=await outcome('owner',races,data.operationId);
   assert.equal(original.outcome.newRef,ref('same-operation'));assert.equal(original.outcome.revision,current.revision);
   await unchanged('owner',{...data,revision:current.revision,ref:ref('same-operation'),oid:sideOid,newRef:ref('different-payload')},409,'CONFLICT');
   await unchanged('owner',{action:'deleteBranch',repositoryId:races,revision:current.revision,ref:ref('same-operation'),oid:sideOid,confirmation:'same-operation',operationId:data.operationId},409,'CONFLICT');
   await unchanged('owner',{...data,newRef:ref('../invalid')},400,'INVALID_ARGUMENTS');
  });

  async function finalRace(data,other,expectedStatus,expectedCodes,who='owner'){
   const barrier=publicationBarrier(),pending=invoke(barrier.target,who,data);let afterOther,extra;
   try{
    await barrier.entered();extra=await other();afterOther=await fingerprint();
   }finally{barrier.release();}
   const result=await pending;
   assert.ok(expectedStatus.includes(result.status),'Race '+data.action+' returned HTTP '+result.status);
   assert.ok(expectedCodes.includes(result.body.error),'Race '+data.action+' returned '+result.body.error);
   assert.equal(await fingerprint(),afterOther,'Failed final publication changed intended concurrent result');
   return extra;
  }

  await check('a draft opened and saved after native preparation blocks publication without loss',async()=>{
   const data=await action('owner',races,'renameBranch','spare',{newRef:ref('draft-race')});
   const saved=await finalRace(data,async()=>{
    const opened=await openDraft('developer',races,'spare');
    return post('developer',{action:'save',draftId:opened.draft.draftId,revision:opened.draft.revision,
     changes:[{id:uuid(),kind:'create',path:'concurrent.txt',target:null,content:'Saved while branch candidate was waiting\n'}]});
   },[409],['BRANCH_DRAFT_BLOCKED']);
   const retained=await post('developer',{action:'get',draftId:saved.draft.draftId});
   assert.equal(retained.draft.changes[0].content,'Saved while branch candidate was waiting\n');
   await discard('developer',retained.draft);
  });

  await check('actual draft publication between branch preparation and CAS retains the winning commit',async()=>{
   const data=await action('owner',races,'renameBranch','spare',{newRef:ref('commit-race')});
   const committed=await finalRace(data,async()=>{
    const opened=await openDraft('developer',races,'spare'),changeId=uuid();
    const saved=await post('developer',{action:'save',draftId:opened.draft.draftId,revision:opened.draft.revision,
     changes:[{id:changeId,kind:'create',path:'concurrent-commit.txt',target:null,content:'Canonical winner\n'}]});
    const staged=await post('developer',{action:'stage',draftId:saved.draft.draftId,revision:saved.draft.revision,changeId,staged:true});
    return post('developer',{action:'commit',draftId:staged.draft.draftId,revision:staged.draft.revision,message:'Concurrent canonical winner'});
   },[409],['CONFLICT','BRANCH_DRAFT_BLOCKED']);
   assert.equal((await snapshot('owner',races)).refs[ref('spare')],committed.committedOid);
   await discard('developer',committed.draft);
  });

  await check('a review opened after preparation blocks source rename at final SQL',async()=>{
   const data=await action('owner',races,'renameBranch','unmerged',{newRef:ref('review-race')});
   const opened=await finalRace(data,()=>pullOpen('owner',races,'unmerged'),[409],['BRANCH_REVIEW_BLOCKED']);
   const retained=await post('owner',{action:'pullDetail',repositoryId:races,pullId:opened.pullId},200,'/api/native-git');
   assert.equal(retained.pull.status,'open');assert.equal(retained.pull.sourceRef,ref('unmerged'));
   await pullClose('owner',races,opened.pullId);
  });

  await check('current protection, membership and archive changes cannot be bypassed by a prepared candidate',async()=>{
   await finalRace(await action('owner',races,'renameBranch','spare',{newRef:ref('protection-race')}),
    ()=>acl('owner',races,'accessSettings',{requiredApprovals:1,protectedRefs:[mainRef,ref('release'),ref('reserved-name'),ref('spare')]}),
    [409],['CONFLICT','BRANCH_PROTECTED']);
   await acl('owner',races,'accessSettings',{requiredApprovals:1,protectedRefs:[mainRef,ref('release'),ref('reserved-name')]});
   await finalRace(await action('developer',races,'renameBranch','spare',{newRef:ref('membership-race')}),
    ()=>orgEdit('owner','remove_member',{subjectId:users.developer.ownerId}),[403],['ACCESS_DENIED'],'developer');
   const invitation=await orgEdit('owner','invite',{recipient:users.developer.ownerId,role:'developer',hours:1});
   await org.run(users.developer,{action:'accept',token:invitation.token});
   await post('developer',{action:'branchState',repositoryId:races},403);
   for(const id of [shared,races,browserId])await acl('owner',id,'accessGrant',{kind:'subject',target:users.developer.ownerId,role:'developer'});
   await finalRace(await action('owner',races,'renameBranch','spare',{newRef:ref('archive-race')}),async()=>{
    const repository=await snapshot('owner',races);
    return post('owner',{action:'repositoryArchive',repositoryId:races,revision:repository.revision},200,'/api/native-git');
   },[403,409],['ARCHIVED','CONFLICT']);
   const archived=await snapshot('owner',races);assert.equal(archived.archived,true);
   await unchanged('owner',await action('owner',races,'renameBranch','spare',{newRef:ref('archived-denied')}),403,'ARCHIVED');
   await post('owner',{action:'repositoryUnarchive',repositoryId:races,revision:archived.revision},200,'/api/native-git');
  });

  await check('an approved real main merge wins against a stale prepared deletion',async()=>{
   const data=await action('owner',races,'deleteBranch','merged-ff',{confirmation:'merged-ff'});
   await finalRace(data,()=>mergeReview('owner','reviewer',races,'unmerged'),[409],['CONFLICT']);
   const repository=await snapshot('owner',races);
   assert.equal(repository.refs[mainRef],unmergedOid);assert.equal(repository.refs[ref('merged-ff')],ffOid);
   assert.equal((await outcome('owner',races,data.operationId)).outcome,null);
  });

  await check('final Account proof denial rolls back real bundle, every table/counter and lifecycle receipt',async()=>{
   let published=false;
   const wrapped={options:pool.options,async connect(){
    const c=await pool.connect(),query=c.query.bind(c);
    return {connection:c.connection,ssl:c.ssl,connectionParameters:c.connectionParameters,release:value=>c.release(value),
     async query(...args){
      const result=await query(...args);
      if(typeof args[0]==='string'&&args[0].startsWith('select studio_git_branch_private.publish('))published=true;
      return result;
     }};
   }};
   const target=productWith(wrapped,async(c,identity)=>(await verify(c,identity))&&!published);
   const data=await action('owner',races,'renameBranch','spare',{newRef:ref('proof-denied')});
   const before=await fingerprint(),result=await invoke(target,'owner',data);
   assert.equal(published,true,'Actual SQL publication must be reached before rejecting final proof');
   assert.equal(result.status,403);assert.equal(result.body.error,'ACCESS_DENIED');assert.equal(await fingerprint(),before);
   assert.equal((await outcome('owner',races,data.operationId)).outcome,null);
  });

  await check('independent native expected-old and mergedness checks reject forged preparation without SQL mutation',async()=>{
   const branchStore=createNativeGitBranchStore({pool,verifyLiveSession:verify});
   const data=await action('owner',shared,'renameBranch','spare',{newRef:ref('native-checked')});
   const prepared=await branchStore.prepare(users.owner,data,()=>true),before=await fingerprint();
   assert.equal(prepared.intent.kind,'rename');assert.equal(prepared.intent.ref,ref('spare'));
   await assert.rejects(async()=>nativeGitBranchLifecycle(prepared,{...prepared.intent,oid:'a'.repeat(40)}),{code:'CONFLICT'});
   const unmerged=await snapshot('owner',shared);
   await assert.rejects(async()=>nativeGitBranchLifecycle(unmerged,{kind:'delete',ref:ref('review-closed'),oid:unmerged.refs[ref('review-closed')],newRef:null,mainOid:unmerged.refs[mainRef]}),{code:'BRANCH_UNMERGED'});
   assert.equal(await fingerprint(),before);
  });

  const journalStats=async()=>(await admin.query("select (select count(*)::int from studio_git_branch_private.operations) as count,(select to_jsonb(b) from studio_git_branch_private.budget b where singleton) as budget")).rows[0];
  const browserResult=await branchBrowserAcceptance({http,users,active,repositoryId:browserId,post,snapshot,state,action,renamed,deleted,restored,openDraft,discard,headers,pullOpen,pullClose,mergeReview,journalStats});
  evidence.push(...browserResult.scenarios.map(name=>'browser: '+name));
  const browserClone=await cloneAndInspect('owner',browserId,'browser');
  for(const [name,oid]of Object.entries(browserResult.expectedRefs)){
   assert.equal((await git(browserClone,['rev-parse','refs/remotes/origin/'+name])).toString().trim(),oid);
  }
  for(const name of browserResult.absentRefs)await assert.rejects(()=>git(browserClone,['show-ref','--verify','refs/remotes/origin/'+name]));
  assert.deepEqual(await git(browserClone,['show',mainOid+':binary.bin']),binary);
  console.log('PASS canonical branch: real HTTPS Git clone confirms all browser-produced ref changes and retained binary objects');

  const capacityId=await seedRepository('owner','Branch capacity fixture');
  await check('the actual 16-ref boundary allows rename but rejects a seventeenth restored ref without data loss',async()=>{
   for(let n=0;n<9;n++)await createBranch('owner',capacityId,'full-'+n);
   assert.equal(Object.keys((await snapshot('owner',capacityId)).refs).length,16);
   const renamedFull=await renamed('owner',capacityId,'work','full-work');
   assert.equal(Object.keys(renamedFull.value.repository.refs).length,16);
   assert.equal(renamedFull.value.repository.refs[ref('full-work')],mainOid);
   const removed=await deleted('owner',capacityId,'merged-ff');
   await createBranch('owner',capacityId,'full-replacement');
   await unchanged('owner',await action('owner',capacityId,'restoreBranch',null,{
    receiptId:removed.value.receipt.receiptId,confirmation:'merged-ff'}),413,'CAPACITY');
   assert.equal((await state('owner',capacityId)).receipts.find(r=>r.receiptId===removed.value.receipt.receiptId).invalidated,false);
   await deleted('owner',capacityId,'full-work');
   const restoredFull=await restored('owner',capacityId,removed.value.receipt);
   assert.equal(Object.keys(restoredFull.value.repository.refs).length,16);
   assert.equal(restoredFull.value.repository.refs[ref('merged-ff')],ffOid);
   const heads=(await git(work,['ls-remote','--heads',gitOrigin+'/git/'+capacityId+'.git'],await broker.issue(users.owner,capacityId,'read'))).toString().trim().split('\n');
   assert.equal(heads.length,16);
  });

  await check('revision128 and lifecycle journal event/byte limits fail closed with real SQL publication and rollback',async()=>{
   // Boundary injection is restricted to this disposable database and explicitly
   // reported. Actual native candidates, SQL transactions and counters are used;
   // this does not manufacture 126 unrelated Git revisions or 512 fake events.
   await admin.query('update studio_git_private.repositories set revision=127 where repository_id=$1',[capacityId]);
   const before=await journalStats();
   const last=await renamed('owner',capacityId,'full-0','revision-boundary');
   assert.equal(last.value.repository.revision,128);assert.equal((await journalStats()).count,before.count+1);
   await unchanged('owner',await action('owner',capacityId,'renameBranch','revision-boundary',{newRef:ref('past-limit')}),413,'CAPACITY');
   assert.equal((await state('owner',capacityId)).repository.revision,128);

   const saved=await journalStats();
   assert.equal(saved.budget.events,saved.count);
   const left=await action('owner',personal,'renameBranch','spare',{newRef:ref('journal-left')});
   const right=await action('owner',races,'renameBranch','same-operation',{newRef:ref('journal-right')});
   const leftBefore=await snapshot('owner',personal),rightBefore=await snapshot('owner',races);
   await admin.query('update studio_git_branch_private.budget set events=511 where singleton');
   try{
    const replies=await Promise.all([invoke(product,'owner',left),invoke(product,'owner',right)]);
    assert.deepEqual(replies.map(r=>r.status).sort(),[200,413]);
    assert.equal(replies.find(r=>r.status===413).body.error,'CAPACITY');
    assert.equal((await journalStats()).count,saved.count+1);
    assert.equal((await journalStats()).budget.events,512);
    const leftAfter=await snapshot('owner',personal),rightAfter=await snapshot('owner',races);
    assert.equal(leftAfter.revision-leftBefore.revision+rightAfter.revision-rightBefore.revision,1);
    const operations=await Promise.all([outcome('owner',personal,left.operationId),outcome('owner',races,right.operationId)]);
    assert.equal(operations.filter(r=>r.outcome!==null).length,1);
   }finally{
    await admin.query('update studio_git_branch_private.budget set events=(select count(*) from studio_git_branch_private.operations),bytes=(select coalesce(sum(bytes),0) from studio_git_branch_private.operations) where singleton');
   }
   const actual=await journalStats();
   const data=await action('owner',shared,'renameBranch','work',{newRef:ref('byte-overflow')});
   await admin.query('update studio_git_branch_private.budget set bytes=1048576 where singleton');
   try{await unchanged('owner',data,413,'CAPACITY');}
   finally{await admin.query('update studio_git_branch_private.budget set bytes=$1 where singleton',[actual.budget.bytes]);}
   assert.deepEqual(await journalStats(),actual);
  });

  await check('direct SQL, FORCE RLS, function rights and column-privilege drift cannot expose actor-private branch history',async()=>{
   const connection=await pool.connect();
   try{
    await connection.query('set role studio_git_runtime');
    await assert.rejects(()=>connection.query('select * from studio_git_branch_private.operations'),{code:'42501'});
    await assert.rejects(()=>connection.query('update studio_git_branch_private.budget set events=0'),{code:'42501'});
    await assert.rejects(()=>connection.query("select studio_git_branch_private.context('{}'::jsonb)"),{code:'42501'});
   }finally{connection.release(true);}
   for(const [bad,repair]of [
    ['alter table studio_git_branch_private.operations no force row level security','alter table studio_git_branch_private.operations force row level security'],
    ['grant select(actor) on studio_git_branch_private.operations to studio_git_runtime','revoke select(actor) on studio_git_branch_private.operations from studio_git_runtime'],
    ['grant select(id) on studio_git_branch_private.operations to studio_git_runtime_backend','revoke select(id) on studio_git_branch_private.operations from studio_git_runtime_backend'],
    ['grant execute on function studio_git_branch_private.context(jsonb) to studio_git_runtime','revoke execute on function studio_git_branch_private.context(jsonb) from studio_git_runtime'],
    ['grant execute on function studio_git_branch_private.command(text,jsonb) to public','revoke execute on function studio_git_branch_private.command(text,jsonb) from public'],
    ['revoke execute on function studio_git_branch_private.publish(jsonb,text,text,bytea,jsonb) from studio_git_runtime','grant execute on function studio_git_branch_private.publish(jsonb,text,text,bytea,jsonb) to studio_git_runtime'],
    ['alter function studio_git_branch_private.publish(jsonb,text,text,bytea,jsonb) security invoker','alter function studio_git_branch_private.publish(jsonb,text,text,bytea,jsonb) security definer'],
    ['alter table studio_git_draft_private.drafts no force row level security','alter table studio_git_draft_private.drafts force row level security']
   ]){
    const before=await fingerprint();await admin.query(bad);
    try{
     await post('owner',{action:'branchState',repositoryId:personal},403);
     await post('owner',{action:'repositories'},403);
     assert.equal(await fingerprint(),before);
    }finally{await admin.query(repair);}
   }
   assert.ok((await state('owner',personal)).receipts.length>0,'Repaired catalog restores only authorized access');
   assert.equal((await post('owner',{action:'repositories'})).branchLifecycle.enabled,true);
   const oldMfa=users.owner.mfaAt,before=await fingerprint();
   users.owner.mfaAt=Date.now()-300001;
   try{await post('owner',{action:'branchState',repositoryId:personal},401);}
   finally{users.owner.mfaAt=oldMfa;}
   assert.equal(await fingerprint(),before);
  });

  await check('stopping the composed backend rejects new admissions and retains every canonical/private record',async()=>{
   const before=await fingerprint();
   for(const instance of products){
    assert.equal(instance.activeRequests,0);assert.equal(instance.pendingHostWork,0);
    instance.stop();
    assert.equal((await instance.fetch(requestFor('owner','/api/native-draft',{action:'branchState',repositoryId:personal}))).status,503);
    assert.equal(instance.activeRequests,0);assert.equal(instance.pendingHostWork,0);
   }
   assert.equal(await fingerprint(),before);
  });
  const journal=await journalStats();
  assert.equal(journal.budget.events,journal.count);
  assert.equal(journal.budget.bytes,Number((await admin.query('select coalesce(sum(bytes),0) as n from studio_git_branch_private.operations')).rows[0].n));
  console.log('CANONICAL_BRANCH_ACCEPTANCE_RESULT '+JSON.stringify({
   scenarios:evidence.length,checks:evidence,httpsRequests:requests,journalEvents:journal.count,
   journalBytes:journal.budget.bytes,refLimit:16,revisionLimit:128,boundaryInjection:'disposable revision127/journal511/full bytes',
   account:'synthetic current MFA identities',database:'disposable PostgreSQL17 over verified TLS',git:'actual HTTPS clone/ref/fsck',
   externalNetwork:false,productionEnabled:false
  }));
  return {scenarios:evidence.length,httpsRequests:requests,journalEvents:journal.count};
 }finally{
  for(const instance of products)instance.stop();
  for(const user of Object.values(users))active.delete(user.sessionId);
  agent.destroy();
  if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
  await rm(work,{recursive:true,force:true});
 }
}
