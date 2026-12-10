import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const html = read('index.html');
const llms = read('llms.txt');
const { dictionaries } = await import('data:text/javascript;base64,' + Buffer.from(read('assets/veyrost-i18n.js')).toString('base64'));

test('homepage makes acceptance, external costs and sensitive data boundaries visible', () => {
  const section = html.match(/<section class="section" aria-labelledby="home-order-expectations">([\s\S]*?)<\/section>/)?.[1];
  assert.ok(section);
  assert.match(section, /does not guarantee acceptance or a delivery date/);
  assert.match(section, /larger projects may be limited to a working MVP/);
  assert.match(section, /not automatically included/);
  assert.match(section, /without sharing passwords, private keys, verification codes or sensitive customer data/);
  for (const href of ['/brief', '/services', 'privacy.html']) assert.ok(section.includes('href="' + href + '"'));
  const cost = html.match(/<p id="home-order-cost"[^>]*>([^<]+)<\/p>/)?.[1];
  assert.ok(cost);
  assert.equal((cost.match(/Accepted development work/g) || []).length, 1);
  assert.match(cost, /20 VRC/);
  assert.match(cost, /not money/);
  for (const key of [...section.matchAll(/<(?:h2|h3|p)(?:\s[^>]*)?>([^<]+)<\/(?:h2|h3|p)>/g)].map(m => m[1]).concat(cost)) {
    for (const lang of ['en','ru','tj']) assert.ok(dictionaries[lang][key], lang + ': ' + key);
    for (const lang of ['ru','tj']) assert.notEqual(dictionaries[lang][key], key);
  }
});

test('AI discovery guidance uses the same intake boundaries and official links', () => {
  assert.match(llms, /20 VRC from free account credits/);
  assert.match(llms, /not money/);
  assert.match(llms, /Do not submit passwords, private keys, verification codes or sensitive customer data/);
  for (const path of ['brief','orders','privacy']) assert.ok(llms.includes('https://veyrost.com/' + path + ')'));
});
