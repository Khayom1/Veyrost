// Independent acceptance of the static native-product documentation hub.
// Runs in real Chromium, not an in-browser simulation of the native CLI.
// References checked 2026-12-15:
// https://www.w3.org/WAI/WCAG22/Understanding/reflow
// https://www.w3.org/WAI/WCAG22/Understanding/keyboard
// https://www.w3.org/WAI/WCAG22/Understanding/status-messages
// https://playwright.dev/docs/accessibility-testing
// Cloudflare HTML routing and header behavior checked 2026-12-15:
// https://developers.cloudflare.com/workers/static-assets/routing/advanced/html-handling/
// https://developers.cloudflare.com/workers/static-assets/headers/
// Exact directory-index redirects are confirmed by the provider implementation:
// https://github.com/cloudflare/workers-sdk/blob/74b35d59f41f5bccb09046b4720d2fdefab29b09/packages/workers-shared/asset-worker/src/handler.ts
// Automated axe checks are partial; explicit keyboard, clipboard and reflow
// scenarios complement them. They do not certify every assistive technology.
import assert from 'node:assert/strict';
import { readFile, readdir, lstat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { resolve, join, extname } from 'node:path';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';

const root = resolve(process.argv[2] || 'hosting/devkit-site/public');
const expectedOrigin = 'https://devkit.veyrost.com';
const nativeCommit = '9c97d4a8490401b14a00c2ba0c1f3b7451e25e2f';
const nativeSha256 = 'ce0d0f0eaca02ed6b4ab6ea7d4ab1d57f07a75184d7ba1b5843811eb6001f492';
const nativeArchive = 'https://codeload.github.com/Khayom1/VEYROST-DEVKIT/tar.gz/' + nativeCommit;
const commands = ['install', 'path', 'before', 'after', 'compare', 'report', 'json', 'threshold'];
const anchors = ['install', 'review', 'reports', 'coverage', 'reference', 'privacy', 'source'];
const locales = [{ lang: 'en', path: '/' }, { lang: 'tg', path: '/tg/' }, { lang: 'ru', path: '/ru/' }];
const widths = [320, 360, 1280];
const dependencyRoot = resolve(process.env.DEVKIT_HUB_DEPS || '.');
const require = createRequire(join(dependencyRoot, 'package.json'));
const { chromium } = require('playwright');
const playwrightVersion = require('playwright/package.json').version;
const axeVersion = require('axe-core/package.json').version;
assert.equal(playwrightVersion, '1.66.0');
assert.equal(axeVersion, '4.14.1');
const axeSource = await readFile(require.resolve('axe-core/axe.min.js'), 'utf8');
const liveOrigin = process.env.DEVKIT_HUB_LIVE_ORIGIN || '';
assert.ok(!liveOrigin || liveOrigin === expectedOrigin, 'Only the approved public hub may be checked live');
const records = [];
const commandsByLanguage = {};
const thirdPartyRequests = [];
const browserErrors = [];
const consoleErrors = [];
const httpErrors = [];
const pageObservations = [];
const observationsByPage = new WeakMap();
const record = (name, details = {}) => {
  records.push({ name, ...details });
  console.log('PASS ' + name + ' ' + JSON.stringify(details));
};
const sha256 = value => createHash('sha256').update(value).digest('hex');
const describeViolations = violations => violations.map(item => ({
  id: item.id,
  nodes: item.nodes.length,
  targets: item.nodes.slice(0, 5).map(node => node.target)
}));

const assets = new Map();
async function inventory(directory, prefix = '') {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const relative = prefix + entry.name;
    assert.ok(!entry.isSymbolicLink(), 'No published symlink: ' + relative);
    if (entry.isDirectory()) await inventory(join(directory, entry.name), relative + '/');
    else {
      assert.ok(entry.isFile(), 'Only regular static files: ' + relative);
      const info = await lstat(join(directory, entry.name));
      assert.ok(info.size <= 512 * 1024, 'Bounded individual asset: ' + relative);
      assets.set('/' + relative, await readFile(join(directory, entry.name)));
    }
  }
}
await inventory(root);
assert.ok(assets.size >= 10 && assets.size <= 64, 'Bounded complete static asset inventory');
const totalBytes = [...assets.values()].reduce((n, data) => n + data.length, 0);
assert.ok(totalBytes <= 1024 * 1024, 'Hub asset payload remains below 1 MiB');
for (const path of ['/index.html', '/tg/index.html', '/ru/index.html', '/404.html', '/assets/hub.css',
  '/assets/hub.mjs', '/assets/veyrost-emblem.svg', '/assets/veyrost-emblem.png', '/release.json', '/checksums.txt', '/_headers', '/_redirects']) {
  assert.ok(assets.has(path), 'Required product asset: ' + path);
}
const manifest = JSON.parse(assets.get('/release.json').toString('utf8'));
assert.equal(manifest.schemaVersion, 1);
assert.equal(manifest.product, 'VEYROST-DEVKIT');
assert.equal(manifest.version, '0.3.0');
assert.equal(manifest.distribution, 'source');
assert.equal(manifest.sourceCommit, nativeCommit);
assert.deepEqual(manifest.archive, { url: nativeArchive, sha256: nativeSha256, format: 'tar.gz' });
assert.equal(manifest.license.spdx, 'MIT');
assert.equal(manifest.license.url, 'https://github.com/Khayom1/VEYROST-DEVKIT/blob/' + nativeCommit + '/LICENSE');
assert.equal(manifest.install.registryPublished, false);
assert.equal(manifest.install.gitTag, null);
assert.equal(manifest.install.githubRelease, null);
assert.equal(manifest.install.evidenceUrl, 'https://github.com/Khayom1/VEYROST-DEVKIT/actions/runs/49587431248');
assert.equal(manifest.previousSource.commit, 'f5cce2f7fa4c33895468d40d553764702203bede');
assert.equal(manifest.previousSource.reviewWorkflow, false);
assert.deepEqual(manifest.languages, ['en', 'tg', 'ru']);
assert.equal(manifest.urls.home, expectedOrigin + '/');
assert.match(assets.get('/checksums.txt').toString('utf8'), new RegExp('^' + nativeSha256 + '\\s+\\S+', 'm'));

