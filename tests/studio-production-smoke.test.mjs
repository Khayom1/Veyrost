import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../studio/ide-worker.mjs';
import { verifyStudioProduction } from '../scripts/studio-production-smoke.mjs';

const reference = (url) => worker.fetch(new Request(url), {});
test('Studio production smoke requests only eight fixed public HTTPS paths with bounded GETs', async () => {
  const paths = [];
  const results = await verifyStudioProduction((url, options) => {
    const target = new URL(url);
    assert.equal(target.origin, 'https://studio.veyrost.com');
    assert.equal(options.method, 'GET');
    assert.equal(options.redirect, 'error');
    assert.equal(options.cache, 'no-store');
    assert.ok(options.signal instanceof AbortSignal);
    assert.equal(options.headers, undefined);
    paths.push(target.pathname);
    return reference(url);
  });
  assert.equal(results.filter(r => r.ok).length, 8);
  assert.deepEqual(paths.sort(), ['/', '/about', '/boot.js', '/robots.txt', '/sitemap.xml', '/studio-policy', '/studio.css', '/studio.js']);
});

test('Studio production smoke fails closed on stale assets, wrong indexing, redirects and network errors', async () => {
  const results = await verifyStudioProduction(async (url) => {
    const { pathname } = new URL(url);
    if (pathname === '/about') return Response.redirect('https://studio.veyrost.com/', 302);
    if (pathname === '/boot.js') throw new TypeError('connection failed');
    const original = await reference(url);
    const headers = new Headers(original.headers);
    if (pathname === '/') headers.delete('x-robots-tag');
    if (pathname === '/robots.txt') headers.set('content-type', 'text/html');
    if (pathname === '/sitemap.xml') headers.set('set-cookie', 'test=1');
    if (pathname === '/studio-policy') headers.delete('x-content-type-options');
    return new Response(pathname === '/studio.js' ? 'stale bytes' : await original.text(), { headers });
  });
  assert.deepEqual(results.filter(r => r.ok).map(r => r.path), ['/studio.css']);
  assert.match(results.find(r => r.path === '/').reason, /indexing/);
  assert.match(results.find(r => r.path === '/about').reason, /302/);
  assert.match(results.find(r => r.path === '/studio.js').reason, /differs/);
  assert.match(results.find(r => r.path === '/boot.js').reason, /connection/);
  assert.match(results.find(r => r.path === '/robots.txt').reason, /media type/);
  assert.match(results.find(r => r.path === '/sitemap.xml').reason, /cookie/);
  assert.match(results.find(r => r.path === '/studio-policy').reason, /security header/);
});

test('candidate verification requires a valid version and a distinct active asset', async () => {
 const id='12345678-1234-1234-1234-123456789abc';
 await assert.rejects(verifyStudioProduction(()=>{throw new Error('must not fetch')},{candidateVersion:'invalid'}),/Invalid candidate/);
 await assert.rejects(verifyStudioProduction(reference,{candidateVersion:id}),/Cannot distinguish/);
 const seen=[];
 const results=await verifyStudioProduction((url,options)=>{
  if(!options.headers){assert.equal(new URL(url).pathname,'/studio.js');return new Response('old active build')}
  assert.equal(options.headers['Cloudflare-Workers-Version-Overrides'],'veyrost-studio-preview="'+id+'"');
  seen.push(new URL(url).pathname);return reference(url);
 },{candidateVersion:id});
 assert.equal(seen.length,8);assert.ok(results.every(r=>r.ok));
});
