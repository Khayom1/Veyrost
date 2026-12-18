import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createNativeGitApi,createNativeGitGrants} from '../studio/native-git-service.mjs';
import {nativeGitWorkspaceAction} from '../studio/native-git-workspace.mjs';

// Run against the same real TLS/SCRAM PostgreSQL fixture and stored bundles.
export async function nativeGitWorkspaceSmoke({store,a,b,active,repositoryId}){
 const snapshot=await store.get(a,repositoryId),revision=snapshot.revision;
 const ref='refs/heads/work',oid=snapshot.refs[ref];
 assert.match(oid,/^[0-9a-f]{40}$/);
 const base={action:'workspaceRead',repositoryId,revision,ref,oid};
 const api=createNativeGitApi({enabled:true,origin:'https://git.example.invalid',store,
  broker:createNativeGitGrants({store}),admit:async()=>true,
  verifyBrowserSession:async cookie=>cookie==='fixture=a'?a:cookie==='fixture=b'?b:null});
 const request=(actor,data,origin='https://studio.veyrost.com')=>api(new Request('https://studio.veyrost.com/api/native-git',{
  method:'POST',headers:{origin,'content-type':'application/json',cookie:'fixture='+actor},body:JSON.stringify(data)}));
 const get=async operation=>{
  const response=await request('a',{...base,...operation});assert.equal(response.status,200);return response.json();
 };
 const tree=await get({operation:'tree',path:'',offset:0});
 const file=tree.entries.find(row=>row.path==='binary.dat');assert.equal(file.kind,'file');
 const binary=await get({operation:'file',path:'binary.dat'});
 assert.equal(binary.binary,true);assert.equal(binary.text,null);
 const raw=await request('a',{...base,operation:'raw',path:'binary.dat'});
 assert.equal(raw.status,200);assert.equal(raw.headers.get('content-type'),'application/octet-stream');
 const bytes=Buffer.from(await raw.arrayBuffer());assert.deepEqual(bytes,Buffer.from([0,255,254,1,2,3,128,0]));
 assert.equal(raw.headers.get('x-veyrost-content-sha256'),createHash('sha256').update(bytes).digest('hex'));
 const history=await get({operation:'history',path:'binary.dat',offset:0});
 assert.ok(history.commits.some(row=>row.message.includes('Binary object retained')));
 const commit=await get({operation:'commit'});assert.equal(commit.commit.oid,oid);
 const checks=await get({operation:'commitChecks'});
 assert.equal(checks.revision,revision);assert.equal(checks.oid,oid);assert.equal(checks.ref,ref);
 assert.equal(checks.checks.format,'veyrost-commit-checks-v1');
 assert.equal(checks.checks.results[0].outcome,'pass');
 assert.equal((await request('b',{...base,operation:'commitChecks'})).status,403);
 const found=await get({operation:'search',query:'parallel branch'});assert.ok(found.matches.some(row=>row.path==='topic.txt'));
 assert.deepEqual((await get({operation:'search',query:'^NOT-A-REGEX.*'})).matches,[]);
 const initial=history.commits.at(-1)?.parents[0];
 if(initial){const diff=await get({operation:'compare',baseOid:initial});assert.ok(diff.diff.includes('binary.dat'))}
 assert.equal((await request('b',{...base,operation:'file',path:'README.md'})).status,403);
 assert.equal((await request('a',{...base,operation:'tree',path:'',offset:0},'https://other.example.invalid')).status,403);
 assert.equal((await request('a',{...base,revision:revision-1,operation:'tree',path:'',offset:0})).status,409);
 assert.equal((await request('a',{...base,operation:'raw',path:'../outside'})).status,400);
 active.delete(a.sessionId);
 try{assert.equal((await request('a',{...base,operation:'file',path:'README.md'})).status,403)}
 finally{active.add(a.sessionId)}
 let reads=0;
 const closing={...store,async get(...args){if(++reads===2)active.delete(a.sessionId);return store.get(...args)}};
 try{await assert.rejects(()=>nativeGitWorkspaceAction({store:closing,session:a,
  data:{...base,operation:'commitChecks'},stillAllowed:()=>true}),{code:'ACCESS_DENIED'})}
 finally{active.add(a.sessionId)}
 const after=await store.get(a,repositoryId);
 assert.equal(after.revision,revision);assert.equal(after.digest,snapshot.digest);assert.deepEqual(after.refs,snapshot.refs);
 console.log('PASS canonical workspace real PostgreSQL/Git tree, raw bytes, history, search, comparison, cross-owner/CSRF/revocation/stale denial and unchanged persistence');
}
