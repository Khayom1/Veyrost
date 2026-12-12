import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = p => readFileSync(new URL('../'+p,import.meta.url),'utf8');
const html=read('index.html'),llms=read('llms.txt');
const {dictionaries}=await import('data:text/javascript;base64,'+Buffer.from(read('assets/veyrost-i18n.js')).toString('base64'));
test('homepage explains product focus and future services in all languages',()=>{
 const section=html.match(/<section class="section" aria-labelledby="home-order-expectations">([\s\S]*?)<\/section>/)?.[1];
 assert.ok(section);assert.match(section,/Custom software development and new orders are postponed/);
 assert.doesNotMatch(html,/href="(?:orders\.html|\/orders)#order-form"/);
 assert.match(section,/href="account\.html"/);
 for(const key of [...section.matchAll(/<(?:h2|p)(?:\s[^>]*)?>([^<]+)<\/(?:h2|p)>/g)].map(m=>m[1])){
  for(const lang of ['en','ru','tj'])assert.ok(dictionaries[lang][key],lang+': '+key);
  for(const lang of ['ru','tj'])assert.notEqual(dictionaries[lang][key],key);
 }
});
test('AI discovery explains order pause and retains support and privacy links',()=>{
 assert.match(llms,/New custom development requests are not accepted/);
 assert.match(llms,/Do not submit passwords, private keys, verification codes or sensitive customer data/);
 for(const path of ['brief','orders','privacy'])assert.ok(llms.includes('https://veyrost.com/'+path+')'));
});
test('intake is closed on the client and guarded by database rollout script',()=>{
 const orders=read('orders.html'),sql=read('supabase/ORDER-INTAKE-PAUSE.sql');
 assert.match(orders,/const ORDER_INTAKE_ENABLED = false/);
 assert.match(orders,/e\.preventDefault\(\);if\(!ORDER_INTAKE_ENABLED\)return;/);
 assert.match(orders,/id="order-form" hidden/);
 assert.match(sql,/BEFORE INSERT ON public\.orders\s+FOR EACH STATEMENT/);
 assert.match(sql,/RAISE EXCEPTION 'order_intake_paused'/);
 assert.doesNotMatch(sql,/DELETE FROM|UPDATE public\.orders|DROP TABLE|DISABLE ROW LEVEL SECURITY/i);
});

test('the main corporate pathways distinguish products, projects and company',()=>{
 const pathways=html.match(/<section class="container pathways">([\s\S]*?)<\/section>/)?.[1];
 assert.ok(pathways);
 assert.deepEqual([...pathways.matchAll(/<a href="([^"]+)"/g)].map(x=>x[1]),["/products","/projects","/company"]);
 const key="Learn about our purpose, founder, engineering principles and official updates.";
 for(const lang of ["ru","tj"]){assert.ok(dictionaries[lang][key]);assert.notEqual(dictionaries[lang][key],key);}
});
