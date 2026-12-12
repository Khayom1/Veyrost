import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateProjectBrief, saveProjectBrief, readProjectBrief, parseBriefService } from '../assets/project-brief.mjs';
const read = p => readFileSync(new URL('../'+p,import.meta.url),'utf8');
const values = h => [...h.matchAll(/<option value="([^"]+)"/g)].map(m=>m[1]);
test('all localized brief forms expose the same service types as the order form',()=>{
 const order = read('orders.html').match(/<select id="service"[^>]*>([\s\S]*?)<\/select>/)[1];
 const expected = values(order).filter(Boolean).sort();
 for(const suffix of ['', '-ru','-tg']){
  const brief = read('brief'+suffix+'.html').match(/<select id="brief-service"[^>]*>([\s\S]*?)<\/select>/)[1];
  assert.deepEqual(values(brief).sort(), expected);
 }
});
test('design briefs survive validated storage handoff',()=>{
 const draft={service:'design', title:'Navigation review', details:'Review the navigation and propose a clearer screen layout.'};
 const map=new Map();
 const storage={setItem:(k,v)=>map.set(k,v),getItem:k=>map.get(k),removeItem:k=>map.delete(k)};
 assert.deepEqual(validateProjectBrief(draft),draft);
 assert.equal(saveProjectBrief(storage,draft,100),true);
 assert.deepEqual(readProjectBrief(storage,101),draft);
 assert.equal(validateProjectBrief({...draft,service:'invalid'}),null);
});
test('localized service catalog and FAQ schema match visible copy',()=>{
 for(const suffix of ['', '-ru','-tg']){
  const h=read('services'+suffix+'.html');
  const schemas=[...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m=>JSON.parse(m[1]));
  const offer=h.match(/<section class="offer">([\s\S]*?)<\/section>/)[1];
  const cards=[...offer.matchAll(/<article><h3>([^<]+)<\/h3><p>([^<]+)<\/p>/g)].map(m=>[m[1],m[2]]);
  assert.equal(cards.length,5);
  const catalog=schemas.find(s=>s['@type']==='WebPage').mainEntity.itemListElement;
  assert.deepEqual(catalog.map(x=>[x.item.name,x.item.description]),cards);
  assert.ok(catalog.every(x=>x.item['@type']==='Thing'&&!x.item.provider&&!x.item.offers),'planned capabilities must not be advertised as active service offers');
  const faq=h.match(/<section class="brief" id="ordering-faq"[^>]*>([\s\S]*?)<\/section>/)[1];
  const entries=[...faq.matchAll(/<h3>([^<]+)<\/h3><p>([^<]+)<\/p>/g)].map(m=>[m[1],m[2]]);
  assert.deepEqual(schemas.find(s=>s['@type']==='FAQPage').mainEntity.map(x=>[x.name,x.acceptedAnswer.text]),entries);
 }
});

test('service query preselects only one recognized service without injecting user text',()=>{
 for(const type of ["website","web_app","mobile_app","telegram_bot","automation_ai","design","audit"]) assert.equal(parseBriefService('?service='+type),type);
 for(const q of ['', '?service=invalid', '?service=design&service=website', '?service=%3Cscript%3E', null, '?service='+'x'.repeat(2049)]) assert.equal(parseBriefService(q),null);
 for(const suffix of ['', '-ru','-tg']){
  const html=read('services'+suffix+'.html');
  const links=[...html.matchAll(/href="\/brief(?:-ru|-tg)?\?service=([^"]+)"/g)].map(x=>x[1]);
  assert.deepEqual(links.sort(), ["website","web_app","mobile_app","telegram_bot","automation_ai","design","audit"].sort());
  for(const type of links) assert.ok(html.includes('href="/brief'+suffix+'?service='+type+'"'));
 }
 const page=read('assets/project-brief-page.mjs');
 assert.match(page,/parseBriefService\(location\.search\)/);
 assert.match(page,/service\.value = requestedService/);
});
