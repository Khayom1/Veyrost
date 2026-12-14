import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {mkdtemp,writeFile,mkdir,readFile,rm,access} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {decodeNativeImport,importBundleRefs,inspectNativeImport,nativeGitImportAction,validNativeImport,importLimits} from '../studio/native-git-import.mjs';
import {createNativeGitImportBackend} from '../studio/native-git-import-app.mjs';
import {initialGitRepository} from '../studio/native-git-process.mjs';
const exec=promisify(execFile),uuid=randomUUID();
const metadata={action:'create',requestId:uuid,expectedSubject:uuid,name:'Private fixture',digest:'a'.repeat(64),confirmation:'IMPORT PRIVATE Private fixture'};
const encode=(value,bundle=Buffer.alloc(0))=>{const data=Buffer.from(JSON.stringify(value)),head=Buffer.alloc(4);head.writeUInt32BE(data.length);return Buffer.concat([head,data,bundle]);};
test('binary envelope rejects coercion, authority fields, invalid UTF-8, lengths and extra bytes',()=>{
 assert.equal(validNativeImport(metadata),true);
 for(const change of [{role:'owner'},{ownerId:uuid},{requestId:[uuid]},{expectedSubject:[uuid]},{name:' space '},{name:'\0'},{digest:'A'.repeat(64)},{confirmation:'yes'}])
  assert.equal(validNativeImport({...metadata,...change}),false);
 for(const action of ['constructor','toString',{},null])assert.equal(validNativeImport({action}),false);
 assert.deepEqual(decodeNativeImport(encode({action:'list'})).data,{action:'list'});
 assert.throws(()=>decodeNativeImport(encode({action:'list'},Buffer.from('extra'))),{code:'INVALID_ARGUMENTS'});
 assert.throws(()=>decodeNativeImport(encode({action:'check'})),{code:'INVALID_ARGUMENTS'});
 assert.throws(()=>decodeNativeImport(Buffer.alloc(4)),{code:'INVALID_ARGUMENTS'});
 assert.throws(()=>decodeNativeImport(Buffer.alloc(importLimits.request+1)),{code:'INVALID_ARGUMENTS'});
 const bad=encode({action:'list'});bad[8]=255;
 assert.throws(()=>decodeNativeImport(bad),{code:'INVALID_ARGUMENTS'});
 const tooLong=encode({action:'list'});tooLong.writeUInt32BE(2049);
 assert.throws(()=>decodeNativeImport(tooLong),{code:'INVALID_ARGUMENTS'});
});
test('full bundle validation rejects corrupt/truncated packs and every unsupported ref/format without rewriting',async()=>{
 const source=await initialGitRepository(),before=Buffer.from(source.bundle);
 assert.deepEqual(importBundleRefs(source.bundle),source.refs);
 const result=await inspectNativeImport(source.bundle);
 assert.equal(result.digest,createHash('sha256').update(source.bundle).digest('hex'));assert.deepEqual(result.refs,source.refs);
 assert.deepEqual(source.bundle,before);
 for(const bytes of [source.bundle.subarray(0,16),source.bundle.subarray(0,-1),Buffer.alloc(32)])
  assert.throws(()=>importBundleRefs(bytes),{code:'INVALID_BUNDLE'});
 const corrupt=Buffer.from(source.bundle);corrupt[corrupt.length-1]^=1;
 assert.throws(()=>importBundleRefs(corrupt),{code:'INVALID_BUNDLE'});
 const end=source.bundle.indexOf('\n\n'),pack=source.bundle.subarray(end+2),oid=source.refs['refs/heads/main'];
 const wrap=header=>Buffer.concat([Buffer.from(header+'\n\n'),pack]);
 for(const header of ['# v3 git bundle\n'+oid+' refs/heads/main','# v2 git bundle\n-'+oid+' prerequisite\n'+oid+' refs/heads/main',
  '# v2 git bundle\n'+oid+' refs/heads/main\n'+oid+' refs/tags/v1',
  '# v2 git bundle\n'+oid+' refs/heads/Main','# v2 git bundle\n'+oid+' refs/heads/only-feature',
  '# v2 git bundle\n'+oid+' refs/heads/main\n'+'b'.repeat(40)+' HEAD'])
  assert.throws(()=>importBundleRefs(wrap(header)),{code:'UNSUPPORTED_BUNDLE'});
 assert.throws(()=>importBundleRefs(wrap('# v2 git bundle\n'+oid+' refs/heads/main\n'+oid+' refs/heads/main')),{code:'INVALID_BUNDLE'});
 await assert.rejects(()=>inspectNativeImport(wrap('# v2 git bundle\n'+'b'.repeat(40)+' refs/heads/main')),{code:'INVALID_BUNDLE'});
});
test('actual full Git import preserves original binary/merge/branch OIDs and never runs repository hooks or filters',async()=>{
 const root=await mkdtemp(join(tmpdir(),'native-import-git-'));
 const git=async args=>(await exec('git',['-c','credential.helper=','-c','core.hooksPath=/dev/null',...args],{cwd:root,encoding:'buffer',
  env:{PATH:process.env.PATH,GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null',GIT_ALLOW_PROTOCOL:'file',GIT_TERMINAL_PROMPT:'0',
   GIT_AUTHOR_NAME:'Original import author',GIT_AUTHOR_EMAIL:'original@example.invalid',GIT_COMMITTER_NAME:'Original import author',GIT_COMMITTER_EMAIL:'original@example.invalid'}})).stdout;
 try{
  await git(['init','-q','--initial-branch=main']);
  await mkdir(join(root,'.githooks'));await writeFile(join(root,'.githooks','pre-commit'),'#!/bin/sh\ntouch '+join(root,'unexpected-hook')+'\n');
  await writeFile(join(root,'.gitattributes'),'*.dat filter=untrusted diff=untrusted\n');
  const binary=Buffer.from([0,255,1,0,128]);await writeFile(join(root,'binary.dat'),binary);await writeFile(join(root,'README.md'),'Original root\n');
  await git(['add','.']);await git(['commit','-qm','Original root']);
  await git(['checkout','-qb','feature']);await writeFile(join(root,'feature.txt'),'Original feature\n');await git(['add','.']);await git(['commit','-qm','Original feature']);
  const feature=(await git(['rev-parse','HEAD'])).toString().trim();
  await git(['checkout','-q','main']);await writeFile(join(root,'main.txt'),'Divergent main\n');await git(['add','.']);await git(['commit','-qm','Original main']);
  await git(['merge','--no-ff','feature','-m','Original merge']);
  const main=(await git(['rev-parse','HEAD'])).toString().trim(),blob=(await git(['rev-parse','HEAD:binary.dat'])).toString().trim();
  await git(['bundle','create','--version=2','source.bundle','--all']);
  const bundle=await readFile(join(root,'source.bundle')),copy=Buffer.from(bundle),result=await inspectNativeImport(bundle);
  assert.deepEqual(result.refs,{'refs/heads/feature':feature,'refs/heads/main':main});assert.deepEqual(bundle,copy);
  assert.match((await git(['cat-file','-p',main])).toString(),new RegExp('parent '+feature));assert.deepEqual(await git(['cat-file','blob',blob]),binary);
  await assert.rejects(()=>access(join(root,'unexpected-hook')));
  const end=bundle.indexOf('\n\n'),wrong=Buffer.concat([Buffer.from('# v2 git bundle\n'+blob+' refs/heads/main\n\n'),bundle.subarray(end+2)]);
  await assert.rejects(()=>inspectNativeImport(wrong),{code:'INVALID_BUNDLE'});
 }finally{await rm(root,{recursive:true,force:true});}
});
test('imports require live proof before validation and never accept a stale digest or actor claim',async()=>{
 const source=await initialGitRepository(),session={ownerId:randomUUID(),sessionId:randomUUID(),mfaAt:Date.now(),expiresAt:Date.now()+120000,aal:'aal2',anonymous:false,revoked:false};
 let calls=0;
 const store={run:async(_s,d)=>{calls++;if(d.action!=='check')throw Error('Unexpected persistence');return {ready:true};}};
 await assert.rejects(()=>nativeGitImportAction({store,session,data:{...metadata,expectedSubject:session.ownerId,digest:'b'.repeat(64)},bundle:source.bundle,stillAllowed:()=>true}),{code:'CONFLICT'});
 assert.equal(calls,1);
 await assert.rejects(()=>nativeGitImportAction({store,session,data:{...metadata,expectedSubject:randomUUID()},bundle:source.bundle,stillAllowed:()=>true}),{code:'ACCOUNT_CHANGED'});
 assert.equal(calls,1);
 await assert.rejects(()=>nativeGitImportAction({store,session:{...session,revoked:true},data:{action:'inspect'},bundle:source.bundle,stillAllowed:()=>true}),{code:'ACCESS_DENIED'});
 assert.equal(calls,1);
 await assert.rejects(()=>nativeGitImportAction({store,session,data:{...metadata,ownerId:session.ownerId},bundle:source.bundle,stillAllowed:()=>true}),{code:'INVALID_ARGUMENTS'});
});
test('HTTP activation, CSRF, admission and hostile callback failures are bounded before database access',async()=>{
 const request=()=>new Request('https://studio.veyrost.com/api/native-import',{method:'POST',headers:{origin:'https://studio.veyrost.com','content-type':'application/vnd.veyrost.git-import'},body:encode({action:'list'})});
 for(const flag of [false,'true',1,{},null])assert.equal((await createNativeGitImportBackend({enabled:flag}).fetch(request())).status,503);
 let connects=0;
 const options={enabled:true,isolated:true,pool:{options:{max:2,connectionTimeoutMillis:5000,query_timeout:6500},connect:async()=>{connects++;throw Error('Unexpected SQL');}},
  gateway:{verifyBrowserSession:async()=>null,verifyLiveSession:async()=>false},admit:async()=>true};
 assert.throws(()=>createNativeGitImportBackend({...options,isolated:false}));
 assert.equal((await createNativeGitImportBackend(options).fetch(request())).status,401);
 const cross=new Request(request(),{headers:{origin:'https://other.invalid','content-type':'application/vnd.veyrost.git-import'}});
 assert.equal((await createNativeGitImportBackend(options).fetch(cross)).status,403);
 for(const v of [false,'true',1,{},null])assert.equal((await createNativeGitImportBackend({...options,admit:async()=>v}).fetch(request())).status,429);
 for(const error of [{code:'constructor'},Object.create({code:'toString'}),{get code(){throw Error('Getter')}}]){
  const app=createNativeGitImportBackend({...options,admit:async()=>{throw error;}});
  const result=await app.fetch(request());assert.equal(result.status,503);assert.deepEqual(await result.json(),{error:'UNAVAILABLE'});
 }
 assert.equal(connects,0);
});
test('timed-out admission retains bounded underlying slots and stop drains safely',async()=>{
 const sessions=[],pending=[];
 const app=createNativeGitImportBackend({enabled:true,isolated:true,pool:{options:{max:2,connectionTimeoutMillis:5000,query_timeout:6500},connect:async()=>{throw Error('No SQL');}},
  gateway:{verifyBrowserSession:async()=>{sessions.push(1);return null;},verifyLiveSession:async()=>false},
  admit:()=>new Promise(resolve=>pending.push(resolve))});
 const request=()=>new Request('https://studio.veyrost.com/api/native-import',{method:'POST',headers:{origin:'https://studio.veyrost.com','content-type':'application/vnd.veyrost.git-import'},body:encode({action:'list'})});
 for(let n=0;n<2;n++){
  const pair=await Promise.all([app.fetch(request()),app.fetch(request())]);assert.deepEqual(pair.map(r=>r.status),[503,503]);
 }
 assert.equal(app.pendingHostWork,4);assert.equal(app.activeRequests,0);
 assert.equal((await app.fetch(request())).status,503);assert.equal(app.pendingHostWork,4);assert.equal(sessions.length,0);
 app.stop();assert.equal((await app.fetch(request())).status,503);for(const resolve of pending)resolve(true);
 await new Promise(resolve=>setTimeout(resolve,0));assert.equal(app.pendingHostWork,0);
});
