import test, {before, after} from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {mkdtemp, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID, createHash} from 'node:crypto';
import {nativeGitWorkspaceRead} from '../studio/native-git-process.mjs';
import {nativeGitWorkspaceAction} from '../studio/native-git-workspace.mjs';

let root, snapshot, baseOid, mainOid, sideOid, invalidOid;
const binary=Buffer.from([0,255,254,10,60,115,99,114,105,112,116,62]);
const literal=Buffer.from('literal pathspec fixture\n');
const repositoryId=randomUUID();
const identity=()=>({ownerId:randomUUID(),sessionId:randomUUID(),aal:'aal2',
  anonymous:false,revoked:false,mfaAt:Date.now(),expiresAt:Date.now()+240000});
let git;
before(async()=>{
  root=await mkdtemp(join(tmpdir(),'studio-workspace-security-'));
  const env={PATH:'/usr/local/bin:/usr/bin:/bin',HOME:root,GIT_CONFIG_NOSYSTEM:'1',
    GIT_CONFIG_GLOBAL:'/dev/null',GIT_TERMINAL_PROMPT:'0',GIT_ALLOW_PROTOCOL:'',
    GIT_AUTHOR_NAME:'Workspace fixture',GIT_AUTHOR_EMAIL:'fixture@example.invalid',
    GIT_COMMITTER_NAME:'Workspace fixture',GIT_COMMITTER_EMAIL:'fixture@example.invalid'};
  git=(args,input)=>new Promise((resolve,reject)=>{
    const child=execFile('git',['-c','core.hooksPath=/dev/null','-c','gc.auto=0',...args],
      {cwd:root,env,encoding:'buffer',timeout:10000,maxBuffer:4*1024*1024},
      (error,stdout)=>error?reject(Error('Workspace fixture Git failed')):resolve(stdout));
    child.stdin.on('error',()=>{});child.stdin.end(input);
  });
  const oid=async(args,input)=>(await git(args,input)).toString('ascii').trim();
  const blob=bytes=>oid(['hash-object','-w','--stdin'],bytes);
  const tree=entries=>oid(['mktree','-z'],Buffer.concat(entries.map(([mode,type,id,name])=>
    Buffer.concat([Buffer.from(mode+' '+type+' '+id+'\t'),Buffer.isBuffer(name)?name:Buffer.from(name),Buffer.from([0])]))));
  const commit=(treeId,parents,message)=>oid(['commit-tree',treeId,...parents.flatMap(p=>['-p',p])],message+'\n');
  await git(['init','--bare','--template=','--initial-branch=main','.']);
  const readme=await blob(Buffer.from('# Literal source\n<script>throw Error("must not execute")</script>\nliteral search: [x].*\n'));
  const firstTree=await tree([['100644','blob',readme,'README.md']]);
  baseOid=await commit(firstTree,[],'Original root');
  const childTree=await tree([['100644','blob',await blob(Buffer.from('nested file\n')),'file.txt']]);
  const mainTree=await tree([
    ['100644','blob',readme,'README.md'],
    ['100644','blob',await blob(binary),'binary.dat'],
    ['100644','blob',await blob(literal),':(glob)*'],
    ['120000','blob',await blob(Buffer.from('../../etc/passwd')),'outside-link'],
    ['160000','commit',baseOid,'external-module'],
    ['040000','tree',childTree,'directory']
  ]);
  mainOid=await commit(mainTree,[baseOid],'Canonical main');
  const sideTree=await tree([['100644','blob',await blob(Buffer.from('SIDE ONLY PRIVATE SOURCE\n')),'side.txt']]);
  sideOid=await commit(sideTree,[baseOid],'Other branch');
  const badTree=await tree([['100644','blob',readme,Buffer.from([0xff])]]);
  invalidOid=await commit(badTree,[baseOid],'Invalid UTF-8 path');
  const refs={'refs/heads/main':mainOid,'refs/heads/side':sideOid,'refs/heads/invalid':invalidOid};
  for(const [ref,id] of Object.entries(refs))await git(['update-ref',ref,id]);
  await git(['bundle','create','--version=2','fixture.bundle','--all']);
  const bundle=await readFile(join(root,'fixture.bundle'));
  snapshot={repositoryId,name:'Workspace security fixture',revision:1,archived:false,
    bundle,digest:createHash('sha256').update(bundle).digest('hex'),refs};
});
after(async()=>{if(root)await rm(root,{recursive:true,force:true});});
const request=(operation,extra={})=>({action:'workspaceRead',repositoryId,revision:1,
  ref:'refs/heads/main',oid:mainOid,operation,...extra});