// This narrow fixture reads the actual metadata and models the deployed hub's
// auto-trailing-slash HTML routes. It does not emulate every Cloudflare feature.
function canonicalAssetPath(path) {
  if (path.endsWith('/index.html')) return path.slice(0, -'index.html'.length);
  if (path.endsWith('.html')) return path.slice(0, -'.html'.length);
  return path;
}
const publishedAssets = new Map();
const htmlRedirects = new Map();
for (const [path, data] of assets) {
  if (path === '/_headers' || path === '/_redirects') continue;
  const canonical = canonicalAssetPath(path);
  assert.ok(!publishedAssets.has(canonical), 'Unique canonical asset path: ' + canonical);
  publishedAssets.set(canonical, { sourcePath: path, data });
  if (canonical !== path) htmlRedirects.set(path, { status: 307, location: canonical });
}
assert.deepEqual([...htmlRedirects].map(([path, rule]) => [path, rule.location]).sort(), [
  ['/404.html', '/404'], ['/index.html', '/'], ['/ru/index.html', '/ru/'], ['/tg/index.html', '/tg/']
], 'The four reviewed HTML source paths have exact canonical URLs');
function parseHeaders(text) {
  const rules = [];
  for (const raw of text.split(/\r?\n/)) {
    if (!raw.trim() || raw.trim().startsWith('#')) continue;
    if (!/^\s/.test(raw)) {
      assert.match(raw, /^\/[A-Za-z0-9_.*\/-]*$/);
      rules.push({ path: raw, headers: {} });
    } else {
      const match = /^\s+([A-Za-z0-9-]+):\s*(.+)$/.exec(raw);
      assert.ok(match && rules.length, 'Supported explicit header directive');
      const key = match[1].toLowerCase();
      assert.equal(rules.at(-1).headers[key], undefined, 'No duplicate header in one rule');
      rules.at(-1).headers[key] = match[2];
    }
  }
  assert.ok(rules.some(rule => rule.path === '/*'), 'A default security-header rule is required');
  return rules;
}
const headerRules = parseHeaders(assets.get('/_headers').toString('utf8'));
function headersFor(path) {
  const result = {};
  for (const rule of headerRules) {
    const matches = rule.path.endsWith('*') ? path.startsWith(rule.path.slice(0, -1)) : path === rule.path;
    if (matches) Object.assign(result, rule.headers);
  }
  return result;
}
const redirects = new Map();
for (const raw of assets.get('/_redirects').toString('utf8').split(/\r?\n/)) {
  if (!raw.trim() || raw.trim().startsWith('#')) continue;
  const match = /^(\S+)\s+(\S+)\s+(301|302|307|308)$/.exec(raw.trim());
  assert.ok(match && match[1].startsWith('/') && match[2].startsWith('/') && !match[2].startsWith('//'),
    'Only explicit same-origin redirects are accepted');
  assert.ok(!redirects.has(match[1]), 'No duplicate redirect');
  redirects.set(match[1], { location: match[2], status: Number(match[3]) });
}
const contentTypes = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.ico': 'image/x-icon', '.xml': 'application/xml; charset=utf-8'
};
// Fault injection is confined to the disposable localhost HTTP server below.
let fixtureFault = null;
const server = createServer((request, response) => {
  const url = new URL(request.url, 'http://127.0.0.1');
  const path = url.pathname;
  const headers = headersFor(path);
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, headers); response.end(); return;
  }
  // Authored redirects precede automatic HTML canonicalization.
  const redirect = redirects.get(path) || htmlRedirects.get(path);
  if (redirect) {
    const location = fixtureFault === 'wrong-redirect' && path === '/404.html' ?
      '/incorrect-canonical-target' : fixtureFault === 'nested-relative-redirect' && path === '/ru/index.html' ?
        'ru/' : redirect.location;
    response.writeHead(redirect.status, { ...headers, location }); response.end(); return;
  }
  const asset = publishedAssets.get(path);
  const body = fixtureFault === 'wrong-bytes' && path === '/404' ?
    Buffer.from('INTENTIONALLY CHANGED SYNTHETIC ASSET') : (asset?.data || assets.get('/404.html'));
  response.writeHead(asset ? 200 : 404,
    !asset && fixtureFault === 'empty-404-reason' ? '' : (asset ? 'OK' : 'Not Found'), {
    ...headers, 'content-type': contentTypes[extname(asset?.sourcePath || '/404.html')] || 'application/octet-stream',
    'content-length': body.length
  });
  response.end(request.method === 'HEAD' ? undefined : body);
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const localOrigin = 'http://127.0.0.1:' + server.address().port;
const origin = liveOrigin || localOrigin;
const browser = await chromium.launch({ headless: true });
let intentionalCsp = false;

