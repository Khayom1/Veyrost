// Synthetic isolated acceptance only. No production migration or Account delivery.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {randomBytes,randomUUID,createHash} from 'node:crypto';
import {execFile} from 'node:child_process';
import {createServer,request as httpsRequest} from 'node:https';
import {inspectGitBundle} from '../studio/native-git-pack.mjs';
import {createStudioProductBackend} from '../studio/product-backend.mjs';
import {changeLinksBrowserAcceptance} from './studio-change-links-browser.mjs';

const origin='https://studio.veyrost.com',main='refs/heads/main';
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/,oid=/^[0-9a-f]{40}$/;
const waitBounded=(promise,label,ms=12000)=>{let timer;return Promise.race([promise,new Promise((_,reject)=>{
 timer=setTimeout(()=>reject(Error('Bounded acceptance wait: '+label)),ms);
})]).finally(()=>clearTimeout(timer));};
function run(args,{cwd,input,env}={}){
 return new Promise((resolve,reject)=>{
  const child=execFile('git',['-c','core.hooksPath=/dev/null','-c','gc.auto=0','-c','maintenance.auto=false',
   '-c','credential.helper=',...args],{cwd,encoding:'buffer',timeout:20000,maxBuffer:8*1024*1024,
   env:{PATH:process.env.PATH,GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null',GIT_TERMINAL_PROMPT:'0',
    GIT_AUTHOR_NAME:'Synthetic change links',GIT_AUTHOR_EMAIL:'fixture@example.invalid',
    GIT_COMMITTER_NAME:'Synthetic change links',GIT_COMMITTER_EMAIL:'fixture@example.invalid',...env}},
   (error,out)=>error?reject(Error('Synthetic Git command rejected: '+args[0])):resolve(out));
  child.stdin.on('error',()=>{});child.stdin.end(input);
 });
}
export async function changeLinksIntegration({admin,root,ca,sharedPool,nativePool,publicPool,issuer}){
 const scenarios=[],directory=await mkdtemp('/tmp/studio-change-links-');
 const check=name=>{scenarios.push(name);console.log('PASS change links '+name);};
 const users=Array.from({length:8},()=>({ownerId:randomUUID()})),tokens=[],sessions=new Map(),active=new Set();
 let sessionGenerations=0,requests=0,liveChecks=0,server,app,barrier=null,rejectAfterPublication=false,publishedForReject=false;
 const identity=(ownerId)=>({ownerId,sessionId:randomUUID(),mfaAt:Date.now(),expiresAt:Date.now()+240000,aal:'aal2',anonymous:false,revoked:false});
 function mintSessions(){
  for(let i=0;i<users.length;i++){Object.assign(users[i],identity(users[i].ownerId));tokens[i]=randomBytes(32).toString('base64url');
   sessions.set(tokens[i],{...users[i]});active.add(users[i].sessionId);}
  sessionGenerations++;
 }
 for(const user of users)await admin.query('insert into studio_identity_private.subjects(id,issuer) values($1,$2)',[user.ownerId,issuer]);
 mintSessions();
 const lookup=header=>sessions.get(/^__Host-studio-session=([A-Za-z0-9_-]{43})$/.exec(header||'')?.[1]);
 const gateway={
  revocation:Object.freeze({fixtureOnly:true}),
  verifyBrowserSession:async header=>{const user=lookup(header);return user&&active.has(user.sessionId)?user:null;},
  verifyLiveSession:async(connection,user)=>{
   liveChecks++;
   if(rejectAfterPublication&&publishedForReject)return false;
   return active.has(user.sessionId)&&(await connection.query("select current_setting('studio_repo.owner_id',true)=$1 bound",[user.ownerId])).rows[0].bound===true;
  },
  auth:async()=>new Response(null,{status:404})
 };
 const wrappedNative={
  options:nativePool.options,
  async connect(){
   const connection=await nativePool.connect();
   return {get connectionParameters(){return connection.connectionParameters},get connection(){return connection.connection},
    release:value=>connection.release(value),async query(text,values){
    const source=typeof text==='string'?text:text.text;
    if(barrier&&!barrier.used&&source.startsWith(barrier.prefix)){
     const current=barrier;current.used=true;current.enter();await current.hold;
    }
    const result=await connection.query(text,values);
    if(rejectAfterPublication&&source.startsWith('select studio_change_links_private.publish('))publishedForReject=true;
    return result;
   }};
  }
 };
 const allApps=[];
 try{
  server=createServer({key:readFileSync(root+'/data/server.key'),cert:ca},async(req,res)=>{
   try{
    requests++;const chunks=[];let bytes=0;
    for await(const chunk of req){bytes+=chunk.length;if(bytes>4*1024*1024+8192){res.writeHead(413).end();return;}chunks.push(chunk);}
    const isGit=req.url.startsWith('/git/'),url=(isGit?gitOrigin:origin)+req.url;
    const response=await (isGit?app.gitFetch:app.fetch)(new Request(url,{method:req.method,headers:req.headers,
     ...(['GET','HEAD'].includes(req.method)?{}:{body:Buffer.concat(chunks)})}));
    res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
   }catch{res.writeHead(503).end();}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const gitOrigin='https://127.0.0.1:'+server.address().port;
  const options={enabled:true,isolatedGit:true,gitImport:true,gitBranches:true,changeLinks:true,gitOrigin,
   collaborationPool:sharedPool,nativePool:wrappedNative,publicGitPool:publicPool,gateway,admit:async()=>true,gitAdmit:async()=>true};
  app=createStudioProductBackend(options);allApps.push(app);
  async function wire(path,{method='POST',headers={},body}={}){
   return waitBounded(new Promise((resolve,reject)=>{
    const req=httpsRequest(gitOrigin+path,{method,headers,ca,servername:'localhost',rejectUnauthorized:true},res=>{
     const chunks=[];let length=0;res.on('data',part=>{length+=part.length;if(length>8*1024*1024){req.destroy(Error('Oversized synthetic response'));return;}chunks.push(part);});
     res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,bytes:Buffer.concat(chunks)}));
    });req.on('error',reject);req.end(body);
   }),'HTTPS '+path,20000);
  }
  const raw=(i,path,data,extra={})=>wire(path,{headers:{origin,'content-type':'application/json',
   cookie:'__Host-studio-session='+tokens[i],...(path==='/api/change-links'&&data.action!=='capability'?{'X-VEYROST-Subject':users[i].ownerId}:{}),...extra},body:Buffer.from(JSON.stringify(data))});
  async function rotateFixtureSessions(phase){
   assert.equal(barrier,null);assert.equal(app.activeRequests,0);assert.equal(app.pendingHostWork,0);
   const oldTokens=[...tokens];active.clear();mintSessions();
   for(const token of oldTokens){
    const denied=await wire('/api/change-links',{headers:{origin,'content-type':'application/json',
     cookie:'__Host-studio-session='+token},body:Buffer.from('{"action":"capability"}')});
    assert.equal(denied.status,401);
   }
   console.log('FIXTURE_SESSION_PHASE '+phase+' generation='+sessionGenerations+' lifetimeMs=240000 oldSessionsRevoked='+oldTokens.length);
  }
  async function api(i,path,data,status=200){
   const response=await raw(i,path,data);let value;
   try{value=JSON.parse(response.bytes.toString('utf8'));}catch{value=null;}
   assert.equal(response.status,status,path+' '+data.action+' '+(value?.error||''));
   if(path==='/api/change-links'){
    assert.match(response.headers['cache-control'],/private.*no-store/);
    assert.equal(response.headers['referrer-policy'],'no-referrer');
    assert.ok(response.bytes.length<=65536);
    if(status===200)assert.equal(value.subjectId,users[i].ownerId);
   }
   return value;
  }
  const org=(i,data,status)=>api(i,'/api/collaboration',data,status);
  const native=(i,data,status)=>api(i,'/api/native-git',data,status);
  const projects=(i,data,status)=>api(i,'/api/projects',data,status);
  const branch=(i,data,status)=>api(i,'/api/native-draft',data,status);
  const links=(i,data,status)=>api(i,'/api/change-links',data,status);
  const repo=async(id,i=0)=>(await native(i,{action:'list'})).repositories.find(value=>value.repositoryId===id);
  const orgEdit=async(i,id,action,data={})=>org(i,{action,orgId:id,revision:(await org(i,{action:'get',orgId:id})).organization.revision,...data});
  const alpha=(await org(0,{action:'create',slug:'change-links-alpha',name:'Change links Alpha',description:'Synthetic current-authority acceptance'})).orgId;
  const beta=(await org(6,{action:'create',slug:'change-links-beta',name:'Change links Beta',description:'Distinct organization'})).orgId;
  async function invite(i,role){
   const invitation=await orgEdit(0,alpha,'invite',{recipient:users[i].ownerId,role,hours:1});
   await org(i,{action:'accept',token:invitation.token});
  }
  for(const [i,role] of [[1,'administrator'],[2,'administrator'],[3,'developer'],[4,'reviewer'],[5,'readonly']])await invite(i,role);
  const team=(await orgEdit(0,alpha,'create_team',{slug:'change-links-developers',name:'Change links developers'})).teamId;
  await orgEdit(0,alpha,'team_member',{teamId:team,subjectId:users[3].ownerId,role:'developer'});
  const projectId=(await projects(0,{action:'create',orgId:alpha,name:'Linked delivery project',description:'Synthetic private issue data'})).projectId;
  const foreignProjectId=(await projects(6,{action:'create',orgId:beta,name:'Foreign private project',description:'Foreign issue sentinel'})).projectId;
  const projectView=async(i=0,id=projectId,o=alpha)=>(await projects(i,{action:'board',orgId:o,projectId:id,after:0,query:'',status:''})).project;
  async function createIssue(title,{i=0,id=projectId,o=alpha,status='active'}={}){
   const current=await projectView(i,id,o);
   return (await projects(i,{action:'create_issue',orgId:o,projectId:id,revision:current.revision,title,
    body:'Private body must never be cached in the link ledger',status,priority:'normal',assignee:null,milestoneId:null,labelIds:[]})).issueId;
  }
  const issueId=await createIssue('Trace the exact older commit'),secondIssueId=await createIssue('Independent target backlink'),
   browserIssueId=await createIssue('Browser change link journey'),quotaIssueId=await createIssue('Reserved removal quota'),
   foreignIssueId=await createIssue('Foreign hidden issue',{i:6,id:foreignProjectId,o:beta});
  async function scope(id=issueId,i=0,p=projectId,o=alpha){
   const view=await projects(i,{action:'issue',orgId:o,projectId:p,issueId:id,after:0});
   return {orgId:o,projectId:p,issueId:id,projectRevision:view.projectRevision,issueRevision:view.issue.revision};
  }
  const gitRoot=directory+'/source';await run(['init','--quiet','--initial-branch=main',gitRoot]);
  const commits=[];
  for(let number=1;number<=30;number++){
   await writeFile(gitRoot+'/history.txt','Synthetic committed revision '+number+'\n');
   await run(['add','history.txt'],{cwd:gitRoot});
   await run(['commit','--quiet','-m','Synthetic commit '+String(number).padStart(2,'0')],{cwd:gitRoot});
   commits.push((await run(['rev-parse','HEAD'],{cwd:gitRoot})).toString().trim());
  }
  const oldOid=commits[9],mainOid=commits[29],initialMain=commits[28];
  const treeOid=(await run(['rev-parse',mainOid+'^{tree}'],{cwd:gitRoot})).toString().trim();
  const blobOid=(await run(['rev-parse',mainOid+':history.txt'],{cwd:gitRoot})).toString().trim();
  const unreachable=(await run(['commit-tree',treeOid,'-p',commits[4],'-m','Unreachable synthetic commit'],{cwd:gitRoot})).toString().trim();
  await run(['update-ref',main,initialMain],{cwd:gitRoot});
  const refs={[main]:initialMain,'refs/heads/finish':mainOid,'refs/heads/older':oldOid,'refs/heads/older-two':commits[14]};
  for(const [ref,tip]of Object.entries(refs))await run(['update-ref',ref,tip],{cwd:gitRoot});
  const objectNames=await run(['cat-file','--batch-all-objects','--batch-check=%(objectname)'],{cwd:gitRoot});
  assert.ok(objectNames.toString().includes(unreachable));
  const pack=await run(['pack-objects','--stdout'],{cwd:gitRoot,input:objectNames});
  const bundle=Buffer.concat([Buffer.from('# v2 git bundle\n'+Object.entries(refs).map(([ref,tip])=>tip+' '+ref+'\n').join('')+'\n'),pack]);
  async function imported(i,name,bytes=bundle){
   async function call(data,content=Buffer.alloc(0)){
    const metadata=Buffer.from(JSON.stringify(data)),length=Buffer.alloc(4);length.writeUInt32BE(metadata.length);
    const response=await wire('/api/native-import',{headers:{origin,'content-type':'application/vnd.veyrost.git-import',
     cookie:'__Host-studio-session='+tokens[i]},body:Buffer.concat([length,metadata,content])});
    assert.equal(response.status,200,'actual private import '+data.action);return JSON.parse(response.bytes);
   }
   const inspected=await call({action:'inspect'},bytes);
   const result=await call({action:'create',requestId:randomUUID(),expectedSubject:users[i].ownerId,name,
    digest:inspected.candidate.digest,confirmation:'IMPORT PRIVATE '+name},bytes);
   return result.import.repositoryId;
  }
  const repositoryId=await imported(0,'Change link canonical history');
  let current=await repo(repositoryId);
  assert.deepEqual(current.refs,refs);
  const personalPull=(await native(0,{action:'pullOpen',repositoryId,revision:current.revision,sourceRef:'refs/heads/finish',title:'Original completed review'})).pullId;
  const comparison=(await native(0,{action:'pullCompare',repositoryId,pullId:personalPull})).comparison;
  await native(0,{action:'pullApprove',repositoryId,pullId:personalPull,sourceOid:comparison.sourceOid,targetOid:comparison.targetOid});
  await native(0,{action:'pullMerge',repositoryId,pullId:personalPull,revision:current.revision,sourceOid:comparison.sourceOid,targetOid:comparison.targetOid});
  current=await repo(repositoryId);assert.equal(current.refs[main],mainOid);
  async function adopt(i,id){
   const value=await repo(id,i);
   await native(i,{action:'accessAdopt',repositoryId:id,revision:value.revision,accessRevision:0,orgId:alpha,confirmation:value.name});
  }
  await adopt(0,repositoryId);
  async function grant(id,kind,target,role){
   const value=(await native(0,{action:'accessView',repositoryId:id})).access;
   await native(0,{action:'accessGrant',repositoryId:id,accessRevision:value.accessRevision,kind,target,role});
  }
  await grant(repositoryId,'team',team,'developer');
  await grant(repositoryId,'subject',users[4].ownerId,'reviewer');
  await grant(repositoryId,'subject',users[5].ownerId,'readonly');
  const repositories=[repositoryId];
  for(let number=1;number<17;number++){
   const custodian=number<6?0:number<12?1:2;
   const id=(await native(custodian,{action:'create',name:'Visible repository '+String(number).padStart(2,'0')})).repositoryId;
   await adopt(custodian,id);repositories.push(id);
  }
  const personalRepository=(await native(0,{action:'create',name:'Personal ineligible repository'})).repositoryId;
  const foreignRepository=(await native(6,{action:'create',name:'Foreign canonical repository'})).repositoryId;
  const foreignRepo=await repo(foreignRepository,6);
  await native(6,{action:'accessAdopt',repositoryId:foreignRepository,revision:foreignRepo.revision,accessRevision:0,orgId:beta,confirmation:foreignRepo.name});
  check('real imported Git graph, owner-reviewed main advance and17 adopted repositories across three bounded custodians');
  const tables=['studio_change_links_private.links','studio_change_links_private.events','studio_change_links_private.budget',
   'studio_project_private.projects','studio_project_private.issues','studio_project_private.comments','studio_project_private.events',
   'studio_git_private.repositories','studio_git_private.audit','studio_git_private.pull_requests','studio_git_collab_private.approvals',
   'studio_git_collab_private.events','studio_git_collab_private.budget'];
  async function fingerprint(selected=tables){
   const result={};
   for(const table of selected)result[table]=(await admin.query('select count(*)::int count,md5(coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text)::text,\'null\')) digest from '+table+' t')).rows[0];
   return result;
  }
  const ledgers=tables.slice(0,3),legacy=tables.slice(3);
  async function unchanged(work,selected=tables){
   const before=await fingerprint(selected),value=await work();assert.deepEqual(await fingerprint(selected),before);return value;
  }
  async function attach(i,id=issueId,changes={}){
   const r=await repo(repositoryId,i);
   return {action:'attachCommit',...await scope(id,i),repositoryId,repositoryRevision:r.revision,ref:main,oid:oldOid,operationId:randomUUID(),...changes};
  }
  async function pauseBefore(prefix,work,whilePaused){
   assert.equal(barrier,null);let enter,release;
   const entered=new Promise(resolve=>{enter=resolve;}),hold=new Promise(resolve=>{release=resolve;});
   barrier={prefix,used:false,enter,hold};const pending=work();
   try{await waitBounded(entered,'publication barrier');await whilePaused();release();return await pending;}
   finally{release();await pending.catch(()=>{});barrier=null;}
  }

  // Native Git may inspect audited catalog OIDs, but never gain access to
  // the shared schemas to resolve their functions by name at runtime.
  assert.deepEqual((await admin.query(`select
   has_schema_privilege('studio_git_runtime','studio_project_private','USAGE') as projects,
   has_schema_privilege('studio_git_runtime','studio_collab_private','USAGE') as collaboration`)).rows[0],
   {projects:false,collaboration:false});
  const capability=await links(0,{action:'capability'});
  assert.deepEqual(capability,{subjectId:users[0].ownerId,enabled:true,limits:{activePerIssue:16,lifetimePerIssue:32,
   lifetimePerRepository:256,lifetimeGlobal:1024,page:16,requestBytes:4096,responseBytes:65536}});
  const viewKeys=['linkId','revision','state','createdAt','removedAt','issue','target','canRemove'].sort();
  function validView(value){
   assert.deepEqual(Object.keys(value).sort(),viewKeys);assert.match(value.linkId,uuid);
   assert.ok([1,2].includes(value.revision));assert.ok(['active','removed'].includes(value.state));
   assert.deepEqual(Object.keys(value.issue).sort(),['orgId','projectId','issueId','projectRevision','issueRevision','projectName','number','title','status','projectArchived'].sort());
   assert.deepEqual(Object.keys(value.target).sort(),['repositoryId','repositoryRevision','repositoryName','repositoryArchived','kind','oid','pullId','number','title','status'].sort());
   const serialized=JSON.stringify(value);
   for(const forbidden of ['Private body must never','operationId','fingerprint','custodian','authority','digest','fixture@example.invalid'])
    assert.equal(serialized.includes(forbidden),false,forbidden);
  }
  const firstRepositories=await links(0,{action:'repositories',...await scope()});
  assert.equal(firstRepositories.repositories.length,16);assert.match(firstRepositories.nextAfter,uuid);
  const lastRepositories=await links(0,{action:'repositories',...await scope(),after:firstRepositories.nextAfter});
  assert.equal(lastRepositories.repositories.length,1);assert.equal(lastRepositories.nextAfter,null);
  assert.deepEqual([...firstRepositories.repositories,...lastRepositories.repositories].map(r=>r.repositoryId),
   [...repositories].sort());
  for(const row of firstRepositories.repositories)assert.deepEqual(Object.keys(row).sort(),['repositoryId','name','archived','revision','refs'].sort());
  const developerRepositories=await links(3,{action:'repositories',...await scope(issueId,3)});
  assert.deepEqual(developerRepositories.repositories.map(r=>r.repositoryId),[repositoryId]);
  await unchanged(()=>links(3,{action:'repositories',...firstRepositories.scope,after:firstRepositories.repositories.find(r=>r.repositoryId!==repositoryId).repositoryId},409));
  const r0=await repo(repositoryId);
  const historyRequest={action:'candidates',...await scope(),kind:'commit',repositoryId,repositoryRevision:r0.revision,
   ref:main,tipOid:mainOid,offset:0};
  const firstHistory=await unchanged(()=>links(0,historyRequest));
  assert.equal(firstHistory.commits.length,25);assert.equal(firstHistory.nextOffset,25);
  const lastHistory=await links(0,{...historyRequest,offset:25});
  assert.equal(lastHistory.commits.length,5);assert.equal(lastHistory.nextOffset,null);
  assert.deepEqual([...firstHistory.commits,...lastHistory.commits].map(x=>x.oid),[...commits].reverse());
  for(const commit of [...firstHistory.commits,...lastHistory.commits]){
   assert.deepEqual(Object.keys(commit).sort(),['oid','subject']);assert.match(commit.oid,oid);
   assert.ok(Buffer.byteLength(commit.subject)<=256);assert.equal(commit.subject.includes('fixture@example.invalid'),false);
  }
  await unchanged(()=>links(0,{...historyRequest,tipOid:oldOid},409));
  await unchanged(()=>links(0,{...historyRequest,offset:1,proof:true},400));
  check('visible17-repository paging, current-subject projections and real30-commit25+5 history without hidden counts or private metadata');

  const initialLegacy=await fingerprint(legacy);
  const original=await attach(3),created=await links(3,original);validView(created.link);
  assert.notEqual(created.link.linkId,original.operationId);
  assert.deepEqual(created.receipt,{operationId:original.operationId,action:'attachCommit',linkId:created.link.linkId,revision:1,createdAt:created.receipt.createdAt});
  assert.equal(created.link.target.oid,oldOid);assert.equal(created.link.issue.issueId,issueId);
  assert.deepEqual(await fingerprint(legacy),initialLegacy,'link writes do not change legacy revisions, approvals or audit');
  const duplicate=await attach(3);
  await unchanged(()=>links(3,duplicate,409));
  const replay=await unchanged(()=>links(3,original));assert.deepEqual(replay,created);
  await unchanged(()=>links(3,{...original,oid:commits[8]},409));
  assert.deepEqual(await links(1,{action:'outcome',operationId:original.operationId}),{subjectId:users[1].ownerId,receipt:null,link:null});
  const resolved=await links(4,{action:'resolve',linkId:created.link.linkId});
  assert.equal(resolved.canOpenIssue,true);assert.equal(resolved.canOpenTarget,true);
  assert.deepEqual(resolved.commit,{oid:oldOid,ref:main,tipOid:mainOid});
  assert.equal(resolved.link.canRemove,false);
  await unchanged(async()=>links(4,await attach(4,secondIssueId),403));
  await unchanged(async()=>links(5,await attach(5,secondIssueId),403));
  await unchanged(()=>links(6,{action:'resolve',linkId:created.link.linkId},403));
  const deniedForeign={...await attach(0,secondIssueId),repositoryId:foreignRepository,repositoryRevision:foreignRepo.revision,oid:foreignRepo.refs[main]};
  await unchanged(()=>links(0,deniedForeign,403));
  const privateRepo=await repo(personalRepository,0);
  await unchanged(()=>links(0,{...deniedForeign,repositoryId:personalRepository,repositoryRevision:privateRepo.revision,oid:privateRepo.refs[main]},403));
  await orgEdit(0,alpha,'member_role',{subjectId:users[3].ownerId,role:'readonly',confirmation:'change-links-alpha'});
  assert.equal((await unchanged(()=>links(3,original))).link.canRemove,false);
  assert.equal((await links(3,{action:'outcome',operationId:original.operationId})).receipt.operationId,original.operationId);
  await unchanged(async()=>links(3,await attach(3,secondIssueId),403));
  await orgEdit(0,alpha,'member_role',{subjectId:users[3].ownerId,role:'developer',confirmation:'change-links-alpha'});
  const removal={action:'remove',linkId:created.link.linkId,revision:1,operationId:randomUUID()};
  const removed=await links(3,removal);assert.equal(removed.link.state,'removed');assert.equal(removed.link.revision,2);
  const tombstoneReplay=await unchanged(()=>links(3,original));assert.deepEqual(tombstoneReplay.receipt,created.receipt);assert.equal(tombstoneReplay.link.state,'removed');
  assert.equal((await links(3,{action:'resolve',linkId:created.link.linkId})).canOpenTarget,false);
  await unchanged(()=>links(3,{...removal,operationId:randomUUID()},409));
  const reattached=await links(3,await attach(3));assert.notEqual(reattached.link.linkId,created.link.linkId);
  assert.equal((await links(3,original)).link.linkId,created.link.linkId);assert.equal((await links(3,original)).link.state,'removed');
  check('both-side authority, personal/cross-org exclusion, private receipts, read-only recovery, exact replay and permanent tombstones');

  // The actual imported pack retains an unreachable commit and noncommit objects.
  const proofRepository=await imported(1,'Retained unreachable object proof');await adopt(1,proofRepository);
  const proofRepo=await repo(proofRepository),proofBase={...await attach(0,secondIssueId),repositoryId:proofRepository,
   repositoryRevision:proofRepo.revision,ref:main};
  for(const invalid of [unreachable,treeOid,blobOid,'f'.repeat(40)])
   await unchanged(()=>links(0,{...proofBase,oid:invalid,operationId:randomUUID()},409));
  for(const invalid of ['HEAD',oldOid.toUpperCase(),oldOid+':history.txt'])
   await unchanged(()=>links(0,{...proofBase,oid:invalid,operationId:randomUUID()},400));
  await unchanged(()=>links(0,{...proofBase,oid:oldOid,proof:{verified:true}},400));
  await unchanged(()=>links(0,{...proofBase,oid:oldOid,actor:users[0].ownerId},400));
  check('actual Git commit/type/ancestry proofs reject retained unreachable commits, trees, blobs and caller-supplied proof');

  const concurrent=await attach(0,secondIssueId),beforeConcurrent=await fingerprint(ledgers);
  const parallel=await Promise.all([raw(0,'/api/change-links',concurrent),raw(0,'/api/change-links',concurrent)]);
  assert.deepEqual(parallel.map(r=>r.status),[200,200]);
  const concurrentViews=parallel.map(r=>JSON.parse(r.bytes));assert.equal(concurrentViews[0].link.linkId,concurrentViews[1].link.linkId);
  assert.deepEqual(concurrentViews[0].receipt,concurrentViews[1].receipt);
  const afterConcurrent=await fingerprint(ledgers);
  assert.equal(afterConcurrent[ledgers[0]].count,beforeConcurrent[ledgers[0]].count+1);
  assert.equal(afterConcurrent[ledgers[1]].count,beforeConcurrent[ledgers[1]].count+1);
  const concurrentRemove={action:'remove',linkId:concurrentViews[0].link.linkId,revision:1,operationId:randomUUID()};
  const removalResults=await Promise.all([raw(0,'/api/change-links',concurrentRemove),raw(0,'/api/change-links',concurrentRemove)]);
  assert.deepEqual(removalResults.map(r=>r.status),[200,200]);assert.deepEqual(JSON.parse(removalResults[0].bytes),JSON.parse(removalResults[1].bytes));
  const late=await attach(0,secondIssueId);
  await pauseBefore('select studio_change_links_private.publish(',()=>links(0,late),async()=>{
   assert.deepEqual(await links(0,{action:'outcome',operationId:late.operationId}),{subjectId:users[0].ownerId,receipt:null,link:null});
   // Another relation's revision cannot cancel this already prepared original.
   await links(3,{action:'remove',linkId:reattached.link.linkId,revision:1,operationId:randomUUID()});
  });
  assert.ok((await links(0,{action:'outcome',operationId:late.operationId})).receipt);
  check('concurrent identical requests commit one effect; null outcome and unrelated link changes do not cancel a late original');

  const raceIssue=await createIssue('Final publication race');
  const staleProject=await attach(0,raceIssue);
  await pauseBefore('select studio_change_links_private.publish(',()=>links(0,staleProject,409),async()=>{
   const r=await projectView();await projects(0,{action:'settings',orgId:alpha,projectId,revision:r.revision,name:r.name,description:'A real concurrent project edit',archived:false});
  });
  const staleIssue=await attach(0,raceIssue);
  await pauseBefore('select studio_change_links_private.publish(',()=>links(0,staleIssue,409),async()=>{
   const opened=await projects(0,{action:'issue',orgId:alpha,projectId,issueId:raceIssue,after:0});
   const issue=opened.issue;
   await projects(0,{action:'edit_issue',orgId:alpha,projectId,revision:opened.projectRevision,issueId:raceIssue,issueRevision:issue.revision,
    title:issue.title,body:'Actual concurrent issue edit',status:'review',priority:issue.priority,assignee:issue.assignee,milestoneId:issue.milestoneId,labelIds:issue.labelIds});
  });
  const staleRepo=await attach(0,raceIssue);
  await pauseBefore('select studio_change_links_private.publish(',()=>links(0,staleRepo,409),async()=>{
   const r=await repo(repositoryId);await native(0,{action:'repositoryRename',repositoryId,revision:r.revision,name:'Change link canonical history renamed'});
  });
  const deniedGrant=await attach(3,raceIssue);
  await pauseBefore('select studio_change_links_private.publish(',()=>links(3,deniedGrant,403),async()=>{
   const access=(await native(0,{action:'accessView',repositoryId})).access;
   await native(0,{action:'accessRevoke',repositoryId,accessRevision:access.accessRevision,kind:'team',target:team});
  });
  await grant(repositoryId,'team',team,'developer');
  const rejectedFinal=await attach(0,raceIssue),beforeRejected=await fingerprint();
  rejectAfterPublication=true;publishedForReject=false;
  try{await links(0,rejectedFinal,403);}finally{rejectAfterPublication=false;publishedForReject=false;}
  assert.deepEqual(await fingerprint(),beforeRejected);
  assert.deepEqual(await links(0,{action:'outcome',operationId:rejectedFinal.operationId}),{subjectId:users[0].ownerId,receipt:null,link:null});
  check('real concurrent project, issue, Git revision and ACL changes are repinned; final Account rejection rolls back every table and budget');

  const refIssue=await createIssue('Branch identity survives rename and deletion');
  let rr=await repo(repositoryId);
  const refAttach={...await attach(0,refIssue),ref:'refs/heads/older',oid:oldOid};
  const refLink=await links(0,refAttach);
  await branch(0,{action:'renameBranch',repositoryId,revision:rr.revision,ref:'refs/heads/older',oid:oldOid,
   newRef:'refs/heads/renamed-old',operationId:randomUUID()});
  assert.equal((await links(0,{action:'resolve',linkId:refLink.link.linkId})).commit.oid,oldOid);
  rr=await repo(repositoryId);
  const deletion=await branch(0,{action:'deleteBranch',repositoryId,revision:rr.revision,ref:'refs/heads/renamed-old',oid:oldOid,
   confirmation:'renamed-old',operationId:randomUUID()});
  assert.deepEqual((await links(0,{action:'resolve',linkId:refLink.link.linkId})).commit,{oid:oldOid,ref:main,tipOid:mainOid});
  rr=await repo(repositoryId);
  await branch(0,{action:'restoreBranch',repositoryId,revision:rr.revision,receiptId:deletion.receipt.receiptId,confirmation:'renamed-old',operationId:randomUUID()});
  rr=await repo(repositoryId);
  await branch(0,{action:'deleteBranch',repositoryId,revision:rr.revision,ref:'refs/heads/renamed-old',oid:oldOid,confirmation:'renamed-old',operationId:randomUUID()});
  rr=await repo(repositoryId);
  await branch(0,{action:'createBranch',repositoryId,revision:rr.revision,baseRef:main,baseOid:mainOid,ref:'refs/heads/renamed-old'});
  assert.equal((await links(0,{action:'resolve',linkId:refLink.link.linkId})).commit.oid,oldOid);
  assert.equal((await repo(repositoryId)).refs['refs/heads/renamed-old'],mainOid);
  // Reuse and removal never retarget a link to the new branch tip.
  const token=await native(0,{action:'grant',repositoryId,scope:'read',ref:null});
  const gitEnv={GIT_CONFIG_COUNT:'1',GIT_CONFIG_KEY_0:'http.extraHeader',
   GIT_CONFIG_VALUE_0:'Authorization: Basic '+Buffer.from('studio:'+token.secret).toString('base64')};
  const clone=directory+'/clone';
  await run(['-c','http.sslCAInfo='+root+'/data/server.crt','clone','--quiet',gitOrigin+'/git/'+repositoryId+'.git',clone],{cwd:directory,env:gitEnv});
  assert.equal((await run(['rev-parse',main],{cwd:clone,env:gitEnv})).toString().trim(),mainOid);
  assert.equal((await run(['show',oldOid+':history.txt'],{cwd:clone,env:gitEnv})).toString(),'Synthetic committed revision 10\n');
  await run(['fsck','--strict'],{cwd:clone,env:gitEnv});
  check('canonical branch rename/delete/restore/reused-name retains exact old commit and fresh HTTPS clone proves real objects');

  rr=await repo(repositoryId);
  await branch(0,{action:'createBranch',repositoryId,revision:rr.revision,baseRef:main,baseOid:mainOid,ref:'refs/heads/approval-work'});
  rr=await repo(repositoryId);
  let approvalDraft=(await branch(0,{action:'open',repositoryId,revision:rr.revision,ref:'refs/heads/approval-work',oid:mainOid})).draft;
  const approvalChange=randomUUID();
  approvalDraft=(await branch(0,{action:'save',draftId:approvalDraft.draftId,revision:approvalDraft.revision,
   changes:[{id:approvalChange,kind:'create',path:'approval.txt',target:null,content:'Actual reviewable change ahead of main\n'}]})).draft;
  approvalDraft=(await branch(0,{action:'stage',draftId:approvalDraft.draftId,revision:approvalDraft.revision,changeId:approvalChange,staged:true})).draft;
  const approvalCommit=await branch(0,{action:'commit',draftId:approvalDraft.draftId,revision:approvalDraft.revision,message:'Actual reviewable branch change'});
  rr=await repo(repositoryId);assert.equal(rr.refs[main],mainOid);
  assert.equal(rr.refs['refs/heads/approval-work'],approvalCommit.committedOid);assert.notEqual(approvalCommit.committedOid,mainOid);
  // Reauth at settled synthetic phases; never extend a live session's deadline.
  await rotateFixtureSessions('review-projections');
  // A source reachable from main has no reviewable changes. Populate
  // the projection with a real ahead-of-main commit without bypassing review.
  await unchanged(()=>native(0,{action:'pullOpen',repositoryId,revision:rr.revision,sourceRef:'refs/heads/older-two',title:'Empty review is rejected'},409));
  await branch(0,{action:'createBranch',repositoryId,revision:rr.revision,baseRef:'refs/heads/approval-work',
   baseOid:approvalCommit.committedOid,ref:'refs/heads/review-open'});
  rr=await repo(repositoryId);
  const pullTitle='界'.repeat(120),closedPulls=[];
  for(let index=0;index<61;index++){
   const opened=await native(0,{action:'pullOpen',repositoryId,revision:rr.revision,sourceRef:'refs/heads/approval-work',title:pullTitle});
   await native(0,{action:'pullClose',repositoryId,pullId:opened.pullId});closedPulls.push(opened.pullId);
  }
  const approvedPull=(await native(0,{action:'pullOpen',repositoryId,revision:rr.revision,sourceRef:'refs/heads/approval-work',title:'Approved linked review'})).pullId;
  const approving=(await native(4,{action:'pullCompare',repositoryId,pullId:approvedPull})).comparison;
  assert.equal(approving.commits,1);assert.ok(approving.diff.includes('Actual reviewable change ahead of main'));
  await native(4,{action:'pullApprove',repositoryId,pullId:approvedPull,sourceOid:approving.sourceOid,targetOid:approving.targetOid});

  const openPull=(await native(0,{action:'pullOpen',repositoryId,revision:rr.revision,sourceRef:'refs/heads/review-open',title:'Open linked review'})).pullId;
  const pullRequest={action:'candidates',...await scope(),kind:'pull',repositoryId,repositoryRevision:rr.revision};
  const pullCandidates=await links(0,pullRequest);
  assert.equal(pullCandidates.pulls.length,64);
  assert.deepEqual(pullCandidates.pulls.map(p=>p.number),Array.from({length:64},(_,i)=>64-i));
  assert.deepEqual(new Set(pullCandidates.pulls.map(p=>p.status)),new Set(['open','approved','closed','merged']));
  const pullKeys=['pullId','number','title','status','sourceRef','reviewEpoch','sourceOid','targetOid','mergedOid','stale'].sort();
  for(const pull of pullCandidates.pulls)assert.deepEqual(Object.keys(pull).sort(),pullKeys);
  assert.ok(Buffer.byteLength(JSON.stringify(pullCandidates))<=65536);
  const pullLinks=[];
  for(const id of [personalPull,closedPulls[0],approvedPull,openPull]){
   const pull=pullCandidates.pulls.find(p=>p.pullId===id),targetIssue=await createIssue('Linked '+pull.status+' review');
   const command={action:'attachPull',...await scope(targetIssue),repositoryId,repositoryRevision:rr.revision,pullId:id,
    reviewEpoch:pull.reviewEpoch,sourceOid:pull.sourceOid,targetOid:pull.targetOid,operationId:randomUUID()};
   const before=await fingerprint(legacy),linked=await links(0,command);validView(linked.link);pullLinks.push(linked.link);
   assert.deepEqual(await fingerprint(legacy),before);
   const exact=await links(0,{action:'resolve',linkId:linked.link.linkId});
   assert.equal(exact.pull.pullId,id);assert.equal(exact.pull.status,pull.status);assert.equal(exact.commit,null);
   assert.equal(exact.canOpenTarget,true);
   await unchanged(()=>links(0,{...command,pullId:randomUUID(),operationId:randomUUID()},403));
   await unchanged(()=>links(0,{...command,reviewEpoch:pull.reviewEpoch+1,operationId:randomUUID()},409));
  }
  const prScope=await createIssue('Changed review epoch');
  const prValue=pullCandidates.pulls.find(p=>p.pullId===openPull);
  const stalePull={action:'attachPull',...await scope(prScope),repositoryId,repositoryRevision:rr.revision,pullId:openPull,
   reviewEpoch:prValue.reviewEpoch,sourceOid:prValue.sourceOid,targetOid:prValue.targetOid,operationId:randomUUID()};
  await pauseBefore('select studio_change_links_private.command(',()=>links(0,stalePull,409),async()=>{
   await native(0,{action:'reviewAssign',repositoryId,pullId:openPull,reviewEpoch:prValue.reviewEpoch,reviewers:[users[4].ownerId]});
  });
  // PostgreSQL permits120 Unicode code points; existing creation UI counts UTF16
  // units. Exercise the largest legal stored projection explicitly as fixture state.
  const originalTitles=(await admin.query('select pull_id,title from studio_git_private.pull_requests where repository_id=$1',[repositoryId])).rows;
  try{
   await admin.query('update studio_git_private.pull_requests set title=$2 where repository_id=$1',[repositoryId,'😀'.repeat(120)]);
   const worst=await links(0,{...pullRequest,...await scope()});
   assert.equal(worst.pulls.length,64);assert.ok(worst.pulls.every(p=>[...p.title].length===120));
   assert.ok(Buffer.byteLength(JSON.stringify(worst))<=65536);
   console.log('FIXTURE_ONLY change links64 SQL-valid120-codepoint astral titles; no public mutation claim');
  }finally{
   for(const row of originalTitles)await admin.query('update studio_git_private.pull_requests set title=$2 where repository_id=$1 and pull_id=$3',[repositoryId,row.title,row.pull_id]);
  }
  check('all64 bounded current PR projections including open/approved/closed/merged, Unicode wire bound and exact epoch/OID pinning');

  const visibleIssue=await createIssue('Visibility filtered before paging');
  const visibleLinks=[];
  for(const id of repositories.slice(0,16)){
   const r=await repo(id);
   visibleLinks.push((await links(0,{action:'attachCommit',...await scope(visibleIssue),repositoryId:id,repositoryRevision:r.revision,
    ref:main,oid:r.refs[main],operationId:randomUUID()})).link);
  }
  const ownerVisible=await links(0,{action:'issueLinks',...await scope(visibleIssue)});
  assert.equal(ownerVisible.links.length,16);assert.equal(ownerVisible.nextCursor,null);
  const developerVisible=await links(3,{action:'issueLinks',...await scope(visibleIssue,3)});
  assert.equal(developerVisible.links.length,1);assert.equal(developerVisible.links[0].target.repositoryId,repositoryId);assert.equal(developerVisible.nextCursor,null);
  const hiddenCursor=visibleLinks.find(l=>l.target.repositoryId!==repositoryId).linkId;
  await unchanged(async()=>links(3,{action:'issueLinks',...await scope(visibleIssue,3),cursor:hiddenCursor},409));
  const targetOid=commits[27],targetLinks=[];
  for(let i=0;i<17;i++){
   const id=await createIssue('Visible target backlink '+i);
   targetLinks.push((await links(0,await attach(0,id,{oid:targetOid}))).link);
  }
  const targetBase={action:'targetLinks',repositoryId,repositoryRevision:(await repo(repositoryId)).revision,kind:'commit',oid:targetOid};
  const targetFirst=await links(0,targetBase);assert.equal(targetFirst.links.length,16);assert.match(targetFirst.nextCursor,uuid);
  const targetLast=await links(0,{...targetBase,cursor:targetFirst.nextCursor});assert.equal(targetLast.links.length,1);assert.equal(targetLast.nextCursor,null);
  assert.deepEqual([...targetFirst.links,...targetLast.links].map(l=>l.linkId),targetLinks.map(l=>l.linkId).sort());
  const anchor=targetLinks.find(l=>l.linkId===targetFirst.nextCursor);
  await links(0,{action:'remove',linkId:anchor.linkId,revision:anchor.revision,operationId:randomUUID()});
  await unchanged(()=>links(0,{...targetBase,cursor:targetFirst.nextCursor},409));
  await unchanged(()=>links(0,{...targetBase,cursor:randomUUID()},409));
  check('visible-only issue/target pagination,17 exact backlinks and generic removed/foreign cursor restart');

  const archiveIssue=await createIssue('Archive semantics');
  const archiveCommand=await attach(0,archiveIssue),archiveLink=await links(0,archiveCommand);
  rr=await repo(repositoryId);await native(0,{action:'repositoryArchive',repositoryId,revision:rr.revision});
  assert.equal((await links(0,archiveCommand)).link.target.repositoryArchived,true);
  await unchanged(async()=>links(0,await attach(0,archiveIssue,{oid:commits[7]}),403));
  const archiveRemoved=await links(0,{action:'remove',linkId:archiveLink.link.linkId,revision:1,operationId:randomUUID()});
  assert.equal(archiveRemoved.link.state,'removed');
  rr=await repo(repositoryId);await native(0,{action:'repositoryUnarchive',repositoryId,revision:rr.revision});
  const projectArchiveCommand=await attach(0,archiveIssue,{oid:commits[6]}),projectArchiveLink=await links(0,projectArchiveCommand);
  const p=await projectView();await projects(0,{action:'settings',orgId:alpha,projectId,revision:p.revision,name:p.name,description:p.description,archived:true});
  assert.equal((await links(0,projectArchiveCommand)).link.issue.projectArchived,true);
  await unchanged(()=>links(0,{action:'remove',linkId:projectArchiveLink.link.linkId,revision:1,operationId:randomUUID()},403));
  const p2=await projectView();await projects(0,{action:'settings',orgId:alpha,projectId,revision:p2.revision,name:p2.name,description:p2.description,archived:false});
  const formerRepository=repositories.at(-1),formerIssue=await createIssue('Former storage custodian exclusion');
  const formerRepo=await repo(formerRepository);
  const formerLink=await links(2,{action:'attachCommit',...await scope(formerIssue,2),repositoryId:formerRepository,repositoryRevision:formerRepo.revision,
   ref:main,oid:formerRepo.refs[main],operationId:randomUUID()});
  await orgEdit(0,alpha,'remove_member',{subjectId:users[2].ownerId});
  await unchanged(()=>links(2,{action:'resolve',linkId:formerLink.link.linkId},403));
  await unchanged(()=>links(2,{action:'outcome',operationId:formerLink.receipt.operationId},403));
  check('archive read/replay rules, authorized removal from archived Git and no former-custodian fallback');

  const subjectCommand=await attach(0,await createIssue('Frozen expected subject'));
  for(const expectedSubject of [null,'not-a-uuid',users[1].ownerId]){
   await unchanged(async()=>{
    const headers={origin,'content-type':'application/json',cookie:'__Host-studio-session='+tokens[0]};
    if(expectedSubject!==null)headers['X-VEYROST-Subject']=expectedSubject;
    const result=await wire('/api/change-links',{headers,body:Buffer.from(JSON.stringify(subjectCommand))});
    assert.equal(result.status,403);assert.equal(JSON.parse(result.bytes).error,'ACCESS_DENIED');
   });
  }
  await unchanged(async()=>{
   const result=await raw(1,'/api/change-links',subjectCommand,{'X-VEYROST-Subject':users[0].ownerId});
   assert.equal(result.status,403);assert.equal(JSON.parse(result.bytes).error,'ACCESS_DENIED');
  });
  assert.equal((await links(1,{action:'capability'})).subjectId,users[1].ownerId);
  await links(1,{...subjectCommand,operationId:randomUUID()});
  check('missing/malformed/current-subject mismatch rejects before effects, including equally authorized A-to-B cookie switch');

  // Real public API effects exercise both active and lifetime limits.
  const quotaLinks=[];
  for(let i=0;i<16;i++)quotaLinks.push((await links(0,await attach(0,quotaIssueId,{oid:commits[i]}))).link);
  await unchanged(async()=>links(0,await attach(0,quotaIssueId,{oid:commits[16]}),413));
  for(const value of quotaLinks)await links(0,{action:'remove',linkId:value.linkId,revision:1,operationId:randomUUID()});
  for(let i=0;i<16;i++){
   const value=await links(0,await attach(0,quotaIssueId,{oid:commits[i]}));
   await links(0,{action:'remove',linkId:value.link.linkId,revision:1,operationId:randomUUID()});
  }
  assert.equal((await links(0,{action:'issueLinks',...await scope(quotaIssueId)})).links.length,0);
  await unchanged(async()=>links(0,await attach(0,quotaIssueId,{oid:commits[17]}),413));
  check('actual16-active and32-lifetime issue bounds retain immutable removed records without reclaiming lifetime');
  
  // Catalog drift is injected only in this disposable database and reversed
  // before the next check. No production privilege or schema is changed.
  async function drift(before,after,expected=403){
   await admin.query(before);
   try{await links(0,{action:'capability'},expected);}finally{await admin.query(after);}
   assert.equal((await links(0,{action:'capability'})).enabled,true);
  }
  await drift('alter table studio_change_links_private.links no force row level security',
   'alter table studio_change_links_private.links force row level security');
  await drift('grant select on studio_change_links_private.events to studio_git_runtime',
   'revoke select on studio_change_links_private.events from studio_git_runtime');
  await drift('revoke execute on function studio_change_links_private.publish(jsonb,jsonb,jsonb) from studio_git_runtime',
   'grant execute on function studio_change_links_private.publish(jsonb,jsonb,jsonb) to studio_git_runtime');
  await drift('revoke execute on function studio_change_links_private.project_context(uuid,uuid,uuid) from studio_git_collab_owner',
   'grant execute on function studio_change_links_private.project_context(uuid,uuid,uuid) to studio_git_collab_owner');
  await drift('alter table studio_project_private.issues no force row level security',
   'alter table studio_project_private.issues force row level security');
  await drift('grant select on studio_project_private.issues to studio_git_runtime',
   'revoke select on studio_project_private.issues from studio_git_runtime');
  await drift('grant select on studio_project_private.issues to studio_collab_runtime_backend',
   'revoke select on studio_project_private.issues from studio_collab_runtime_backend');
  await drift('grant select(title) on studio_project_private.issues to studio_collab_runtime',
   'revoke select(title) on studio_project_private.issues from studio_collab_runtime');
  await drift('alter function studio_collab_private.command(text,jsonb) set search_path=public',
   "alter function studio_collab_private.command(text,jsonb) set search_path=''");
  await drift('alter function studio_collab_private.command(text,jsonb) security invoker',
   'alter function studio_collab_private.command(text,jsonb) security definer');
  await admin.query('alter schema studio_change_links_private rename to fixture_hidden_change_links');
  try{
   await links(0,{action:'capability'},503);
   const disabled=createStudioProductBackend({...options,changeLinks:false});allApps.push(disabled);
   const response=await disabled.fetch(new Request(origin+'/api/change-links',{method:'POST',headers:{origin,
    'content-type':'application/json',cookie:'__Host-studio-session='+tokens[0]},body:'{"action":"capability"}'}));
   assert.equal(response.status,404);
   const projectResponse=await disabled.fetch(new Request(origin+'/api/projects',{method:'POST',headers:{origin,
    'content-type':'application/json',cookie:'__Host-studio-session='+tokens[0]},body:JSON.stringify({action:'list',orgId:alpha})}));
   assert.equal(projectResponse.status,200,'legacy project admission with change links off; session remaining ms='+String(users[0].expiresAt-Date.now()));disabled.stop();
  }finally{await admin.query('alter schema fixture_hidden_change_links rename to studio_change_links_private');}
  assert.equal((await links(0,{action:'capability'})).enabled,true);
  check('new and existing-project catalog drift, extra/revoked grants, FORCE RLS and absent-schema fail closed; disabled legacy path stays independent');

  const unavailableIssue=await createIssue('Retained but unreachable target');
  const unreachableLink=await links(0,{...await attach(0,unavailableIssue),repositoryId:proofRepository,
   repositoryRevision:proofRepo.revision,ref:'refs/heads/finish',oid:mainOid});
  const saved=(await admin.query('select owner_id,bundle,digest,refs,revision from studio_git_private.repositories where repository_id=$1',[proofRepository])).rows[0];
  const alternateRefs={...saved.refs};delete alternateRefs['refs/heads/finish'];
  const alternate=Buffer.concat([Buffer.from('# v2 git bundle\n'+Object.entries(alternateRefs).map(([ref,tip])=>tip+' '+ref+'\n').join('')+'\n'),pack]);
  inspectGitBundle(alternate,alternateRefs);
  const alternatePath=directory+'/alternate.bundle',alternateRoot=directory+'/alternate.git';
  await writeFile(alternatePath,alternate);await run(['init','--bare','--quiet',alternateRoot]);
  await run(['bundle','verify',alternatePath],{cwd:alternateRoot});
  await run(['bundle','unbundle',alternatePath],{cwd:alternateRoot});
  for(const [ref,tip]of Object.entries(alternateRefs))await run(['update-ref',ref,tip],{cwd:alternateRoot});
  await run(['fsck','--strict','--no-reflogs'],{cwd:alternateRoot});
  assert.equal((await run(['cat-file','-t',mainOid],{cwd:alternateRoot})).toString().trim(),'commit');
  const delta=alternate.length-saved.bundle.length,ledgerBeforeUnavailable=await fingerprint(ledgers);
  const ownerBudget=(await admin.query('select * from studio_git_private.owner_budget where owner_id=$1',[saved.owner_id])).rows[0];
  const globalBudget=(await admin.query('select * from studio_git_private.global_budget')).rows[0];
  try{
   await admin.query('begin');
   await admin.query('update studio_git_private.repositories set bundle=$2,digest=$3,refs=$4,revision=$5 where repository_id=$1',
    [proofRepository,alternate,createHash('sha256').update(alternate).digest('hex'),alternateRefs,saved.revision+1]);
   await admin.query('update studio_git_private.owner_budget set bytes=bytes+$2 where owner_id=$1',[saved.owner_id,delta]);
   await admin.query('update studio_git_private.global_budget set bytes=bytes+$1',[delta]);
   await admin.query('commit');
   const unavailable=await links(0,{action:'resolve',linkId:unreachableLink.link.linkId});
   assert.equal(unavailable.link.state,'active');assert.equal(unavailable.canOpenIssue,true);
   assert.equal(unavailable.canOpenTarget,false);assert.equal(unavailable.commit,null);assert.equal(unavailable.pull,null);
   assert.deepEqual(await fingerprint(ledgers),ledgerBeforeUnavailable);
   console.log('FIXTURE_ONLY valid alternate pack retains an unreachable commit; this is not an authorized destructive Git operation');
  }finally{
   await admin.query('rollback');
   await admin.query('begin');
   await admin.query('update studio_git_private.repositories set bundle=$2,digest=$3,refs=$4,revision=$5 where repository_id=$1',
    [proofRepository,saved.bundle,saved.digest,saved.refs,saved.revision]);
   await admin.query('update studio_git_private.owner_budget set bytes=$2,repositories=$3 where owner_id=$1',
    [saved.owner_id,ownerBudget.bytes,ownerBudget.repositories]);
   await admin.query('update studio_git_private.global_budget set bytes=$1,repositories=$2',[globalBudget.bytes,globalBudget.repositories]);
   await admin.query('commit');
  }
  assert.deepEqual((await admin.query('select owner_id,bundle,digest,refs,revision from studio_git_private.repositories where repository_id=$1',[proofRepository])).rows[0],saved);
  assert.equal((await links(0,{action:'resolve',linkId:unreachableLink.link.linkId})).commit.oid,mainOid);
  check('authenticated unavailable resolution uses real Git proof and retains relation; exact synthetic snapshot and budgets restored');

  const intersectIssue=await createIssue('Project write with repository read');
  await grant(repositoryId,'team',team,'readonly');
  const intersection=await links(3,await attach(3,intersectIssue));
  assert.equal(intersection.link.canRemove,true);
  await links(3,{action:'remove',linkId:intersection.link.linkId,revision:1,operationId:randomUUID()});
  await grant(repositoryId,'team',team,'developer');
  const doneIssue=await createIssue('Done issues remain referenceable',{status:'done'});
  const doneLink=await links(0,await attach(0,doneIssue));assert.equal(doneLink.link.issue.status,'done');
  const changedIssue=await projects(0,{action:'issue',orgId:alpha,projectId,issueId:doneIssue,after:0});
  const changed=changedIssue.issue;
  await projects(0,{action:'edit_issue',orgId:alpha,projectId,revision:changedIssue.projectRevision,issueId:doneIssue,issueRevision:changed.revision,
   title:'Current authorized title only',body:changed.body,status:changed.status,priority:changed.priority,assignee:changed.assignee,
   milestoneId:changed.milestoneId,labelIds:changed.labelIds});
  assert.equal((await links(0,{action:'resolve',linkId:doneLink.link.linkId})).link.issue.title,'Current authorized title only');
  check('permission intersection requires project write plus repository read; done issues and current titles remain usable without cached content');

  async function ledgerState(){
   const value=(await admin.query("select (select count(*)::int from studio_change_links_private.links) links,(select count(*)::int from studio_change_links_private.links where revision=1) active,(select count(*)::int from studio_change_links_private.events) events,(select coalesce(sum(charge),0)::int from studio_change_links_private.events) bytes,(select to_jsonb(b) from studio_change_links_private.budget b) budget")).rows[0];
   assert.equal(value.budget.lifetime,value.links);assert.equal(value.budget.active,value.active);
   assert.equal(value.budget.events,value.events);assert.equal(value.budget.event_bytes,value.bytes);
   assert.equal(value.events+value.active,2*value.links);
   assert.equal(value.budget.reserved_bytes,value.active*1024);
   assert.ok(value.bytes+value.budget.reserved_bytes<=2097152);
   return value;
  }
  await ledgerState();
  const repositoryQuotaIssue=await createIssue('Repository lifetime limit boundary');
  await ledgerState();
  const repositoryCount=(await admin.query('select count(*)::int n from studio_change_links_private.links where repository_id=$1',[repositoryId])).rows[0].n;
  const injectedIds=[],injectedEvents=[];let injectedCharge=0;
  const needed=256-repositoryCount;assert.ok(needed>0&&needed<256);
  const syntheticIssues=[];
  for(let i=0;i<Math.ceil(needed/32);i++)syntheticIssues.push(await createIssue('Synthetic historical quota group '+i));
  // These synthetic histories represent completed prior lifetime usage. They
  // are fixture-only rows, never reported as user/API-created relations.
  const beforeInjected=await fingerprint(),priorBudget=(await ledgerState()).budget;
  const custodian=(await admin.query('select owner_id from studio_git_private.repositories where repository_id=$1',[repositoryId])).rows[0].owner_id;
  try{
   for(let i=0;i<needed;i++){
    const id=randomUUID(),at=new Date().toISOString(),fixtureIssue=syntheticIssues[Math.floor(i/32)];
    injectedIds.push(id);
    await admin.query('insert into studio_change_links_private.links(id,org_id,project_id,issue_id,custodian,repository_id,kind,commit_oid,created_by,created_at,revision,removed_by,removed_at) values($1,$2,$3,$4,$5,$6,\'commit\',$7,$8,$9,2,$8,$9)',
     [id,alpha,projectId,fixtureIssue,custodian,repositoryId,oldOid,users[0].ownerId,at]);
    for(const [action,revision]of [['attachCommit',1],['remove',2]]){
     const operationId=randomUUID(),fingerprint=createHash('sha256').update('synthetic prior history '+id+' '+action).digest('hex');
     const payload={version:1,actorId:users[0].ownerId,operationId,linkId:id,action,revision,createdAt:at,fingerprint,proof:{fixtureOnly:true}};
     const result=await admin.query('insert into studio_change_links_private.events(actor_id,operation_id,link_id,action,revision,fingerprint,created_at,payload) values($1,$2,$3,$4,$5,$6,$7,$8) returning charge',
      [users[0].ownerId,operationId,id,action,revision,fingerprint,at,payload]);
     injectedEvents.push(operationId);injectedCharge+=result.rows[0].charge;
    }
   }
   await admin.query('update studio_change_links_private.budget set lifetime=lifetime+$1,events=events+$1*2,event_bytes=event_bytes+$2',[needed,injectedCharge]);
   await ledgerState();
   assert.equal((await admin.query('select count(*)::int n from studio_change_links_private.links where repository_id=$1',[repositoryId])).rows[0].n,256);
   assert.ok((await ledgerState()).budget.lifetime<1024);
   await unchanged(async()=>links(0,await attach(0,repositoryQuotaIssue),413));
   console.log('FIXTURE_ONLY repository256-lifetime boundary with '+needed+' valid synthetic removed histories; original rows retained');
  }finally{
   await admin.query('delete from studio_change_links_private.events where actor_id=$1 and operation_id=any($2::uuid[])',[users[0].ownerId,injectedEvents]);
   await admin.query('delete from studio_change_links_private.links where id=any($1::uuid[])',[injectedIds]);
   await admin.query('update studio_change_links_private.budget set lifetime=$1,active=$2,events=$3,event_bytes=$4,reserved_bytes=$5',
    [priorBudget.lifetime,priorBudget.active,priorBudget.events,priorBudget.event_bytes,priorBudget.reserved_bytes]);
  }
  assert.deepEqual(await fingerprint(),beforeInjected);await ledgerState();
  check('repository lifetime admission rejects at256; separately labeled synthetic histories removed without touching original records');

  const reservedIssue=await createIssue('Reserved cleanup despite unrelated audit exhaustion');
  const reservedLink=await links(0,await attach(0,reservedIssue));
  const savedBudget=(await ledgerState()).budget;
  const oldAudit=(await admin.query('select * from studio_git_collab_private.budget')).rows[0];
  const oldProject=(await admin.query('select revision from studio_project_private.projects where id=$1',[projectId])).rows[0].revision;
  const cleanupOperation=randomUUID();let cleanupCharge=0;
  try{
   // Saturate admission slots and free bytes while leaving every already-active
   // relation's mathematically reserved event/1024 bytes intact.
   await admin.query('update studio_change_links_private.budget set event_bytes=2097152-reserved_bytes');
   await unchanged(async()=>links(0,await attach(0,reservedIssue,{oid:commits[18]}),413));
   await admin.query('update studio_change_links_private.budget set lifetime=1024,events=2048-active,event_bytes=$1',[savedBudget.event_bytes]);
   await unchanged(async()=>links(0,await attach(0,reservedIssue,{oid:commits[18]}),413));
   await admin.query('update studio_change_links_private.budget set event_bytes=2097152-reserved_bytes');
   await unchanged(async()=>links(0,await attach(0,reservedIssue,{oid:commits[18]}),413));
   await admin.query('update studio_git_collab_private.budget set events=8192,event_bytes=2097152');
   await admin.query('update studio_project_private.projects set revision=4096 where id=$1',[projectId]);
   const removedReserved=await links(0,{action:'remove',linkId:reservedLink.link.linkId,revision:1,operationId:cleanupOperation});
   assert.equal(removedReserved.link.state,'removed');
   cleanupCharge=(await admin.query('select charge from studio_change_links_private.events where actor_id=$1 and operation_id=$2',[users[0].ownerId,cleanupOperation])).rows[0].charge;
   const after=(await admin.query('select * from studio_change_links_private.budget')).rows[0];
   assert.equal(after.events+after.active,2048);assert.equal(after.reserved_bytes,after.active*1024);
   assert.ok(after.event_bytes+after.reserved_bytes<=2097152);assert.ok(cleanupCharge<=1024);
   console.log('FIXTURE_ONLY saturated global/event-byte and legacy audit boundaries; authorized remove consumes its actual reserved slot');
  }finally{
   await admin.query('update studio_git_collab_private.budget set events=$1,event_bytes=$2',[oldAudit.events,oldAudit.event_bytes]);
   await admin.query('update studio_project_private.projects set revision=$2 where id=$1',[projectId,oldProject]);
   const actual=(await admin.query("select count(*)::int lifetime,count(*) filter(where revision=1)::int active from studio_change_links_private.links")).rows[0];
   const events=(await admin.query('select count(*)::int events,coalesce(sum(charge),0)::int bytes from studio_change_links_private.events')).rows[0];
   await admin.query('update studio_change_links_private.budget set lifetime=$1,active=$2,events=$3,event_bytes=$4,reserved_bytes=$5',
    [actual.lifetime,actual.active,events.events,events.bytes,actual.active*1024]);
  }
  const afterCleanup=await ledgerState();
  assert.equal(afterCleanup.budget.lifetime,savedBudget.lifetime);assert.equal(afterCleanup.budget.active,savedBudget.active-1);
  assert.equal(afterCleanup.budget.event_bytes,savedBudget.event_bytes+cleanupCharge);
  check('global1024/event2048/2MiB reservations preserve authorized remove even when old project/Git audit admission is full');

  await rotateFixtureSessions('browser');
  const persisted=async()=>{
   const state=await ledgerState();return {links:state.links,events:state.events,active:state.active,bytes:state.bytes,
    digest:(await fingerprint(ledgers))[ledgers[0]].digest};
  };
  const browserResult=await changeLinksBrowserAcceptance({wire,users,tokens,api,links,scope,repositoryId,projectId,alpha,
   browserIssueId,browserTitle:'Browser change link journey',oldOid,mainOid,commits,closedPullId:closedPulls[0],
   mergedPullId:personalPull,openPullId:openPull,active,persisted});
  const finalState=await ledgerState();
  assert.equal(barrier,null);assert.equal(app.activeRequests,0);assert.equal(app.pendingHostWork,0);
  const beforeStop=await fingerprint();
  for(const backend of allApps)backend.stop();
  const stopped=await wire('/api/change-links',{headers:{origin,'content-type':'application/json',cookie:'__Host-studio-session='+tokens[0]},
   body:Buffer.from('{"action":"capability"}')});
  assert.equal(stopped.status,503);assert.deepEqual(await fingerprint(),beforeStop);
  const result={scenarios,browser:browserResult.scenarios,sessionGenerations,sessionLifetimeMs:240000,requests,liveChecks,
   ledger:{lifetime:finalState.links,active:finalState.active,events:finalState.events,bytes:finalState.bytes,reservedBytes:finalState.budget.reserved_bytes},
   syntheticDataOnly:true,productionAccountDelivery:false};
  console.log('CHANGE_LINK_INTEGRATION_RESULT '+JSON.stringify(result));
  return result;
 }finally{
  for(const backend of allApps)backend.stop();
  if(server)await new Promise(resolve=>server.close(resolve));
  await rm(directory,{recursive:true,force:true});
 }
}