const storeOf=value=>({async get(){return value;}});

test('workspace admission rejects injected authority, revision syntax and path traversal before reading storage',async()=>{
  let reads=0;
  const store={async get(){reads++;throw Error('Invalid admission reached storage');}};
  const session=identity();
  const data=request('file',{path:'README.md'});
  const cases=[
    {...data,ownerId:randomUUID()},{...data,role:'owner'},
    {...request('tree',{path:'README.md',offset:0}),operation:['tree']},
    {...data,repositoryId:'invalid'},{...data,revision:0},{...data,revision:129},
    {...data,oid:mainOid+'^{tree}'},{...data,ref:'HEAD'},
    {...data,path:'../README.md'},{...data,path:'/README.md'},{...data,path:'x/../README.md'},
    {...data,path:'.git/config'},{...data,path:'x/.GIT/config'},{...data,path:'x\\README.md'},
    {...data,path:'x//README.md'},{...data,path:'x/./README.md'},{...data,path:'x\u0000y'},
    {...data,path:'\ud800'},{...data,path:'x\nREADME.md'},
    request('tree',{path:'',offset:-1}),request('history',{path:'',offset:2049}),
    request('search',{query:''}),request('search',{query:'a'.repeat(129)}),
    request('constructor'),request('toString'),request('__proto__'),
    request('compare',{baseOid:baseOid+'~1'})
  ];
  for(const value of cases)await assert.rejects(()=>nativeGitWorkspaceAction({store,session,data:value,stillAllowed:()=>true}));
  assert.equal(reads,0,'Invalid client arguments must not reach the database');
});

test('workspace refuses a sibling commit or comparison base outside the selected pinned history',async()=>{
  await assert.rejects(()=>nativeGitWorkspaceRead(snapshot,request('commit',{oid:sideOid})));
  await assert.rejects(()=>nativeGitWorkspaceRead(snapshot,request('compare',{baseOid:sideOid})));
  await assert.doesNotReject(()=>nativeGitWorkspaceRead(snapshot,request('commit',{oid:baseOid})));
});

test('canonical raw downloads retain binary bytes and treat pathspec-looking names literally',async()=>{
  const session=identity(),store=storeOf(snapshot);
  for(const [path,expected] of [['binary.dat',binary],[':(glob)*',literal]]){
    const response=await nativeGitWorkspaceAction({store,session,data:request('raw',{path}),stillAllowed:()=>true});
    assert.ok(response instanceof Response);
    assert.equal(response.headers.get('content-type'),'application/octet-stream');
    assert.equal(response.headers.get('x-content-type-options'),'nosniff');
    assert.match(response.headers.get('cache-control'),/no-store/);
    assert.match(response.headers.get('content-disposition'),/^attachment; /);
    assert.equal(response.headers.get('x-veyrost-content-sha256'),createHash('sha256').update(expected).digest('hex'));
    const expectedOid=createHash('sha1').update(Buffer.from('blob '+expected.length+'\0')).update(expected).digest('hex');
    assert.equal(response.headers.get('x-veyrost-git-oid'),expectedOid);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()),expected);
  }
});

test('workspace cannot dereference symlinks or submodules as source files',async()=>{
  for(const operation of ['file','raw']){
    for(const path of ['outside-link','external-module','outside-link/passwd','external-module/README.md']){
      await assert.rejects(()=>nativeGitWorkspaceRead(snapshot,request(operation,{path})));
    }
  }
});

test('tree rejects invalid UTF-8 filenames instead of silently inventing replacement paths',async()=>{
  await assert.rejects(()=>nativeGitWorkspaceRead(snapshot,request('tree',{ref:'refs/heads/invalid',oid:invalidOid,path:'',offset:0})));
});

