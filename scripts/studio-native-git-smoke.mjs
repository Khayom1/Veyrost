// Real native Git over loopback TLS. Identities are disposable fixture sessions.
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createServer} from 'node:https';
import {request as httpsRequest} from 'node:https';
import {createNativeGitGrants,createNativeGitService,createNativeGitApi} from '../studio/native-git-service.mjs';
import {gitLimits} from '../studio/native-git-pack.mjs';
import {nativeGitReviewSmoke} from './studio-native-git-review-smoke.mjs';

function command(file,args,{cwd,env,input}={}){
 return new Promise((resolve,reject)=>{
  const child=execFile(file,args,{cwd,env,encoding:'buffer',timeout:20000,maxBuffer:8*1024*1024},
   (error,stdout,stderr)=>error?reject(Error('Fixture command rejected: '+file+' '+args.filter(a=>!a.startsWith('http.')).join(' ')+' '+stderr.toString().slice(0,1500))):resolve(stdout));
  child.stdin.on('error',()=>{});child.stdin.end(input);
 });
}
export async function nativeGitSmoke({store,a,b,active,report=()=>{}}){
 const root=await mkdtemp(join(tmpdir(),'studio-git-acceptance-'));
 let server;
 try{
  await command('openssl',['req','-x509','-nodes','-newkey','rsa:2048','-days','1',
   '-keyout',join(root,'key'),'-out',join(root,'cert'),'-subj','/CN=localhost',
   '-addext','subjectAltName=DNS:localhost,IP:127.0.0.1']);
  const [key,cert]=await Promise.all([readFile(join(root,'key')),readFile(join(root,'cert'))]);
  let handler,beforeCommit;
  const writes={...store,async commit(...args){if(beforeCommit){const fn=beforeCommit;beforeCommit=null;fn()}return store.commit(...args)}};
  let broker=createNativeGitGrants({store});
  server=createServer({key,cert},async(req,res)=>{
   try{
    const chunks=[];let size=0;
    for await(const chunk of req){size+=chunk.length;if(size>gitLimits.input){res.writeHead(413).end();return}chunks.push(chunk)}
    const response=await handler(new Request(origin+req.url,{method:req.method,headers:req.headers,
     ...(['GET','HEAD'].includes(req.method)?{}:{body:Buffer.concat(chunks)})}));
    res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
   }catch{res.writeHead(503).end()}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const origin='https://127.0.0.1:'+server.address().port;
  const setup=()=>{
   handler=createNativeGitService({enabled:true,isolated:true,origin,store:writes,broker,admit:async()=>true});
   return createNativeGitApi({enabled:true,origin,store,broker,admit:async()=>true,
    verifyBrowserSession:async cookie=>cookie==='fixture=a'?a:cookie==='fixture=b'?b:null});
  };
  let api=setup();
  async function controlResponse(user,data){
   return api(new Request('https://studio.veyrost.com/api/native-git',{method:'POST',
    headers:{origin:'https://studio.veyrost.com','content-type':'application/json',cookie:'fixture='+user},body:JSON.stringify(data)}));
  }
  async function control(user,data,expected=200){
   const response=await controlResponse(user,data);
   if(Array.isArray(expected)){
    assert.ok(expected.includes(response.status));return {status:response.status};
   }
   assert.equal(response.status,expected,'Control action '+data.action);
   return expected===200?response.json():null;
  }
  const created=await control('a',{action:'create',name:'Native fixture A'}),id=created.repositoryId;
  const other=await control('b',{action:'create',name:'Native fixture B'});
  assert.deepEqual((await control('a',{action:'list'})).repositories.map(r=>r.repositoryId),[id]);
  assert.deepEqual((await control('b',{action:'list'})).repositories.map(r=>r.repositoryId),[other.repositoryId]);
  const grant=(who,repositoryId,scope,ref=null)=>control(who,{action:'grant',repositoryId,scope,ref});
  await control('b',{action:'grant',repositoryId:id,scope:'read',ref:null},403);
  await control('a',{action:'grant',repositoryId:id,scope:'write',ref:'refs/heads/main'},403);
  const remote=origin+'/git/'+id+'.git';
  const client=join(root,'client'),fresh=join(root,'fresh');
  const baseEnv={PATH:process.env.PATH,HOME:root,GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null',
   GIT_TERMINAL_PROMPT:'0',GIT_AUTHOR_NAME:'Fixture author',GIT_AUTHOR_EMAIL:'author@example.invalid',
   GIT_COMMITTER_NAME:'Fixture committer',GIT_COMMITTER_EMAIL:'committer@example.invalid'};
  async function git(cwd,args,secret){
   const env={...baseEnv};
   if(secret){env.GIT_CONFIG_COUNT='1';env.GIT_CONFIG_KEY_0='http.extraHeader';env.GIT_CONFIG_VALUE_0='Authorization: Basic '+Buffer.from('studio:'+secret).toString('base64')}
   return command('git',['-c','credential.helper=','-c','core.hooksPath=/dev/null','-c','http.sslCAInfo='+join(root,'cert'),...args],{cwd,env});
  }
  const read=await grant('a',id,'read');
  await git(root,['clone','--quiet',remote,client],read.secret);
  const initial=await store.get(a,id);
  assert.equal((await git(client,['rev-parse','HEAD'])).toString().trim(),initial.refs['refs/heads/main']);
  await git(client,['checkout','-b','work']);
  const binary=Buffer.from([0,255,254,1,2,3,128,0]);
  await writeFile(join(client,'binary.dat'),binary);
  await git(client,['add','binary.dat']);await git(client,['commit','-m','Binary object retained']);
  await git(client,['checkout','-b','topic','main']);
  await writeFile(join(client,'topic.txt'),'parallel branch\n');
  await git(client,['add','topic.txt']);await git(client,['commit','-m','Parallel history']);
  await git(client,['checkout','work']);await git(client,['merge','--no-ff','topic','-m','Merge retained']);
  const pushed=(await git(client,['rev-parse','HEAD'])).toString().trim();
  const raw=await git(client,['cat-file','commit',pushed]);
  assert.equal(raw.toString().split('\n').filter(line=>line.startsWith('parent ')).length,2);
  await assert.rejects(()=>git(client,['push',remote,'HEAD:refs/heads/work'],read.secret));
  const write=await grant('a',id,'write','refs/heads/work');
  await git(client,['push',remote,'HEAD:refs/heads/work'],write.secret);
  assert.equal((await store.get(a,id)).refs['refs/heads/work'],pushed);
  const readAfter=await grant('a',id,'read');
  await git(root,['clone','--quiet',remote,fresh],readAfter.secret);
  assert.deepEqual(await git(fresh,['cat-file','commit',pushed]),raw);
  assert.deepEqual(await git(fresh,['show',pushed+':binary.dat']),binary);
  await git(fresh,['fsck','--strict']);
  const bToken=await grant('b',other.repositoryId,'read');
  await assert.rejects(()=>git(root,['ls-remote',remote],bToken.secret));
  report('PASS native Git TLS clone, binary and merge push, exact OIDs, fsck and two-owner isolation');

  // Independent clients race against the same durable ref and revision.
  await git(fresh,['checkout','-b','work','origin/work']);
  for(const [dir,text] of [[client,'first'],[fresh,'second']]){
   await writeFile(join(dir,'race.txt'),text);await git(dir,['add','race.txt']);await git(dir,['commit','-m',text]);
  }
  const [one,two]=await Promise.all([grant('a',id,'write','refs/heads/work'),grant('a',id,'write','refs/heads/work')]);
  const raced=await Promise.allSettled([git(client,['push',remote,'HEAD:refs/heads/work'],one.secret),git(fresh,['push',remote,'HEAD:refs/heads/work'],two.secret)]);
  assert.equal(raced.filter(r=>r.status==='fulfilled').length,1);
  const afterRace=await store.get(a,id);
  assert.equal(afterRace.revision,3);
  const currentRead=await grant('a',id,'read');
  await git(client,['fetch',remote,'refs/heads/work'],currentRead.secret);
  await git(client,['reset','--hard','FETCH_HEAD']);
  const live=await grant('a',id,'read');
  active.delete(a.sessionId);
  await assert.rejects(()=>git(root,['ls-remote',remote],live.secret));
  active.add(a.sessionId);
  report('PASS native Git concurrent CAS has one winner and revoked Account session is denied');

  // A revoke arriving during native preparation must cancel the DB mutation.
  await writeFile(join(client,'revoke.txt'),'not committed remotely');
  await git(client,['add','revoke.txt']);await git(client,['commit','-m','Revoke during preparation']);
  const revoking=await grant('a',id,'write','refs/heads/work');
  beforeCommit=()=>broker.revoke(a.ownerId,id);
  await assert.rejects(()=>git(client,['push',remote,'HEAD:refs/heads/work'],revoking.secret));
  assert.equal((await store.get(a,id)).revision,afterRace.revision);
  await git(client,['reset','--hard',afterRace.refs['refs/heads/work']]);
  const deletion=await grant('a',id,'write','refs/heads/work');
  await assert.rejects(()=>git(client,['push',remote,':refs/heads/work'],deletion.secret));
  const forced=await grant('a',id,'write','refs/heads/work');
  await assert.rejects(()=>git(client,['push','--force',remote,'main:refs/heads/work'],forced.secret));
  assert.equal((await store.get(a,id)).revision,afterRace.revision);
  await writeFile(join(client,'oversize.txt'),Buffer.alloc(gitLimits.object+1,65));
  await git(client,['add','oversize.txt']);await git(client,['commit','-m','Oversize highly compressed object']);
  const oversize=await grant('a',id,'write','refs/heads/work');
  await assert.rejects(()=>git(client,['push',remote,'HEAD:refs/heads/work'],oversize.secret));
  assert.equal((await store.get(a,id)).revision,afterRace.revision);
  report('PASS native Git in-flight revocation, protected main, force/delete and decompression quota denial');

  // A new broker/process can reconstruct every accepted byte from the store.
  broker=createNativeGitGrants({store});api=setup();
  await assert.rejects(()=>git(root,['ls-remote',remote],currentRead.secret));
  const restarted=await grant('a',id,'read');
  const refs=(await git(root,['ls-remote',remote],restarted.secret)).toString();
  assert.ok(refs.includes(afterRace.refs['refs/heads/work']+'\trefs/heads/work'));
  const denied=await api(new Request('https://studio.veyrost.com/api/native-git',{method:'POST',
   headers:{origin:'https://evil.example.invalid','content-type':'application/json',cookie:'fixture=a'},body:'{"action":"list"}'}));
  assert.equal(denied.status,403);
  const direct=await new Promise((resolve,reject)=>{
   const req=httpsRequest(remote+'/info/refs?service=git-upload-pack',{ca:cert,headers:{Cookie:'fixture=a'}},res=>{res.resume();res.on('end',()=>resolve(res.statusCode))});
   req.on('error',reject);req.end();
  });
  assert.equal(direct,404);
  report('PASS native Git persisted history after broker restart, CSRF and cookie isolation');
  if(typeof store.openPull==='function')return await nativeGitReviewSmoke({store,a,b,active,id,client,git,grant,remote,control,controlResponse,report});
  return {repositoryId:id,revision:afterRace.revision};
 }finally{if(server)await new Promise(resolve=>server.close(resolve));await rm(root,{recursive:true,force:true})}
}
