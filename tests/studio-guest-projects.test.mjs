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

test('both existing file pickers have translated native keyboard buttons', () => {
  for (const [id, key] of [['restore','import'], ['native-restore','nativeRestore']]) {
    const button = [...active.matchAll(/<button\b[^>]*>[^<]+<\/button>/g)].map(m => m[0])
      .find(markup => markup.includes('data-guest-import="' + id + '"'));
    assert.ok(button, id);
    assert.match(button, /type="button"/);
    assert.ok(button.includes('data-t="' + key + '"'), id);
    assert.doesNotMatch(button, /\bhidden\b|\btabindex="-1"|aria-hidden="true"/);
    const input = [...active.matchAll(/<input\b[^>]*>/g)].map(m => m[0]).find(markup => markup.includes('id="' + id + '"'));
    assert.ok(input && input.includes('type="file"') && input.includes('accept=".json,application/json"') && /\bhidden\b/.test(input), id);
    assert.ok(js.includes('$("' + id + '").onchange='), id + ' still handles native selection');
  }
  assert.match(guestProjectsCSS, /button\.guest-import:focus-visible\s*\{[^}]*outline:\s*2px solid/);
  assert.match(guestProjectsCSS, /@media \(forced-colors: active\)[\s\S]*button\.guest-import:focus-visible/);
  assert.doesNotMatch(guestProjectsCSS, /\.guest-import > input\[type=file\][^}]*opacity:\s*0/);
});
test('the two real buttons dispatch only to their exact enabled native inputs and mirror disabled state', () => {
  const ids=['restore','native-restore'];
  const inputs=Object.fromEntries(ids.map(id=>[id,{disabled:false, clicks:0,click(){this.clicks++}}]));
  const buttons=Object.fromEntries(ids.map(id=>[id,{disabled:false}]));
  const document={querySelector(selector){
    const id=ids.find(id=>selector==='#backup-options [data-guest-import="'+id+'"]');
    assert.ok(id,'only the two existing backup controls may be resolved');
    return buttons[id];
  }};
  const $=id=>{assert.ok(ids.includes(id),id);return inputs[id]};
  const start=js.indexOf('function guestImportButton('), end=js.indexOf('function status(){',start);
  assert.ok(start>=0&&end>start);
  const controls=new Function('document','$', js.slice(start,end)+';return {bindGuestImportButtons,updateGuestImportButtons}')(document,$);
  controls.bindGuestImportButtons();
  buttons.restore.onclick();
  assert.equal(inputs.restore.clicks,1);
  assert.equal(inputs['native-restore'].clicks,0);
  buttons['native-restore'].onclick();
  assert.equal(inputs['native-restore'].clicks,1);
  inputs['native-restore'].disabled=true;
  controls.updateGuestImportButtons();
  assert.equal(buttons['native-restore'].disabled,true);
  assert.equal(buttons.restore.disabled,false);
  buttons['native-restore'].onclick(); // Guard even an already delivered stale action.
  assert.equal(inputs['native-restore'].clicks,1);
  inputs['native-restore'].disabled=false;
  controls.updateGuestImportButtons();
  assert.equal(buttons['native-restore'].disabled,false);
  buttons['native-restore'].onclick();
  assert.equal(inputs['native-restore'].clicks,2);
  assert.match(js, /\$\("native-restore"\)\.disabled=!!user\|\|busy\|\|deviceBusy\|\|authBusy;updateGuestImportButtons\(\);/);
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
