import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../studio/ide-worker.mjs';
import {readFile} from 'node:fs/promises';
import {credentialLabels} from '../scripts/credential-audit.mjs';
const req=(p,options)=>new Request('https://studio.veyrost.com'+p,options);
test('IDE routes, navigation and security policy',async()=>{
 const res=await worker.fetch(req('/'),{});
 assert.equal(res.status,200);
 const html=await res.text();
 for(const name of ['projects','editor','git','database','integrations','guide','account'])assert.ok(html.includes('id="page-'+name+'"'));
 assert.match(html,/id="source"/);
 assert.match(res.headers.get('content-security-policy'),/frame-ancestors 'none'/);
 assert.match(res.headers.get('content-security-policy'),/form-action 'none'/);
 assert.equal(res.headers.get('cache-control'),'no-store');
 assert.equal(res.headers.get('set-cookie'),null);
 for(const path of ['/studio.css','/studio.js','/healthz','/robots.txt'])assert.equal((await worker.fetch(req(path),{})).status,200);
 assert.equal((await worker.fetch(req('/missing'),{})).status,404);
});
test('unconfigured GitHub stays unavailable and no public repository can be configured',async()=>{
 assert.deepEqual(await (await worker.fetch(req('/api/capabilities'),{})).json(),{cloud:true,git:false});
 const bad={STUDIO_GITHUB_APP_ID:'1',STUDIO_GITHUB_INSTALLATION_ID:'2',STUDIO_GITHUB_REPO_ID:'3',STUDIO_GITHUB_PKCS8_BASE64:'placeholder',STUDIO_GITHUB_REPO:'Khayom1/Veyrost'};
 assert.equal((await (await worker.fetch(req('/api/capabilities'),bad)).json()).git,false);
 assert.equal((await worker.fetch(req('/api/git/commit',{method:'POST'}),bad)).status,503);
 const configured={...bad,STUDIO_GITHUB_REPO:'Khayom1/PrivateStudio'};
 assert.equal((await worker.fetch(req('/api/git/commit',{method:'POST',headers:{origin:'https://other.example'}}),configured)).status,403);
 assert.equal((await worker.fetch(req('/api/git/commit',{method:'POST',headers:{origin:'https://studio.veyrost.com'}}),configured)).status,401);
});
test('client assets and login controls are not exposed as server-side credentials',async()=>{
 const js=await (await worker.fetch(req('/studio.js'),{})).text();
 assert.match(js,/signInWithPassword/);
 assert.match(js,/challengeAndVerify/);
 assert.match(js,/studio_projects/);
 // The only permitted role identifier is in the exact shared scanner, where it
 // rejects credentials rather than granting privileges. No secrets are allowed
 // anywhere, including the scanner itself.
 const scanner=(await readFile(new URL('../studio/credential-preflight.mjs',import.meta.url),'utf8')).replace('export function','function').trim()+'\n';
 assert.ok(js.startsWith(scanner),'browser preflight must match the shared module');
 assert.doesNotMatch(js,/STUDIO_GITHUB_PKCS8_BASE64|STUDIO_GITHUB_INSTALLATION_ID/);
 assert.doesNotMatch(js.slice(scanner.length),/service_role/);
 assert.equal((scanner.match(/service_role/g)||[]).length,1);
 assert.deepEqual(credentialLabels(js),[]);
 const browserScan=new Function(scanner+'\nreturn credentialFindings;')();
 const jwt=role=>[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify({role})).toString('base64url'),'a'.repeat(32)].join('.');
 assert.deepEqual(browserScan([{path:'fixture.txt',source:jwt('service_role')}]),['CREDENTIAL_PATTERN']);
 assert.deepEqual(browserScan([{path:'fixture.txt',source:jwt('anon')}]),[]);
});