test('late session revocation or repository mutation prevents releasing prepared source',async()=>{
  const data=request('raw',{path:'binary.dat'}),session=identity();
  let reads=0;
  const revoked={async get(){if(++reads===2)throw Object.assign(Error('Session revoked'),{code:'ACCESS_DENIED'});return snapshot;}};
  await assert.rejects(()=>nativeGitWorkspaceAction({store:revoked,session,data,stillAllowed:()=>true}),{code:'ACCESS_DENIED'});
  assert.equal(reads,2);
  for(const field of ['revision','digest','ref']){
    let checks=0;
    const changed={...snapshot,...(field==='revision'?{revision:2}:field==='digest'?{digest:'0'.repeat(64)}:
      {refs:{...snapshot.refs,'refs/heads/main':sideOid}})};
    const store={async get(){return ++checks===1?snapshot:changed;}};
    await assert.rejects(()=>nativeGitWorkspaceAction({store,session,data,stillAllowed:()=>true}));
    assert.equal(checks,2);
  }
});

test('cancelled workspace requests never read storage and a late cancellation returns no raw source',async()=>{
  const data=request('raw',{path:'binary.dat'}),session=identity();
  let reads=0;
  const store={async get(){reads++;return snapshot;}};
  await assert.rejects(()=>nativeGitWorkspaceAction({store,session,data,stillAllowed:()=>false}));
  assert.equal(reads,0);
  let allowed=true;
  const late={async get(){reads++;if(reads===2)allowed=false;return snapshot;}};
  await assert.rejects(()=>nativeGitWorkspaceAction({store:late,session,data,stillAllowed:()=>allowed}));
  assert.equal(reads,2);
});

test('tree, history and search operate on literal canonical paths and preserve original provenance',async()=>{
  const tree=await nativeGitWorkspaceRead(snapshot,request('tree',{path:'',offset:0}));
  assert.equal(tree.entries.find(e=>e.path==='outside-link').kind,'symlink');
  assert.equal(tree.entries.find(e=>e.path==='external-module').kind,'submodule');
  assert.equal(tree.entries.find(e=>e.path==='directory').kind,'directory');
  assert.equal(tree.entries.some(e=>e.path==='directory/file.txt'),false);
  const nested=await nativeGitWorkspaceRead(snapshot,request('tree',{path:'directory',offset:0}));
  assert.deepEqual(nested.entries.map(e=>e.path),['directory/file.txt']);
  const history=await nativeGitWorkspaceRead(snapshot,request('history',{path:':(glob)*',offset:0}));
  assert.deepEqual(history.commits.map(c=>c.oid),[mainOid]);
  const search=await nativeGitWorkspaceRead(snapshot,request('search',{query:'[x].*'}));
  assert.deepEqual(search.matches.map(({path,line,text})=>({path,line,text})),
    [{path:'README.md',line:3,text:'literal search: [x].*'}]);
  assert.deepEqual((await nativeGitWorkspaceRead(snapshot,request('search',{query:'absent-fixture-value'}))).matches,[]);
  const file=await nativeGitWorkspaceRead(snapshot,request('file',{path:'binary.dat'}));
  assert.equal(file.binary,true);
  assert.equal(file.renderable,false);
  assert.equal(file.text,null);
  const details=await nativeGitWorkspaceRead(snapshot,request('commit'));
  assert.equal(details.commit.oid,mainOid);
  assert.deepEqual(details.commit.parents,[baseOid]);
  assert.equal(details.commit.author.name,'Workspace fixture');
});

test('workspace reads share the native process admission limit and release it after completion',async()=>{
  const data=request('tree',{path:'',offset:0});
  const running=[nativeGitWorkspaceRead(snapshot,data),nativeGitWorkspaceRead(snapshot,data)];
  await assert.rejects(()=>nativeGitWorkspaceRead(snapshot,data),{code:'BUSY'});
  assert.equal((await Promise.all(running)).length,2);
  await assert.doesNotReject(()=>nativeGitWorkspaceRead(snapshot,data));
});