function assertSecurityHeaders(headers) {
  const csp = headers['content-security-policy'] || '';
  for (const directive of ["default-src 'none'", "script-src 'self'", "style-src 'self'",
    "connect-src 'none'", "object-src 'none'", "base-uri 'none'", "frame-ancestors 'none'",
    "form-action 'none'"]) assert.ok(csp.includes(directive), 'Required CSP: ' + directive);
  assert.ok(!/'unsafe-inline'|'unsafe-eval'|\*/.test(csp), 'No unrestricted script/style source');
  assert.equal(headers['x-content-type-options'], 'nosniff');
  assert.equal(headers['referrer-policy'], 'no-referrer');
  assert.equal(headers['cross-origin-resource-policy'], 'same-origin');
  assert.ok(!headers['set-cookie'], 'Static hub does not issue cookies');
}
async function contextFor(options = {}, allowedOrigin = origin) {
  const context = await browser.newContext({ viewport: { width: 360, height: 900 },
    serviceWorkers: 'allow', ...options });
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== allowedOrigin) {
      thirdPartyRequests.push({ origin: url.origin, type: route.request().resourceType() });
      return route.abort();
    }
    return route.continue();
  });
  return context;
}
// Correlate a browser diagnostic with real URL/status/frame evidence. HTTP/2
// need not supply the HTTP/1 reason phrase; never ignore arbitrary 404 text.
// https://playwright.dev/docs/api/class-consolemessage#console-message-location
// https://playwright.dev/docs/api/class-request#request-is-navigation-request
function observeHttpAndConsole(page, expectedNotFound = null) {
  const observation = { expectedNotFound, responses: [], errors: [] };
  page.on('response', response => {
    if (response.status() < 400) return;
    const request = response.request();
    let mainDocument = false;
    try {
      mainDocument = request.isNavigationRequest() && request.resourceType() === 'document' &&
        request.frame() === page.mainFrame();
    } catch { /* Missing frame evidence cannot qualify for the exception. */ }
    observation.responses.push({
      url: response.url(), status: response.status(),
      resourceType: request.resourceType(), mainDocument
    });
  });
  page.on('console', message => {
    if (message.type() !== 'error' || intentionalCsp) return;
    const location = message.location();
    observation.errors.push({
      text: message.text().slice(0, 1000), url: location.url,
      line: location.line ?? location.lineNumber, column: location.column ?? location.columnNumber,
      page: page.url()
    });
  });
  return observation;
}
function diagnosticUrl(value) {
  try {
    const url = new URL(value);
    url.username = url.password = url.search = url.hash = '';
    return url.href.slice(0, 2048);
  } catch { return '[unavailable]'; }
}
function diagnosticEntry(entry) {
  return { ...entry, url: diagnosticUrl(entry.url),
    ...(entry.page !== undefined ? { page: diagnosticUrl(entry.page) } : {}) };
}
function classifyPageErrors(observation) {
  const expectedResponses = observation.responses.filter(response =>
    observation.expectedNotFound !== null && response.url === observation.expectedNotFound &&
    response.status === 404 && response.mainDocument && response.resourceType === 'document');
  const unexpectedResponses = observation.responses.filter(response => !expectedResponses.includes(response));
  const expectedConsole = observation.errors.filter(error =>
    expectedResponses.length === 1 && error.url === observation.expectedNotFound &&
    !unexpectedResponses.some(response => response.url === error.url) &&
    /^Failed to load resource: the server responded with a status of 404 \([^)]*\)$/.test(error.text));
  return {
    expectedResponses: expectedResponses.map(diagnosticEntry),
    expectedConsole: expectedConsole.map(diagnosticEntry),
    unexpectedResponses: unexpectedResponses.map(diagnosticEntry),
    unexpectedConsole: observation.errors.filter(error => !expectedConsole.includes(error)).map(diagnosticEntry)
  };
}
async function pageFor(context, { axe = false, expectedNotFound = null } = {}) {
  if (axe) await context.addInitScript({ content: axeSource });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  page.setDefaultNavigationTimeout(20000);
  page.on('pageerror', error => browserErrors.push(error.message));
  const observation = observeHttpAndConsole(page, expectedNotFound);
  pageObservations.push(observation);
  observationsByPage.set(page, observation);
  await page.addInitScript(() => {
    window.__hubCspViolations = [];
    window.addEventListener('securitypolicyviolation', event => {
      window.__hubCspViolations.push(event.effectiveDirective);
    });
  });
  return page;
}
async function open(page, path, expected = 200) {
  const response = await page.goto(origin + path, { waitUntil: 'networkidle' });
  assert.equal(response.status(), expected, path + ' HTTP status');
  assertSecurityHeaders(await response.allHeaders());
  return response;
}
// The canonical SVG embeds the existing raster mark. A successful SVG load alone
// would not prove that its inner image paints under the actual response CSP.
async function visibleEmblem(page) {
  const result = await page.locator('.company-link img').evaluate(async image => {
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0, 64, 64);
    const pixels = context.getImageData(0, 0, 64, 64).data;
    let paintedPixels = 0;
    for (let offset = 3; offset < pixels.length; offset += 4) {
      if (pixels[offset] !== 0) paintedPixels++;
    }
    return {
      path: new URL(image.currentSrc).pathname,
      width: image.naturalWidth, height: image.naturalHeight, paintedPixels
    };
  });
  assert.equal(result.path, '/assets/veyrost-emblem.svg', 'Visible canonical brand image');
  assert.deepEqual([result.width, result.height], [512, 512], 'Canonical emblem dimensions');
  assert.ok(result.paintedPixels > 0, 'Canonical emblem paints nontransparent pixels under the actual CSP');
  return result;
}
async function reflow(page, label) {
  const measured = await page.evaluate(() => {
    const root = document.documentElement;
    const overflowing = [...document.querySelectorAll('p,h1,h2,h3,li,nav,section,button,pre')]
      .filter(element => element.getBoundingClientRect().width > 0)
      .filter(element => {
        const box = element.getBoundingClientRect();
        return box.left < -1 || box.right > innerWidth + 1;
      }).map(element => element.tagName + (element.id ? '#' + element.id : ''));
    return { viewport: innerWidth, scrollWidth: root.scrollWidth, overflowing };
  });
  assert.ok(measured.scrollWidth <= measured.viewport + 1, label + ' horizontal page overflow');
  assert.deepEqual(measured.overflowing, [], label + ' overflowing content');
}
async function privacy(page, context) {
  const state = await page.evaluate(async () => ({
    local: localStorage.length, session: sessionStorage.length,
    workers: (await navigator.serviceWorker.getRegistrations()).length,
    caches: (await caches.keys()).length, frames: document.querySelectorAll('iframe').length,
    uploads: document.querySelectorAll('input[type=file]').length,
    forms: document.querySelectorAll('form').length
  }));
  assert.deepEqual(state, { local: 0, session: 0, workers: 0, caches: 0, frames: 0, uploads: 0, forms: 0 });
  assert.deepEqual(await context.cookies(), []);
}
async function verifyLinks(page) {
  const links = await page.locator('a[href]').evaluateAll(nodes => nodes.map(node => ({
    href: node.getAttribute('href'), text: node.textContent.trim(), target: node.target, rel: node.rel
  })));
  for (const link of links) {
    assert.ok(link.text || link.href === '#main', 'Every link has visible or accessible purpose');
    const url = new URL(link.href, page.url());
    assert.ok(['https:', 'http:'].includes(url.protocol), 'No script or unsupported link protocol');
    if (link.target === '_blank') assert.ok(link.rel.split(/\s+/).includes('noopener'));
    if (url.origin !== origin) continue;
    if (url.pathname === new URL(page.url()).pathname && url.hash) {
      assert.equal(await page.locator('[id]').evaluateAll((nodes, id) => nodes.filter(node => node.id === id).length,
        decodeURIComponent(url.hash.slice(1))), 1, 'Unique local fragment ' + url.hash);
      continue;
    }
    const response = await page.request.get(url.href, { failOnStatusCode: false, maxRedirects: 5 });
    assert.equal(response.status(), 200, 'Working local link ' + url.pathname);
    if (url.hash && (response.headers()['content-type'] || '').includes('text/html')) {
      const html = await response.text();
      assert.ok(html.includes('id="' + decodeURIComponent(url.hash.slice(1)) + '"'),
        'Linked page fragment exists: ' + url.href);
    }
  }
}

