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
