import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import worker from '../studio/ide-worker.mjs';

const origin = 'https://studio.veyrost.com';
const surfaces = [
  ['/', true],
  ['/studio.js', true],
  ['/studio.css', true],
  ['/boot.js', true],
  ['/about', false],
  ['/studio-policy', false],
  ['/robots.txt', true],
  ['/sitemap.xml', false],
];
const sha256 = (bytes) => createHash('sha256').update(Buffer.from(bytes)).digest('hex');

const versionIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const securityHeaders = ['content-security-policy', 'x-content-type-options', 'referrer-policy', 'permissions-policy', 'cache-control'];

export async function verifyStudioProduction(fetcher = fetch, { candidateVersion = null } = {}) {
  if (candidateVersion !== null && (typeof candidateVersion !== 'string' || !versionIdPattern.test(candidateVersion))) throw new Error('Invalid candidate version ID');
  const requestOptions = () => ({ method: 'GET', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(15_000) });
  // An override check is meaningful only when normal traffic still serves a different build.
  if (candidateVersion) {
    const expected = await worker.fetch(new Request(origin + '/studio.js'), {});
    const baseline = await fetcher(origin + '/studio.js', requestOptions());
    if (baseline.status !== 200 || sha256(await baseline.arrayBuffer()) === sha256(await expected.arrayBuffer())) throw new Error('Cannot distinguish candidate from active build');
  }
  const headers = candidateVersion ? { 'Cloudflare-Workers-Version-Overrides': 'veyrost-studio-preview="' + candidateVersion + '"' } : undefined;
  return Promise.all(surfaces.map(async ([path, noindex]) => {
    const url = origin + path;
    try {
      const expected = await worker.fetch(new Request(url), {});
      const actual = await fetcher(url, {
        ...requestOptions(), ...(headers ? { headers } : {}),
      });
      if (expected.status !== 200 || actual.status !== 200) throw new Error('expected HTTP 200, got ' + actual.status);
      if (actual.headers.has('set-cookie')) throw new Error('public response set a cookie');
      const mediaType = (value) => (value ?? '').split(';', 1)[0].trim().toLowerCase();
      if (mediaType(actual.headers.get('content-type')) !== mediaType(expected.headers.get('content-type'))) {
        throw new Error('unexpected media type');
      }
      const actualNoindex = /\bnoindex\b/i.test(actual.headers.get('x-robots-tag') ?? '');
      if (actualNoindex !== noindex) throw new Error('unexpected indexing directive');
      for (const name of securityHeaders) {
        if (expected.headers.has(name) && actual.headers.get(name) !== expected.headers.get(name)) throw new Error('unexpected security header: ' + name);
      }
      const actualDigest = sha256(await actual.arrayBuffer());
      const expectedDigest = sha256(await expected.arrayBuffer());
      if (actualDigest !== expectedDigest) throw new Error('live body differs from the checked-out build');
      return { path, ok: true };
    } catch (error) {
      return { path, ok: false, reason: error.message };
    }
  }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  if (args.length && (args.length !== 2 || args[0] !== '--candidate')) throw new Error('Usage: node scripts/studio-production-smoke.mjs [--candidate VERSION_UUID]');
  const results = await verifyStudioProduction(fetch, { candidateVersion: args[1] ?? null });
  for (const result of results) {
    console.log(result.ok ? 'PASS ' + result.path : 'FAIL ' + result.path + ': ' + result.reason);
  }
  console.log(`Studio production: ${results.filter(r => r.ok).length}/${results.length} passed`);
  if (results.some(r => !r.ok)) process.exitCode = 1;
}
