import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../studio/ide-worker.mjs';
const url='https://studio.veyrost.com';
const request=(path,headers={})=>new Request(url+path,{method:'POST',headers});
test('connection remains unavailable without administrator provisioning',async()=>{
 const res=await worker.fetch(request('/api/git/connect'),{});
 assert.equal(res.status,503);
 assert.equal((await res.json()).connected,false);
});
test('connection checks origin and authentication before contacting providers',async()=>{
 const env={STUDIO_GITHUB_APP_ID:'1',STUDIO_GITHUB_INSTALLATION_ID:'2',STUDIO_GITHUB_REPO_ID:'3',STUDIO_GITHUB_PKCS8_BASE64:'placeholder',STUDIO_GITHUB_REPO:'Khayom1/PrivateStudio'};
 assert.equal((await worker.fetch(request('/api/git/connect',{origin:'https://example.com'}),env)).status,403);
 assert.equal((await worker.fetch(request('/api/git/connect',{origin:url}),env)).status,401);
});
test('Studio presents the connection action disabled until configured, not an external admin link',async()=>{
 const html=await (await worker.fetch(new Request(url),{})).text();
 assert.match(html,/id="git-connect"[^>]*disabled/);
 assert.doesNotMatch(html,/https:\/\/github\.com\/settings\/apps/);
 const js=await (await worker.fetch(new Request(url+'/studio.js'),{})).text();
 assert.match(js,/pendingGitConnect=true/);
 assert.match(js,/data\.connected===true/);
 assert.doesNotMatch(js,/STUDIO_GITHUB_PKCS8_BASE64/);
});
