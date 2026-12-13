import test from 'node:test';
import assert from 'node:assert/strict';
import {publicGitHub,publicConfigured} from '../studio/public-github.mjs';
const base='https://studio.veyrost.com';
const env={STUDIO_PUBLIC_GITHUB_CLIENT_ID:'test-client',STUDIO_PUBLIC_GITHUB_CLIENT_SECRET:'placeholder-not-a-real-secret',STUDIO_PUBLIC_GITHUB_SLUG:'veyrost-studio',STUDIO_PUBLIC_SESSION_KEY:Buffer.alloc(32,7).toString('base64url')};
const req=(path,opts)=>new Request(base+path,opts);
test('public app remains disabled without dedicated configuration',async()=>{
 assert.equal(publicConfigured({}),false);
 const res=await publicGitHub(req('/github/api/status'),{});
 assert.deepEqual(await res.json(),{configured:false,connected:false,installUrl:null});
 assert.equal((await publicGitHub(req('/github/auth/start'),{})).status,503);
 assert.equal((await publicGitHub(req('/github/api/repositories'),{})).status,503);
});
test('authorization uses PKCE, random state and protected short-lived cookie',async()=>{
 const res=await publicGitHub(req('/github/auth/start'),env);
 assert.equal(res.status,303);
 const u=new URL(res.headers.get('location'));
 assert.equal(u.origin,'https://github.com');
 assert.equal(u.searchParams.get('redirect_uri'),base+'/github/callback');
 assert.equal(u.searchParams.get('code_challenge_method'),'S256');
 assert.match(u.searchParams.get('code_challenge'),/^[A-Za-z0-9_-]{43}$/);
 assert.match(u.searchParams.get('state'),/^[A-Za-z0-9_-]{43}$/);
 assert.match(res.headers.get('set-cookie'),/Secure; HttpOnly; SameSite=Lax; Max-Age=600/);
 const bad=await publicGitHub(req('/github/callback?state=wrong&code=example'),env);
 assert.equal(bad.status,303);
 assert.equal(bad.headers.get('location'),'/github?error=authorization');
});
test('repository and file access fail closed without authorization; disconnect checks origin',async()=>{
 for(const path of ['/github/api/repositories','/github/api/files','/github/api/file'])assert.equal((await publicGitHub(req(path),env)).status,401);
 assert.equal((await publicGitHub(req('/github/api/disconnect',{method:'POST',headers:{origin:'https://example.com'}}),env)).status,403);
 assert.equal((await publicGitHub(req('/github/api/disconnect',{method:'POST',headers:{origin:base}}),env)).status,303);
 assert.equal((await publicGitHub(new Request('https://example.com/github/api/status'),env)).status,403);
});
test('public page never contains server-side credentials',async()=>{
 const html=await(await publicGitHub(req('/github'),env)).text();
 const js=await(await publicGitHub(req('/github/client.js'),env)).text();
 assert.match(html,/GitHub repositories/);
 assert.doesNotMatch(html+js,/STUDIO_PUBLIC_GITHUB_CLIENT_SECRET|STUDIO_PUBLIC_SESSION_KEY|placeholder-not-a-real-secret/);
 assert.doesNotMatch(js,/localStorage|sessionStorage|innerHTML/);
});


test('authorized direct reads enforce regular-file tree policy and use the checked blob SHA',async()=>{
 const saved=globalThis.fetch;
 const treeSha='a'.repeat(40),blobSha='b'.repeat(40),linkSha='c'.repeat(40);
 const calls=[];
 const valid={path:'src/main.js',type:'blob',mode:'100644',size:2,sha:blobSha};
 let blob={sha:blobSha,encoding:'base64',size:2,content:'b2s='};
 const reply=data=>new Response(JSON.stringify(data),{headers:{'Content-Type':'application/json'}});
 globalThis.fetch=async(input)=>{
  const u=new URL(input);calls.push(u.pathname);
  if(u.pathname==='/login/oauth/access_token')return reply({access_token:'mock-token',expires_in:3600});
  if(u.pathname==='/user/installations/12/repositories')return reply({repositories:[{id:34,full_name:'owner/project',default_branch:'main'}]});
  if(u.pathname==='/repos/owner/project/branches/main')return reply({commit:{commit:{tree:{sha:treeSha}}}});
  if(u.pathname==='/repos/owner/project/git/trees/'+treeSha)return reply({tree:[valid,
   {...valid,path:'shortcut.js',mode:'120000',sha:linkSha},
   {...valid,path:'script.js',mode:'100755'},
   {...valid,path:'big.txt',size:65537},
   {...valid,path:'nested/.env.txt'},
   {...valid,path:'invalid.js',sha:'bad'}]});
  if(u.pathname==='/repos/owner/project/git/blobs/'+blobSha)return reply(blob);
  throw Error('Unexpected upstream route '+u.pathname);
 };
 try{
  const start=await publicGitHub(req('/github/auth/start'),env);
  const state=new URL(start.headers.get('location')).searchParams.get('state');
  const stateCookie=start.headers.get('set-cookie').split(';')[0];
  const callback=await publicGitHub(req('/github/callback?code=example&state='+state,{headers:{cookie:stateCookie}}),env);
  assert.equal(callback.headers.get('location'),'/github');
  const session=callback.headers.get('set-cookie').match(/__Host-studio-gh-public=[^;]+/)?.[0];
  assert.ok(session);
  const get=(route,path,repository='34')=>publicGitHub(req('/github/api/'+route+'?'+new URLSearchParams({installation:'12',repository,...(path?{path}:{})}),{headers:{cookie:session}}),env);
  const listed=await get('files');
  assert.equal(listed.status,200);
  assert.deepEqual((await listed.json()).files,[{path:valid.path,size:2}]);
  for(const path of ['shortcut.js','script.js','big.txt','nested/.env.txt','invalid.js','missing.js']){
   const before=calls.filter(x=>x.includes('/git/blobs/')).length;
   assert.equal((await get('file',path)).status,403,path);
   assert.equal(calls.filter(x=>x.includes('/git/blobs/')).length,before);
  }
  assert.equal((await get('file',valid.path,'99')).status,403);
  const allowed=await get('file',valid.path);
  assert.equal(allowed.status,200);
  assert.deepEqual(await allowed.json(),{path:valid.path,source:'ok'});
  assert.ok(calls.includes('/repos/owner/project/git/blobs/'+blobSha));
  assert.ok(calls.every(x=>!x.includes('/contents/')));
  for(const bad of [
   {...blob,sha:linkSha},
   {...blob,size:3},
   {...blob,content:'b2sA'},
   {...blob,content:'//8='},
   {...blob,content:'AAA='},
   {...blob,content:'!'}
  ]){
   const original=blob;blob=bad;
   assert.equal((await get('file',valid.path)).status,422);
   blob=original;
  }
 }finally{globalThis.fetch=saved}
});
