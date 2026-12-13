import {createServer} from 'node:https';
import {once} from 'node:events';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {Readable} from 'node:stream';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import assert from 'node:assert/strict';
import {createReviewPush,reviewGrantEndpoint} from '../studio/git-review-push.mjs';

export async function reviewPushSmoke({root,a,b,store,created,active}){
 const {repositoryId,head}=created;
 const branch=await store.execute(a,{action:'branch',repositoryId,expectedRevision:1,name:'review',startCommit:head});
 assert.equal(branch.ok,true);
 const source=await store.execute(a,{action:'export_repository',repositoryId,expectedRevision:2});
 assert.equal(source.ok,true);
 let service,origin,requests=0;
 const cert=root+'/data/server.crt';
 const server=createServer({cert:await readFile(cert),key:await readFile(root+'/data/server.key')},async(req,res)=>{
  try{
   requests++;
   const result=await service.receive(new Request(origin+req.url,{headers:req.headers,method:req.method,body:Readable.toWeb(req),duplex:'half'}));
   res.writeHead(result.status);res.end();
  }catch{res.writeHead(500);res.end()}
 });
 server.listen(0,'127.0.0.1');await once(server,'listening');
 try{
  origin='https://127.0.0.1:'+server.address().port;
  service=createReviewPush({origin,admit:async()=>true,store,isolated:true});
  await assert.rejects(service.issue(a,repositoryId,'main'));
  await assert.rejects(service.issue(b,repositoryId,'review'));
  const browser=reviewGrantEndpoint({broker:service,admit:async()=>true,verifyBrowserSession:async cookie=>cookie==='fixture=a'?a:null});
  const request=(site,cookie='fixture=a')=>browser(new Request('https://studio.veyrost.com/api/review-grant',{
   method:'POST',headers:{cookie,origin:site,'content-type':'application/json'},
   body:JSON.stringify({action:'issue',repositoryId,name:'review'})}));
  assert.equal((await request('https://other.example.invalid')).status,403);
  assert.equal((await request('https://studio.veyrost.com','')).status,401);
  const response=await request('https://studio.veyrost.com');
  assert.equal(response.status,200);
  assert.match(response.headers.get('cache-control'),/no-store/);
  const {secret}=await response.json();
  const cwd=root+'/clone';
  await mkdir(cwd);
  const env={HOME:cwd,PATH:root+':'+process.env.PATH,GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null',
   GIT_TERMINAL_PROMPT:'0',NODE_EXTRA_CA_CERTS:cert};
  const git=(...args)=>promisify(execFile)('git',['-c','core.hooksPath=/dev/null',...args],{cwd,env,timeout:12000});
  // The disposable remote is the only code which knows this loopback address.
  await writeFile(root+'/git-remote-veyrost',`#!/usr/bin/env node
(async()=>{
 const {runHelper}=await import(${JSON.stringify(new URL('./studio-review-helper.mjs',import.meta.url).href)});
 await runHelper(process.argv[3],async body=>(await fetch('${origin}/review-push',{
  method:'POST',redirect:'error',headers:{Authorization:'Bearer '+process.env.FIXTURE_GRANT,'Content-Type':'application/json'},body})).status===204);
})().catch(()=>process.exitCode=1)
`,{mode:0o700});
  await git('init','--initial-branch=main','--template=');
  const child=execFile('git',['fast-import','--quiet'],{cwd,env,timeout:5000});
  child.stdin.end(source.stream);
  assert.equal((await once(child,'exit'))[0],0);
  await git('checkout','-f','review');
  await writeFile(cwd+'/a.txt','Салом\n');
  await git('add','a.txt');
  await git('-c','user.name=Fixture','-c','user.email=push@example.invalid','commit','--no-gpg-sign','-m','Review edit');
  const push=(spec,...flags)=>git('push',...flags,'veyrost::'+repositoryId,spec);
  env.FIXTURE_GRANT=secret;
  await assert.rejects(push('HEAD:refs/heads/main'));
  await assert.rejects(push('HEAD:refs/for/main'));
  await assert.rejects(push('+HEAD:refs/for/review'));
  await assert.rejects(push('HEAD:refs/for/review','--force'));
  await push('HEAD:refs/for/review','--dry-run');
  assert.equal(requests,0);
  await push('HEAD:refs/for/review');
  assert.equal(requests,1);
  await assert.rejects(push('HEAD:refs/for/review'));
  const get=()=>store.execute(a,{action:'get',repositoryId});
  const result=await get();
  assert.equal(result.revision,3);
  assert.equal(result.refs.find(r=>r.name==='main').head,head);
  const commitId=result.refs.find(r=>r.name==='review').head;
  const snap=await store.execute(a,{action:'snapshot',repositoryId,commitId});
  assert.equal(snap.workspace.files[0].source,'Салом\n');
  env.FIXTURE_GRANT=(await service.issue(a,repositoryId,'review')).secret;
  await assert.rejects(push('HEAD:refs/for/review')); // stale parent
  const submit=token=>service.receive(new Request(origin+'/review-push',{method:'POST',
   headers:{Authorization:'Bearer '+token,'content-type':'application/json'},
   body:JSON.stringify({repositoryId,name:'review',parent:commitId,message:'Another edit',files:[{path:'a.txt',source:'changed'}]})}));
  const revoked=await service.issue(a,repositoryId,'review');
  service.revoke(a.ownerId,repositoryId);
  assert.equal((await submit(revoked.secret)).status,401);
  const expired=await service.issue(a,repositoryId,'review');
  active.delete(a.sessionId);
  assert.equal((await submit(expired.secret)).status,403);
  active.add(a.sessionId);
  assert.equal((await get()).revision,3);
  console.log('PASS real Git push to review branch over TLS, UTF-8, dry run, protected refs, force denial, owner, replay, stale parent and revocation');
 }finally{server.closeAllConnections();server.close()}
}
