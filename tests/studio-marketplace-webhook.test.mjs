import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac, webcrypto} from 'node:crypto';
import {marketplaceWebhook} from '../studio/marketplace-webhook.mjs';
if (!globalThis.crypto) Object.defineProperty(globalThis,'crypto',{value:webcrypto});
const secret='fixture-only-'.repeat(3);
const id='abcdef01-2345-6789-abcd-ef0123456789';
const payload=JSON.stringify({action:'purchased',marketplace_purchase:{account:{id:1},plan:{id:2}}});
function fixture(){
 const rows=new Map();
 const env={STUDIO_MARKETPLACE_WEBHOOK_SECRET:secret,STUDIO_MARKETPLACE_DB:{prepare(sql){
  assert.match(sql,/INSERT OR IGNORE INTO studio_marketplace_events/);
  return {bind(delivery,action,account,plan){return {async run(){if(!rows.has(delivery))rows.set(delivery,{action,account,plan})}}}};
 }}};
 return {env,rows};
}
function request(delivery=id,{event='marketplace_purchase',valid=true,body=payload}={}){
 const signature='sha256='+createHmac('sha256',secret).update(body).digest('hex');
 return new Request('https://studio.veyrost.com/marketplace/webhook',{method:'POST',headers:{'X-GitHub-Delivery':delivery,'X-GitHub-Event':event,'X-Hub-Signature-256':valid?signature:'sha256='+'0'.repeat(64)},body});
}
test('delivery UUID is canonical and repeated deliveries are idempotent',async()=>{
 const {env,rows}=fixture();
 for(const delivery of [id.toUpperCase(),id,id.toUpperCase()])assert.equal((await marketplaceWebhook(request(delivery),env)).status,200);
 assert.deepEqual([...rows.keys()],[id]);
 assert.deepEqual(rows.get(id),{action:'purchased',account:'1',plan:'2'});
});
test('distinct valid deliveries remain distinct',async()=>{
 const {env,rows}=fixture();
 for(const delivery of [id,'abcdef02-2345-6789-abcd-ef0123456789'])assert.equal((await marketplaceWebhook(request(delivery),env)).status,200);
 assert.equal(rows.size,2);
});
test('invalid delivery and signature never persist rows',async()=>{
 const {env,rows}=fixture();
 assert.equal((await marketplaceWebhook(request('invalid'),env)).status,400);
 assert.equal((await marketplaceWebhook(request(id,{valid:false}),env)).status,401);
 assert.equal(rows.size,0);
});
test('signed ping never persists an event',async()=>{
 const {env,rows}=fixture();
 assert.equal((await marketplaceWebhook(request(id,{event:'ping'}),env)).status,200);
 assert.equal(rows.size,0);
});
test('unconfigured integration remains disabled',async()=>{
 assert.equal((await marketplaceWebhook(request(),{})).status,503);
});
