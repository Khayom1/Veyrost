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
  ['/robots.txt', true],
  ['/sitemap.xml', false],
];
const sha256 = (bytes) => createHash('sha256').update(Buffer.from(bytes)).digest('hex');

export async function verifyStudioProduction(fetcher = fetch) {
  return Promise.all(surfaces.map(async ([path, noindex]) => {
    const url = origin + path;
    try {
      const expected = await worker.fetch(new Request(url), {});
      const actual = await fetcher(url, {
        method: 'GET', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(15_000),
      });
      if (expected.status !== 200 || actual.status !== 200) throw new Error('expected HTTP 200, got ' + actual.status);
      if (actual.headers.has('set-cookie')) throw new Error('public response set a cookie');
      const mediaType = (value) => (value ?? '').split(';', 1)[0].trim().toLowerCase();
      if (mediaType(actual.headers.get('content-type')) !== mediaType(expected.headers.get('content-type'))) {
        throw new Error('unexpected media type');
      }
      const actualNoindex = /\bnoindex\b/i.test(actual.headers.get('x-robots-tag') ?? '');
      if (actualNoindex !== noindex) throw new Error('unexpected indexing directive');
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
  const results = await verifyStudioProduction();
  for (const result of results) {
    console.log(result.ok ? 'PASS ' + result.path : 'FAIL ' + result.path + ': ' + result.reason);
  }
  console.log(`Studio production: ${results.filter(r => r.ok).length}/${results.length} passed`);
  if (results.some(r => !r.ok)) process.exitCode = 1;
}
