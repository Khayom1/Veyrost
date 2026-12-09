import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../studio/worker.mjs';
const request=(path,method='GET')=>worker.fetch(new Request('https://studio.veyrost.com'+path,{method}));
test('studio preview serves only known static resources',async()=>{
 const page=await request('/');
 assert.equal(page.status,200);
 assert.match(await page.text(),/Guest workspace/);
 for(const path of ['/assets/studio-lab.css','/assets/studio-lab.mjs','/robots.txt','/healthz'])assert.equal((await request(path)).status,200);
 for(const path of ['/api/projects','/account','/unknown','/assets/veyrost-auth-client.mjs'])assert.equal((await request(path)).status,404);
 assert.equal((await request('/','POST')).status,405);
 assert.equal(await (await request('/','HEAD')).text(),'');
});
test('studio denies network and embedding; never emits cookies',async()=>{
 const page=await request('/');
 const csp=page.headers.get('content-security-policy');
 for(const directive of ["default-src 'none'","connect-src 'none'","frame-ancestors 'none'","script-src 'self'","form-action 'none'"])assert.ok(csp.includes(directive));
 assert.equal(page.headers.get('x-robots-tag'),'noindex, nofollow');
 assert.equal(page.headers.get('cache-control'),'no-store');
 assert.equal(page.headers.get('set-cookie'),null);
 assert.deepEqual(await (await request('/healthz')).json(),{status:'ok',mode:'guest-preview'});
});