// The product deliberately disallows clipboard-read. Observe the actual browser
// clipboard through a separate test-only document, never by weakening product headers
// or replacing navigator.clipboard.writeText. This route is fulfilled locally even
// in live mode; no test path is requested from the production server.
const clipboardObservers = new WeakMap();
async function attachClipboardObserver(context) {
  const observer = await context.newPage();
  const observerUrl = origin + '/__acceptance-clipboard-observer';
  await observer.route(observerUrl, route => route.fulfill({
    status: 200, contentType: 'text/html',
    headers: { 'cache-control': 'no-store', 'permissions-policy': 'clipboard-read=(self), clipboard-write=(self)' },
    body: '<!doctype html><html lang="en"><head><title>Acceptance clipboard observer</title><link rel="icon" href="data:,"></head><body>Test-only clipboard observer.</body></html>'
  }));
  await observer.goto(observerUrl);
  clipboardObservers.set(context, observer);
}
async function readClipboard(page) {
  await page.waitForFunction(() => document.getElementById('copy-status').textContent.trim().length > 0);
  const observer = clipboardObservers.get(page.context());
  assert.ok(observer, 'Independent clipboard observer exists');
  await observer.bringToFront();
  try { return await observer.evaluate(() => navigator.clipboard.readText()); }
  finally { await page.bringToFront(); }
}

