import assert from 'node:assert/strict';
import test from 'node:test';
import {createPagesEdge,pagesZone} from '../studio/pages.mjs';
import {createRepositoryApp} from '../studio/repository-app.mjs';
import {validCloudAction} from '../studio/cloud-repository-store.mjs';

const config={zone:'sites.example.invalid',isolationVerified:true,zeroCostVerified:true};
const id=crypto.randomUUID();
const url='https://'+id+'.'+config.zone;
test('Pages refuses company sites and unverified hosting',()=>{
 for(const zone of ['veyrost.com','pages.veyrost.com','studio.veyrost.com','pages.invalid/','*.example.invalid'])
  assert.throws(()=>pagesZone({...config,zone}));
 for(const flag of ['isolationVerified','zeroCostVerified'])assert.throws(()=>pagesZone({...config,[flag]:false}));
});
test('Pages rejects arbitrary files, wrong hosts, disabled quota and provider errors',async()=>{
 let queries=0;
 const pool={query:async()=>{queries++;throw Error('redacted')}};
 const edge=createPagesEdge({config,pool,admit:async()=>true});
 for(const path of ['/.env','/foo.txt','/a%2fb.js','/hidden/.data.js','/index.html.map'])
  assert.equal((await edge(new Request(url+path))).status,404);
 assert.equal((await edge(new Request(url+'.example.org'))).status,404);
 assert.equal((await edge(new Request(url,{method:'POST'}))).status,405);
 assert.equal((await createPagesEdge({config,pool,admit:()=>false})(new Request(url))).status,429);
 assert.equal(queries,0);
 const response=await edge(new Request(url));
 assert.equal(response.status,503);
 assert.equal(response.headers.get('cache-control'),'no-store');
 assert.match(response.headers.get('content-security-policy'),/sandbox allow-scripts;/);
 assert.doesNotMatch(await response.text(),/redacted/);
});
test('Pages exact consent, scope, generation and paths',()=>{
 const action={action:'publish',repositoryId:id,expectedRevision:1,generation:0,pin:id,branch:'main',directory:'dist/',paths:['index.html'],publicConsent:true};
 assert.ok(validCloudAction(action));
 for(const change of [{ownerId:id},{generation:-1},{publicConsent:false},{directory:'../'},{paths:['.env']},{pin:null},{branch:42}])
  assert.equal(validCloudAction({...action,...change}),false);
});
test('Browser session endpoint refuses alternate bearer credentials and cross-site requests before identity',async()=>{
 const deny=()=>assert.fail('unexpected dispatch');
 const app=createRepositoryApp({enabled:true,store:{execute:deny},verifyBrowserSession:deny,rateLimit:{consume:deny},requestIdentity:deny});
 const origin='https://studio.veyrost.com';
 for(const extra of [{origin:'https://elsewhere.invalid'},{authorization:'Bearer invalid'},{'sec-fetch-site':'cross-site'}]){
  const response=await app(new Request(origin+'/api/cloud-repository',{method:'POST',headers:{origin,'content-type':'application/json',...extra},body:'{}'}));
  assert.ok([401,403].includes(response.status));
 }
});
