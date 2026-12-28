import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../studio/ide-worker.mjs';
import {accessibilityCSS} from '../studio/accessibility-css.mjs';

const base = 'https://studio.veyrost.com';
async function resource(path) {
  const response = await worker.fetch(new Request(base + path), {});
  assert.equal(response.status, 200, path);
  return response.text();
}
const [html, css, js] = await Promise.all(['/', '/studio.css', '/studio.js'].map(resource));
const guestProjectsCSS = css.match(/\/\* Guest project entry \*\/[\s\S]*?\/\* End guest project entry \*\//)?.[0];
assert.ok(guestProjectsCSS, 'guest entry rules exist in the served stylesheet');
const page = html.match(/<section id="page-projects"[^>]*>([\s\S]+?)<\/section>/)?.[1];
const active = page?.match(/<article[^>]+aria-labelledby="project-stat"[^>]*>([\s\S]+?)<\/article>/)?.[1];

test('the guest opens the current project before setup, statistics and library tasks', () => {
  assert.ok(active, 'current project has an accessible article');
  assert.match(active, /<h2>[\s\S]*id="project-stat"[\s\S]*<\/h2>/);
  const ids = ['open-editor', 'open-repository', 'file-stat', 'cloud-stat', 'dashboard-files', 'backup-options', 'new-project-options', 'device-library'];
  const positions = ids.map(id => page.indexOf('id="' + id + '"'));
  assert.ok(positions.every((n, i) => n >= 0 && (!i || n > positions[i-1])), ids.toString());
  assert.match(active, /<button[^>]+class="primary"[^>]+id="open-editor"[^>]+data-t="openEditor"/);
  assert.doesNotMatch(active, /<button[^>]+class="primary"[^>]+id="open-repository"/);
  assert.match(active, /<dl[^>]*>[\s\S]*<dt[^>]+data-t="files"[\s\S]*<dd id="file-stat"[\s\S]*<dt[^>]+data-t="cloud"[\s\S]*<dd id="cloud-stat"/);
});

test('existing backup imports are labelled, keyboard-focusable native file pickers', () => {
  for (const [id, key] of [['restore','import'], ['native-restore','nativeRestore']]) {
    const wrapper = [...active.matchAll(/<span class="guest-import">([\s\S]+?)<\/span>/g)].map(m => m[1])
      .find(markup => markup.includes('id="' + id + '"'));
    assert.ok(wrapper, id);
    const input = wrapper.match(/<input\b[^>]*>/)?.[0] ?? '';
    const label = wrapper.match(/<label\b[^>]*>/)?.[0] ?? '';
    assert.ok(label.includes('for="' + id + '"') && label.includes('data-t="' + key + '"'), id);
    assert.ok(input.includes('type="file"') && input.includes('accept=".json,application/json"'), id);
    assert.doesNotMatch(input, /\bhidden\b|\btabindex="-1"|aria-hidden="true"/);
    assert.ok(js.includes('$("' + id + '").onchange='), id + ' still handles native selection');
  }
  assert.match(guestProjectsCSS, /\.guest-import:focus-within\s*\{[^}]*outline:\s*2px solid/);
  assert.match(guestProjectsCSS, /@media \(forced-colors: active\)[\s\S]*\.guest-import:focus-within/);
});

test('all active-project controls remain singular and connected to the existing client', () => {
  for (const id of ['open-editor','open-repository','project-stat','file-stat','cloud-stat','dashboard-files','restore','native-restore','backup','zip','create-project','device-save','device-filter','cloud-sign-in']) {
    assert.equal(html.split('id="' + id + '"').length - 1, 1, id);
  }
  assert.match(js, /\$\("open-editor"\)\.onclick=\(\)=>\{setRepoView\("edit"\);switchPage\("editor"\)\}/);
  assert.match(js, /\$\("open-repository"\)\.onclick=\(\)=>\{switchPage\("editor"\);setRepoView\("browse"\)\}/);
  assert.ok(page.includes('data-jump="account"'));
});

test('the entry style is served once, before accessibility user-preference overrides', () => {
  assert.equal(css.split(guestProjectsCSS).length, 2);
  assert.ok(css.endsWith(accessibilityCSS));
  assert.match(guestProjectsCSS, /min-block-size: 44px/);
  assert.match(guestProjectsCSS, /@media \(max-width: 36rem\)/);
  assert.match(guestProjectsCSS, /grid-template-columns: repeat\(auto-fit, minmax\(min\(100%, 10\.5rem\), 1fr\)\)/);
});

test('primary button has at least WCAG AA text contrast in resting and hover states', () => {
  const color = name => guestProjectsCSS.match(new RegExp(name + ': (#[a-f0-9]{6})'))[1];
  const luminance = hex => hex.slice(1).match(/../g).map(c => parseInt(c, 16) / 255)
    .map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4)
    .reduce((sum, c, i) => sum + c * [.2126,.7152,.0722][i], 0);
  const ink = luminance(color('--guest-action-ink'));
  for (const bg of [color('--guest-action'), color('hover \\{ background')])
    assert.ok((luminance(bg) + .05) / (ink + .05) >= 4.5, bg);
});