async function keyboardWalk(page) {
  await page.keyboard.press('Tab');
  const first = await page.evaluate(() => ({
    tag: document.activeElement.tagName, href: document.activeElement.getAttribute('href')
  }));
  assert.deepEqual(first, { tag: 'A', href: '#main' }, 'Skip link is the first keyboard stop');
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'main', 'Skip link moves focus to main');
  const found = new Set();
  const limit = await page.locator('a[href],button,pre[tabindex]').count() + 8;
  for (let n = 0; n < limit; n++) {
    await page.keyboard.press('Tab');
    const focus = await page.evaluate(() => {
      const element = document.activeElement;
      const box = element.getBoundingClientRect(), style = getComputedStyle(element);
      return {
        tag: element.tagName, command: element.getAttribute('data-copy'), href: element.getAttribute('href'),
        visible: box.width > 0 && box.height > 0 && box.bottom > 0 && box.top < innerHeight &&
          box.right > 0 && box.left < innerWidth,
        indicator: (style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) >= 1) ||
          style.boxShadow !== 'none'
      };
    });
    if (focus.tag === 'BODY') continue;
    assert.ok(focus.visible, 'Keyboard focus stays visible: ' + JSON.stringify(focus));
    assert.ok(focus.indicator, 'Keyboard focus has a visible indicator: ' + JSON.stringify(focus));
    if (focus.command) found.add(focus.command);
  }
  assert.deepEqual([...found].sort(), [...commands].sort(), 'All command buttons are keyboard reachable');
  const button = page.locator('[data-copy="compare"]');
  await button.focus();
  await page.keyboard.press('Space');
  await page.waitForFunction(() => document.getElementById('copy-status').textContent.trim().length > 0);
  assert.equal(await readClipboard(page),
    await page.locator('#command-compare').textContent(), 'Keyboard copy writes the visible command');
  assert.equal(await page.evaluate(() => document.activeElement?.dataset.copy), 'compare',
    'Successful keyboard copy retains focus on its button');
}
async function downloadGuide(page, lang) {
  const link = page.locator('a[download][href$="offline-guide.txt"]');
  assert.equal(await link.count(), 1, lang + ' has a downloadable offline guide');
  const path = new URL(await link.getAttribute('href'), page.url()).pathname;
  assert.ok(assets.has(path), 'Downloaded guide belongs to the exact static source');
  const pending = page.waitForEvent('download');
  await link.click();
  const download = await pending;
  const stream = await download.createReadStream();
  assert.ok(stream, 'Real browser download stream');
  const chunks = [];
  let bytes = 0;
  for await (const chunk of stream) {
    bytes += chunk.length;
    assert.ok(bytes <= 256 * 1024, 'Bounded offline guide');
    chunks.push(chunk);
  }
  const actual = Buffer.concat(chunks);
  assert.equal(await download.failure(), null);
  assert.equal(sha256(actual), sha256(assets.get(path)), 'Download matches exact source bytes');
  const text = actual.toString('utf8');
  assert.ok(text.includes(nativeCommit) && text.includes(nativeSha256));
  assert.ok(text.includes('veyrost-review snapshot') && text.includes('veyrost-review compare'));
  return { bytes, sha256: sha256(actual) };
}
async function boundedGet(url, maxBytes = 1024 * 1024) {
  const response = await fetch(url, {
    redirect: 'manual', signal: AbortSignal.timeout(15000),
    headers: { 'user-agent': 'VEYROST-public-acceptance/1', accept: '*/*' }
  });
  let bytes = 0;
  const digest = createHash('sha256');
  if (response.body) for await (const chunk of response.body) {
    bytes += chunk.length;
    assert.ok(bytes <= maxBytes, 'Bounded public HTTP response');
    digest.update(chunk);
  }
  return { response, bytes, sha256: digest.digest('hex') };
}
async function assertPublishedAsset(path, expected, baseOrigin = origin) {
  const url = baseOrigin + path;
  const result = await boundedGet(url, 512 * 1024);
  assert.equal(result.response.status, 200, 'Published asset status ' + path);
  assert.equal(result.response.redirected, false, 'Canonical asset must not follow a redirect');
  assert.equal(result.response.url, url, 'Exact canonical response URL');
  assert.equal(result.response.headers.get('location'), null, 'Canonical asset has no Location');
  assert.equal(result.sha256, sha256(expected), 'Published exact source bytes ' + path);
  assert.equal(result.bytes, expected.length, 'Published exact byte count ' + path);
  assertSecurityHeaders(Object.fromEntries(result.response.headers));
}
async function assertRedirect(path, expected, baseOrigin = origin) {
  const url = baseOrigin + path;
  const result = await boundedGet(url, 512 * 1024);
  assert.equal(result.response.status, expected.status, 'Redirect status ' + path);
  assert.equal(result.response.redirected, false, 'Redirect response is inspected without following it');
  assert.equal(result.response.url, url, 'Exact redirect response URL');
  assert.equal(result.response.headers.has('set-cookie'), false, 'Redirect does not issue cookies');
  const location = result.response.headers.get('location');
  assert.ok(location, 'Redirect Location is required');
  assert.equal(new URL(location, url).href, baseOrigin + expected.location, 'Redirect target ' + path);
  // Do not assume that asset _headers apply to redirect responses. Full security
  // headers remain mandatory on the canonical content and the custom 404 page.
}
async function canonicalNegativeControls() {
  const expected = assets.get('/404.html');
  const redirect = { status: 307, location: '/404' };
  await assertRedirect('/404.html', redirect, localOrigin);
  await assertRedirect('/ru/index.html', { status: 307, location: '/ru/' }, localOrigin);
  await assertPublishedAsset('/404', expected, localOrigin);
  try {
    fixtureFault = 'wrong-redirect';
    await assert.rejects(() => assertRedirect('/404.html', redirect, localOrigin), /Redirect target \/404\.html/);
    fixtureFault = 'nested-relative-redirect';
    await assert.rejects(() => assertRedirect('/ru/index.html', { status: 307, location: '/ru/' }, localOrigin),
      /Redirect target \/ru\/index\.html/);
    fixtureFault = 'wrong-bytes';
    await assert.rejects(() => assertPublishedAsset('/404', expected, localOrigin), /Published exact source bytes \/404/);
  } finally {
    fixtureFault = null;
  }
  record('local HTTP canonicalization negative controls', {
    accepted: ['exact 307 and Location', 'nested HTML canonical destination', 'exact canonical source bytes'],
    rejected: ['wrong redirect destination', 'nested relative redirect destination', 'changed asset bytes']
  });
}
async function consoleNegativeControls() {
  const outcomes = [];
  for (const reason of ['Not Found', '']) {
    const context = await contextFor({}, localOrigin);
    try {
      fixtureFault = reason === '' ? 'empty-404-reason' : null;
      const page = await context.newPage();
      page.setDefaultTimeout(10000);
      page.setDefaultNavigationTimeout(20000);
      const expectedUrl = localOrigin + '/missing-hub-acceptance-path';
      const observation = observeHttpAndConsole(page, expectedUrl);
      const response = await page.goto(expectedUrl, { waitUntil: 'networkidle' });
      assert.equal(response.status(), 404);
      assert.equal(response.statusText(), reason, 'Actual local HTTP reason-phrase fixture');
      const positive = classifyPageErrors(observation);
      assert.equal(positive.expectedResponses.length, 1, 'Exactly the expected main-document 404');
      assert.equal(positive.expectedConsole.length, 1, 'Actual expected navigation diagnostic');
      assert.deepEqual(positive.unexpectedResponses, []);
      assert.deepEqual(positive.unexpectedConsole, []);
      // Reuse the exact document URL: URL equality alone must never excuse a
      // failed image request. The real response's request/frame/type distinguishes it.
      const imageUrl = expectedUrl;
      const failedResponse = page.waitForResponse(result => result.url() === imageUrl);
      const failedConsole = page.waitForEvent('console', {
        predicate: message => message.type() === 'error' && message.location().url === imageUrl
      });
      const imageFailed = page.evaluate(url => new Promise(resolve => {
        const image = document.createElement('img');
        image.alt = 'Synthetic missing-resource control';
        image.onload = () => resolve(false);
        image.onerror = () => resolve(true);
        image.src = url;
        document.body.append(image);
      }), imageUrl);
      const [missingImage, consoleMessage, failed] = await Promise.all([failedResponse, failedConsole, imageFailed]);
      assert.equal(missingImage.status(), 404);
      assert.equal(failed, true, 'Actual missing image load fails');
      const negative = classifyPageErrors(observation);
      assert.deepEqual(negative.unexpectedResponses, [{
        url: imageUrl, status: 404, resourceType: 'image', mainDocument: false
      }], 'An expected document 404 never permits a missing subresource');
      assert.ok(negative.unexpectedConsole.some(error => error.url === imageUrl),
        'Missing-resource console error is retained with its URL');
      assert.throws(() => assert.deepEqual(negative.unexpectedResponses, []), { code: 'ERR_ASSERTION' });
      assert.throws(() => assert.deepEqual(negative.unexpectedConsole, []), { code: 'ERR_ASSERTION' });
      outcomes.push({
        reason, accepted: positive.expectedConsole[0],
        rejected: { response: negative.unexpectedResponses[0], text: consoleMessage.text().slice(0, 1000) }
      });
    } finally {
      fixtureFault = null;
      await context.close();
    }
  }
  record('local browser expected-404 and missing-subresource controls', { outcomes });
}

