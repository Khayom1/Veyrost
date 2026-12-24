import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {userInfo} from 'node:os';
import {randomBytes} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createStudioProductBackend} from '../studio/product-backend.mjs';

// Both instances dispatch the ordinary product routes, with independent pools.
// The only shared service is the fixture's simulated identity issuer.
export async function exerciseProductRestore({root,port,Pool,config,options,backend,api,alpha,beta,team,users,projectId,issueId,channelId,message}){
 const org='/api/collaboration',proj='/api/projects',discussion='/api/discussions';
 const betaProject=(await api(2,proj,{action:'create',orgId:beta,name:'Beta recovery project',description:'Synthetic private data'})).projectId;
 const helpBody='Synthetic help: verify isolated build.',reply='Synthetic private owner response.';
 const helpId=(await api(2,proj,{action:'create_issue',orgId:beta,projectId:betaProject,revision:1,title:'[Help] Restore check',body:helpBody,
  status:'backlog',priority:'normal',assignee:null,milestoneId:null,labelIds:[]})).issueId;
 const boardData={action:'board',orgId:beta,projectId:betaProject,after:0,query:'',status:''};
 const revision=(await api(2,proj,boardData)).project.revision;
 await api(2,proj,{action:'comment',orgId:beta,projectId:betaProject,revision,issueId:helpId,body:reply});
 const orgA={action:'get',orgId:alpha},orgB={action:'get',orgId:beta};
 const task={action:'issue',orgId:alpha,projectId,issueId,after:0};
 const help={action:'issue',orgId:beta,projectId:betaProject,issueId:helpId,after:0};
 const history={action:'messages',channelId,cursor:0,threadId:null};
 async function readProduct(app){
  const get=(i,route,data,status=200)=>api(i,route,data,status,app);
  const a=await get(0,org,orgA),b=await get(2,org,orgB),record=await get(1,proj,task),
   posts=await get(1,discussion,history),privateHelp=await get(2,proj,help),board=await get(2,proj,boardData);
  assert.equal(a.organization.id,alpha);assert.equal(b.organization.id,beta);
  assert.ok(a.teams.find(t=>t.id===team)?.members.some(m=>m.subjectId===users[1].ownerId&&m.role==='developer'));
  assert.equal(record.issue.title,'Combined issue');assert.equal(record.issue.assignee,users[1].ownerId);
  assert.ok(posts.messages.some(m=>m.id===message.messageId&&m.body==='Actual combined channel message'&&m.author===users[1].ownerId));
  assert.equal(privateHelp.issue.title,'[Help] Restore check');assert.equal(privateHelp.issue.body,helpBody);
  assert.ok(privateHelp.comments.some(c=>c.body===reply&&c.author===users[2].ownerId));
  assert.ok(board.issues.some(i=>i.id===helpId));
  for(const [i,path,data] of [[2,org,orgA],[2,proj,task],[2,discussion,history],[0,org,orgB],[0,proj,help],[1,proj,boardData]])
   await get(i,path,data,403);
  return [a,b,record,posts,privateHelp,board];
 }
 const expected=await readProduct(backend);
 const {stdout}=await promisify(execFile)('bash',['scripts/studio-product-integration-restore.sh',root,port],{timeout:90000,maxBuffer:65536});
 assert.match(stdout.trim(),/^\d{4,5}$/);assert.notEqual(stdout.trim(),port);
 const section=root+'/recovery',ca=await readFile(section+'/data/server.crt','utf8');
 const targetConfig={...config,host:'127.0.0.1',port:Number(stdout.trim()),ssl:{ca,rejectUnauthorized:true,servername:'localhost'}};
 const admin=new Pool({...targetConfig,user:userInfo().username,password:(await readFile(section+'/admin','utf8')).trim(),max:1});
 const targetPools=[];let app;
 try{
  const identity=await admin.query("select current_database() db,current_setting('cluster_name') cluster,to_regnamespace('auth')::text account");
  assert.deepEqual(identity.rows,[{db:'veyrost_studio',cluster:'studio-product-restore-fixture',account:null}]);
  // pg_dumpall deliberately omits role passwords. Mint new passwords only on
  // the fresh target for the same three fixture roles; do not grant new rights.
  for(const role of ['studio_collab_runtime_backend','studio_git_runtime_backend','studio_git_public_reader_backend']){
   const password=randomBytes(32).toString('hex');
   await admin.query("alter role "+role+" password '"+password+"'");
   targetPools.push(new Pool({...targetConfig,user:role,password}));
  }
  app=createStudioProductBackend({...options,collaborationPool:targetPools[0],nativePool:targetPools[1],publicGitPool:targetPools[2]});
  assert.deepEqual(await readProduct(app),expected,'source and restored ordinary product reads must be identical');
  console.log('PASS archive restore: second PostgreSQL 17 cluster, both companies, team role, assigned task, channel message, private Help with reply, six bidirectional isolation checks; synthetic fixture only');
 }finally{app?.stop();await Promise.all(targetPools.map(p=>p.end()));await admin.end();}
}
