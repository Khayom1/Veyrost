import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import worker from '../studio/ide-worker.mjs';
import {credentialFindings} from '../studio/credential-preflight.mjs';
const origin='https://studio.veyrost.com';
const req=(path,options)=>new Request(origin+path,options);
const env={STUDIO_GITHUB_APP_ID:'1',STUDIO_GITHUB_INSTALLATION_ID:'2',STUDIO_GITHUB_REPO_ID:'3',STUDIO_GITHUB_PKCS8_BASE64:'fixture-not-a-key',STUDIO_GITHUB_REPO:'Khayom1/PrivateStudioFixture'};
const headers={origin,'content-type':'application/json',authorization:'Bearer fixture-token'};
const id='11111111-1111-4111-8111-111111111111';
const valid={slot:1,revision:1,projectId:id};
test('served browser and server credential preflight share identical source and behavior',async()=>{
 const js=await (await worker.fetch(req('/studio.js'),{})).text();
 const source=readFileSync(new URL('../studio/credential-preflight.mjs',import.meta.url),'utf8').replace('export function','function').trim();
 assert.ok(js.startsWith(source+'\n'));
 const browser=new Function(source+';return credentialFindings')();
 for(const files of [[{path:'.netrc',source:''}],[{path:'src/a.js',source:'const a=1'}],[{path:'.npmrc',source:'_auth=fixture'}],[{path:'x/../a',source:''}],[{path:'config',source:'sk-'+'proj-'+'x'.repeat(25)}]])assert.deepEqual(browser(files),credentialFindings(files));
});
test('new cloud repository, vault and MCP candidates are not exposed by production Worker',async()=>{
 for(const path of ['/api/cloud-repository','/api/vault','/mcp','/mcp/review','/.well-known/oauth-protected-resource/mcp','/oauth/token','/studio/cloud-repository-candidate.sql','/studio/mcp-storage-candidate.sql']){
  const r=await worker.fetch(req(path),{});assert.equal(r.status,404,path);
  assert.equal(r.headers.get('cache-control'),'no-store');
  assert.match(r.headers.get('x-robots-tag'),/noindex/);
 }
 assert.equal((await worker.fetch(req('/github/marketplace/webhook',{method:'POST'}),{})).status,503);
 assert.equal((await worker.fetch(req('/api/git/commit',{method:'POST',headers,body:JSON.stringify(valid)}),{})).status,503);
});
test('Git selector rejects malformed, oversized, invalid UTF-8 and extra fields before network',async()=>{
 const original=globalThis.fetch;let calls=0;
 globalThis.fetch=async()=>{calls++;throw Error('unexpected network')};
 try{
  const cases=[
   [new Request(origin+'/api/git/commit',{method:'POST',headers:{...headers,'content-type':'text/plain'},body:'{}'}),415],
   [req('/api/git/commit',{method:'POST',headers:{...headers,'content-length':'bad'},body:'{}'}),400],
   [req('/api/git/commit',{method:'POST',headers:{...headers,'content-length':'257'},body:'{}'}),413],
   [req('/api/git/commit',{method:'POST',headers:{...headers,'content-length':'1'},body:'{}'}),400],
   ...['null','[]','{}','{',JSON.stringify({...valid,extra:true}),JSON.stringify({...valid,slot:0})].map(body=>[req('/api/git/commit',{method:'POST',headers,body}),400]),
   [req('/api/git/commit',{method:'POST',headers,body:new Uint8Array([0xff])}),400],
   [req('/api/git/commit',{method:'POST',headers,body:'é'.repeat(129)}),413],
   [req('/api/git/commit',{method:'POST',headers,duplex:'half',body:new ReadableStream({start(c){c.enqueue(new Uint8Array(200));c.enqueue(new Uint8Array(57));c.close()}})}),413]
  ];
  for(const [request,status] of cases)assert.equal((await worker.fetch(request,env)).status,status);
  assert.equal(calls,0);
 }finally{globalThis.fetch=original}
});
test('Git snapshot denies invalid stored paths and file sizes before installation token creation',async()=>{
 const original=globalThis.fetch;
 try{
  for(const files of [
   [{path:'a',source:''},{path:'A',source:''}],
   [{path:'src',source:''},{path:'SRC/a.js',source:''}],
   [{path:'a',source:'é'.repeat(32769)}],
   [{path:'a',source:'\ud800'}],
   [{path:'a',source:'\0'}],
   Array.from({length:9},(_,i)=>({path:'f'+i,source:'a'.repeat(65536)}))
  ]){
   let calls=0;
   globalThis.fetch=async()=>{calls++;if(calls===1)return Response.json({id,email_confirmed_at:'fixture',is_anonymous:false});if(calls===2)return Response.json([{project_id:id,workspace:{files},revision:1}]);throw Error('unexpected installation request')};
   const r=await worker.fetch(req('/api/git/commit',{method:'POST',headers,body:JSON.stringify(valid)}),env);
   assert.equal(r.status,400);assert.equal(calls,2);
  }
 }finally{globalThis.fetch=original}
});