async function publicBaselines() {
  for (const base of ['https://veyrost.com', 'https://studio.veyrost.com', 'https://account.veyrost.com']) {
    try {
      const result = await boundedGet(base + '/');
      const redirect = result.response.headers.get('location');
      const sanitizedRedirect = redirect ? new URL(redirect, base) : null;
      record('anonymous public HTTP observation', {
        origin: base, status: result.response.status, bytes: result.bytes, sha256: result.sha256,
        redirect: sanitizedRedirect ? sanitizedRedirect.origin + sanitizedRedirect.pathname : null,
        observedAt: new Date().toISOString()
      });
    } catch (error) {
      // A tool/network failure is an unavailable observation, not an outage claim.
      record('anonymous public HTTP observation unavailable', {
        origin: base, code: error.name || 'Error', observedAt: new Date().toISOString()
      });
    }
  }
}

try {
  await canonicalNegativeControls();
  await consoleNegativeControls();
  if (liveOrigin) await publicBaselines();
  record('static inventory and native source provenance', {
    assets: assets.size, totalBytes, nativeCommit, nativeSha256, mode: liveOrigin ? 'live' : 'local metadata fixture'
  });
  // Verify actual bytes over HTTP; a stale or unrelated deployed version cannot pass.
  let verifiedAssets = 0;
  for (const [path, asset] of publishedAssets) {
    await assertPublishedAsset(path, asset.data);
    verifiedAssets++;
  }
  assert.equal(verifiedAssets, assets.size - 2, 'Every asset except the two metadata files is verified');
  record('all published assets match checked-out source bytes', { verifiedAssets });
  for (const [path, expected] of htmlRedirects) await assertRedirect(path, expected);
  record('HTML source paths redirect to exact canonical URLs', {
    redirects: [...htmlRedirects].map(([path, rule]) => ({ path, ...rule }))
  });
  const successfulCopyMessages = new Set();
  const manualCopyMessages = new Set();
  const pageTitles = new Set();
  for (const locale of locales) {
    const context = await contextFor();
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin });
    await attachClipboardObserver(context);
    const page = await pageFor(context, { axe: true });
    await open(page, locale.path);
    const emblem = await visibleEmblem(page);
    assert.equal(await page.locator('html').getAttribute('lang'), locale.lang);
    assert.equal(await page.locator('main').count(), 1);
    assert.equal(await page.locator('h1').count(), 1);
    const title = await page.title();
    assert.ok(title.includes('DEVKIT') && title.length > 10);
    pageTitles.add(title);
    assert.equal(await page.locator('link[rel="canonical"]').getAttribute('href'), expectedOrigin + locale.path);
    const alternates = await page.locator('link[rel="alternate"][hreflang]').evaluateAll(nodes =>
      Object.fromEntries(nodes.map(node => [node.hreflang, node.href])));
    for (const other of locales) assert.equal(alternates[other.lang], expectedOrigin + other.path);
    assert.equal(alternates['x-default'], expectedOrigin + '/');
    const viewport = await page.locator('meta[name="viewport"]').getAttribute('content');
    assert.ok(viewport.includes('width=device-width') && !/user-scalable\s*=\s*no|maximum-scale\s*=\s*1/.test(viewport));
    const text = await page.locator('body').innerText();
    for (const value of [nativeCommit, nativeSha256, '0.3.0', 'MIT']) assert.ok(text.includes(value));
    assert.ok(await page.locator('a').evaluateAll((nodes, href) => nodes.some(node => node.href === href), nativeArchive),
      'Immutable native download link');
    for (const id of anchors) assert.equal(await page.locator('[id="' + id + '"]').count(), 1);
    const ids = await page.locator('[id]').evaluateAll(nodes => nodes.map(node => node.id));
    assert.equal(ids.length, new Set(ids).size, 'Unique document IDs');
    assert.equal(await page.locator('.exit-code[aria-label]').count(), 0,
      'Plain exit-code spans must not use prohibited generic-role naming');
    assert.deepEqual(await page.locator('.exit-code').allTextContents(), ['0', '1', '2', '3', '4'],
      'All native exit-code numbers remain readable');
    const resources = await page.locator('script[src],link[rel="stylesheet"],img[src],source[src]')
      .evaluateAll(nodes => nodes.map(node => node.src || node.href));
    for (const resource of resources) assert.equal(new URL(resource).origin, origin, 'Local runtime asset');
    assert.equal(await page.locator('script:not([src])').count(), 0, 'No inline executable payload');
    assert.equal(await page.locator('[role="status"]#copy-status[aria-live="polite"]').count(), 1);
    commandsByLanguage[locale.lang] = {};
    for (const id of commands) {
      const code = page.locator('#command-' + id);
      const button = page.locator('[data-copy="' + id + '"]');
      assert.equal(await button.count(), 1);
      assert.equal(await button.isVisible(), true);
      assert.ok((await button.getAttribute('aria-label') || await button.innerText()).trim());
      const value = await code.textContent();
      assert.ok(value.trim().length > 5);
      commandsByLanguage[locale.lang][id] = value;
      await button.click();
      assert.equal(await readClipboard(page), value);
      const status = (await page.locator('#copy-status').innerText()).trim();
      assert.ok(status.length > 3 && await page.locator('#copy-status').isVisible());
      successfulCopyMessages.add(status);
    }
    await verifyLinks(page);
    const guide = await downloadGuide(page, locale.lang);
    const axeIncomplete = new Set();
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      await reflow(page, locale.lang + '/' + width);
      const audit = await page.evaluate(() => axe.run(document, {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }
      }));
      assert.deepEqual(describeViolations(audit.violations), [],
        locale.lang + '/' + width + ' automated accessibility violations');
      for (const item of audit.incomplete) axeIncomplete.add(item.id);
    }
    // Start a fresh navigation so the first Tab tests the actual initial order.
    await open(page, locale.path);
    await page.setViewportSize({ width: 360, height: 900 });
    await keyboardWalk(page);
    await privacy(page, context);
    assert.deepEqual(await page.evaluate(() => window.__hubCspViolations), []);
    await context.setOffline(true);
    await page.locator('a[href="#coverage"]').first().click();
    assert.equal(new URL(page.url()).hash, '#coverage');
    await page.locator('[data-copy="before"]').click();
    assert.equal(await readClipboard(page),
      commandsByLanguage[locale.lang].before);
    await reflow(page, locale.lang + ' loaded offline');
    record('localized browser journey', {
      locale: locale.lang, widths, copiedCommands: commands.length, guide, emblem,
      axeIncomplete: [...axeIncomplete], offline: 'loaded page navigation and copy; no offline reload promise'
    });
    await context.close();

    for (const mode of ['unavailable', 'rejected']) {
      const fallbackContext = await contextFor();
      await fallbackContext.addInitScript(mode => {
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: mode === 'unavailable' ?
          undefined : { writeText: async () => { throw new DOMException('Denied in acceptance fixture', 'NotAllowedError'); } } });
      }, mode);
      const fallback = await pageFor(fallbackContext);
      await open(fallback, locale.path);
      await fallback.locator('[data-copy="install"]').focus();
      await fallback.keyboard.press('Enter');
      await fallback.waitForFunction(() => document.getElementById('copy-status').textContent.trim().length > 0);
      const selection = await fallback.evaluate(() => ({
        text: getSelection().toString(),
        focusContainsCommand: document.activeElement.contains(document.getElementById('command-install')),
        status: document.getElementById('copy-status').textContent.trim()
      }));
      assert.equal(selection.text, commandsByLanguage[locale.lang].install, 'Manual copy selects the complete command');
      assert.equal(selection.focusContainsCommand, true, 'Manual copy focuses the code block');
      assert.ok(/Ctrl|Control|⌘|Command/.test(selection.status), 'Fallback names a manual keyboard action');
      assert.equal(await fallback.locator('#copy-status').isVisible(), true);
      manualCopyMessages.add(selection.status);
      await fallback.keyboard.press('Tab');
      assert.notEqual(await fallback.evaluate(() => document.activeElement.tagName), 'BODY', 'No fallback focus trap');
      await privacy(fallback, fallbackContext);
      record('manual clipboard fallback', { locale: locale.lang, mode });
      await fallbackContext.close();
    }

    const noJsContext = await contextFor({ javaScriptEnabled: false });
    const noJs = await pageFor(noJsContext);
    await open(noJs, locale.path);
    for (const id of commands) {
      assert.equal(await noJs.locator('[data-copy="' + id + '"]').isVisible(), false);
      assert.equal(await noJs.locator('#command-' + id).textContent(), commandsByLanguage[locale.lang][id]);
    }
    await reflow(noJs, locale.lang + ' no JavaScript');
    const next = locales[(locales.indexOf(locale) + 1) % locales.length];
    const languageLink = noJs.locator('a[hreflang="' + next.lang + '"]').first();
    await languageLink.click();
    await noJs.waitForURL(origin + next.path);
    assert.equal(await noJs.locator('html').getAttribute('lang'), next.lang);
    record('no-JavaScript reading and language navigation', { locale: locale.lang, destination: next.lang });
    await noJsContext.close();
  }
  assert.equal(pageTitles.size, 3, 'Each localized page has its own title');
  assert.ok(successfulCopyMessages.size >= 3 && manualCopyMessages.size >= 3, 'Copy and fallback status are localized');
  for (const lang of ['tg', 'ru']) assert.deepEqual(commandsByLanguage[lang], commandsByLanguage.en,
    'Identical executable commands across translations');

  const errorContext = await contextFor();
  const errorPage = await pageFor(errorContext, {
    axe: true, expectedNotFound: origin + '/missing-hub-acceptance-path'
  });
  const missing = await open(errorPage, '/missing-hub-acceptance-path', 404);
  assert.equal(sha256(await missing.body()), sha256(assets.get('/404.html')),
    'Missing-page response is the exact custom 404 source');
  const errorEmblem = await visibleEmblem(errorPage);
  assert.equal(await errorPage.locator('h1').count(), 1);
  for (const locale of locales) assert.ok(await errorPage.locator('a[href="' + locale.path + '"]').count());
  for (const width of widths) {
    await errorPage.setViewportSize({ width, height: 900 });
    await reflow(errorPage, '404/' + width);
  }
  const errorAudit = await errorPage.evaluate(() => axe.run(document, {
    runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }
  }));
  assert.deepEqual(describeViolations(errorAudit.violations), [], '404 automated accessibility violations');
  const errorEvidence = classifyPageErrors(observationsByPage.get(errorPage));
  assert.equal(errorEvidence.expectedResponses.length, 1, 'Verified expected main-frame navigation 404');
  assert.deepEqual(errorEvidence.unexpectedResponses, []);
  assert.deepEqual(errorEvidence.unexpectedConsole, []);
  record('real 404 response with localized recovery links', {
    widths, emblem: errorEmblem, expectedResponse: errorEvidence.expectedResponses[0],
    expectedConsole: errorEvidence.expectedConsole
  });
  await errorContext.close();

  const securityContext = await contextFor();
  const securityPage = await pageFor(securityContext);
  await open(securityPage, '/');
  intentionalCsp = true;
  const probe = await securityPage.evaluate(async () => {
    const script = document.createElement('script');
    script.textContent = 'window.__hubInjected = true';
    document.body.append(script);
    const connectionBlocked = await fetch('/release.json').then(() => false, () => true);
    await new Promise(resolve => setTimeout(resolve, 100));
    return { inlineExecuted: window.__hubInjected === true, connectionBlocked, violations: window.__hubCspViolations };
  });
  intentionalCsp = false;
  assert.equal(probe.inlineExecuted, false);
  assert.equal(probe.connectionBlocked, true);
  assert.ok(probe.violations.some(value => value.startsWith('script-src')) && probe.violations.includes('connect-src'));
  record('CSP blocks injected script and browser connection', { directives: [...new Set(probe.violations)] });
  await securityContext.close();

  for (const path of ['/_headers', '/_redirects']) {
    const result = await boundedGet(origin + path);
    assert.equal(result.response.status, 404, 'Provider metadata is not served: ' + path);
  }
  for (const [path, expected] of redirects) await assertRedirect(path, expected);
  record('metadata is private to deployment and explicit redirects match');
  assert.deepEqual(thirdPartyRequests, [], 'No automatic third-party browser request, even if intercepted');
  assert.deepEqual(browserErrors, [], 'No page JavaScript exception');
  for (const observation of pageObservations) {
    const diagnostics = classifyPageErrors(observation);
    httpErrors.push(...diagnostics.unexpectedResponses);
    consoleErrors.push(...diagnostics.unexpectedConsole);
  }
  assert.deepEqual(httpErrors, [], 'No unexpected browser HTTP error');
  assert.deepEqual(consoleErrors, [], 'No unexpected browser console error');
  if (process.env.DEVKIT_HUB_COMMANDS_OUT && !liveOrigin) {
    await writeFile(process.env.DEVKIT_HUB_COMMANDS_OUT, JSON.stringify(commandsByLanguage.en, null, 2) + '\n',
      { flag: 'wx', mode: 0o600 });
  }
  console.log('DEVKIT_HUB_RESULT ' + JSON.stringify({
    sourceSha: process.env.SOURCE_SHA || null, observedAt: new Date().toISOString(),
    mode: liveOrigin ? 'live' : 'local provider-metadata fixture', origin,
    nativeCommit, nativeSha256, node: process.version,
    playwright: playwrightVersion, axe: axeVersion, chromium: browser.version(),
    assets: assets.size, totalBytes, locales: locales.map(value => value.lang), widths,
    scenarios: records.length, records, thirdPartyRequests, browserErrors, httpErrors, consoleErrors
  }));
} finally {
  await browser.close();
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
}
