import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {marketplaceWebhook,verifySignature} from '../studio/marketplace-webhook.mjs';
import worker from '../studio/ide-worker.mjs';
const secret='a-test-value-for-signature-verification-only';
const payload=JSON.stringify({action:'purchased',marketplace_purchase:{account:{id:1},plan:{id:2}}});
const sig='sha256='+createHmac('sha256',secret).update(payload).digest('hex');
const url='https://studio.veyrost.com';
const request=(signature=sig)=>new Request(url+'/github/marketplace/webhook',{method:'POST',headers:{'X-GitHub-Delivery':'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee','X-GitHub-Event':'marketplace_purchase','X-Hub-Signature-256':signature},body:payload});
test('Marketplace signatures reject tampering',async()=>{
 assert.equal(await verifySignature(secret,new TextEncoder().encode(payload),sig),true);
 assert.equal(await verifySignature(secret,new TextEncoder().encode(payload+' '),sig),false);
 assert.equal(await verifySignature(secret,new TextEncoder().encode(payload),'sha256=bad'),false);
});
test('Marketplace events require configured durable storage and valid signature',async()=>{
 assert.equal((await marketplaceWebhook(request(),{})).status,503);
 const writes=[];
 const env={STUDIO_MARKETPLACE_WEBHOOK_SECRET:secret,STUDIO_MARKETPLACE_DB:{prepare(sql){return {bind(...args){return {async run(){writes.push({sql,args})}}}}}}};
 assert.equal((await marketplaceWebhook(request('sha256='+'0'.repeat(64)),env)).status,401);
 assert.equal(writes.length,0);
 assert.equal((await marketplaceWebhook(request(),env)).status,200);
 assert.equal(writes.length,1);
 assert.match(writes[0].sql,/INSERT OR IGNORE/);
 assert.deepEqual(writes[0].args.slice(1,4),['purchased','1','2']);
});
test('SEO exposes only the factual public product page',async()=>{
 const about=await worker.fetch(new Request(url+'/about'),{});
 assert.equal(about.status,200);
 assert.equal(about.headers.get('X-Robots-Tag'),'index, follow');
 assert.match(await about.text(),/not yet registered or listed/);
 const root=await worker.fetch(new Request(url+'/'),{});
 assert.match(root.headers.get('X-Robots-Tag'),/noindex/);
 const sitemap=await(await worker.fetch(new Request(url+'/sitemap.xml'),{})).text();
 assert.match(sitemap,/https:\/\/studio\.veyrost\.com\/about/);
 const robots=await(await worker.fetch(new Request(url+'/robots.txt'),{})).text();
 assert.match(robots,/Disallow: \//);
 assert.match(robots,/Allow: \/about\$/);
});
