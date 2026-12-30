import assert from 'node:assert/strict';
import {createServer} from 'node:https';
import {Readable} from 'node:stream';
import {once} from 'node:events';
import {promisify} from 'node:util';
import {execFile} from 'node:child_process';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createGitGrants} from '../studio/git-grants.mjs';
import {createGitReader} from '../studio/git-read-service.mjs';

const exec=promisify(execFile);
export async function gitReadSmoke(makeStore,identity,repositoryId,advance,revokeFromAccount){
 const dir=await mkdtemp(join(tmpdir(),'git-acceptance-'));
 const cert=join(dir,'cert.pem'),key=join(dir,'key.pem'),ask=join(dir,'ask');
 let server,lastReply;
 try{
  await exec('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=127.0.0.1',
    '-addext','subjectAltName=IP:127.0.0.1','-keyout',key,'-out',cert]);
  await writeFile(ask,'#!/bin/sh\ncase "$1" in *Username*) echo studio;; *) echo "$STUDIO_LOCAL_GRANT";; esac\n',{mode:0o700});

  let handle,origin;
  server=createServer({key:await readFile(key),cert:await readFile(cert)},async(req,res)=>{
   try{
    const request=new Request(origin+req.url,{headers:req.headers,method:req.method,
     ...(req.method==='POST'?{body:Readable.toWeb(req),duplex:'half'}:{})});
    const result=await handle(request);
    res.writeHead(result.status,Object.fromEntries(result.headers));
    const body=Buffer.from(await result.arrayBuffer());
    lastReply={status:result.status,bytes:body.length,authenticated:req.headers.authorization?.startsWith('Basic ')===true};
    res.end(body);
   }catch{res.writeHead(500);res.end()}
  });
  server.listen(0,'127.0.0.1');await once(server,'listening');
  origin='https://127.0.0.1:'+server.address().port;
  const {control,authorize}=createGitGrants(origin);
  const store=makeStore(control);
  const {secret:token}=await store.execute(identity,{action:'git_grant',repositoryId});
  assert.ok(token);
  handle=createGitReader({origin,store,isolated:true,admit:async()=>true,authorize});
  const git=async(...args)=>(await exec('git',args,{cwd:dir,timeout:15000,env:{PATH:process.env.PATH,
   GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null',GIT_SSL_CAINFO:cert,HOME:dir,
   GIT_ASKPASS:ask,GIT_TERMINAL_PROMPT:'0',STUDIO_LOCAL_GRANT:token}})).stdout;
  const url=origin+'/git/'+repositoryId+'.git';
  await git('clone','--quiet',url,'repo');
  assert.equal(await readFile(join(dir,'repo/public/index.html'),'utf8'),'First');
  await advance();
  await git('-C','repo','fetch');
  await git('-C','repo','pull','--ff-only');
  assert.equal(await readFile(join(dir,'repo/public/index.html'),'utf8'),'Second');
  await git('-C','repo','fsck','--strict');
  await assert.rejects(git('-C','repo','push','origin','main'));
  await assert.rejects(git('ls-remote',origin+'/git/'+crypto.randomUUID()+'.git'));
  // The old Git token, server and repository URL must all stay the same. No
  // Git grant revoke may mask a failure to enforce upstream Account revocation.
  assert.match(await git('ls-remote',url),/refs\/heads\/main/);
  if(revokeFromAccount){
   await revokeFromAccount();
   assert.ok(await authorize(token),'Git credential remains issued; Account must deny it');
  }else assert.ok((await store.execute(identity,{action:'git_revoke',repositoryId})).ok);
  for(const args of [['ls-remote',url],['-C','repo','fetch']]){
   lastReply=undefined;
   await assert.rejects(git(...args));
   assert.deepEqual(lastReply,{status:revokeFromAccount?404:401,bytes:0,authenticated:true});
  }
  console.log('PASS TLS Git clone, fetch, fast-forward pull, fsck, wrong scope, push denial and revocation');
 }finally{server?.close();await rm(dir,{recursive:true,force:true})}
}
