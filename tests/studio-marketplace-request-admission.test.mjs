import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac,webcrypto} from 'node:crypto';
import {marketplaceWebhook} from '../studio/marketplace-webhook.mjs';
if(!globalThis.crypto)Object.defineProperty(globalThis,'crypto',{value:webcrypto});
const secret='fixture-only-'.repeat(3),id='abcdef01-2345-6789-abcd-ef0123456789';
const payload=Buffer.from(JSON.stringify({action:'purchased',marketplace_purchase:{account:{id:1},plan:{id:2}}}));
const sign=bytes=>'sha256='+createHmac('sha256',secret).update(bytes).digest('hex');
function fixture(){const writes=[];return {writes,env:{STUDIO_MARKETPLACE_WEBHOOK_SECRET:secret,STUDIO_MARKETPLACE_DB:{prepare(){return{bind(...args){return{async run(){writes.push(args)}}}}}}}}}
function req(body,{signature=sign(payload),length,event='marketplace_purchase'}={}){const headers={'X-GitHub-Delivery':id,'X-GitHub-Event':event,'X-Hub-Signature-256':signature};if(length!==undefined)headers['Content-Length']=length;return new Request('https://studio.veyrost.com/marketplace/webhook',{method:'POST',headers,body,duplex:'half'})}
async function expectResponse(request,status,{writes=0}={}){const f=fixture(),res=await marketplaceWebhook(request,f.env);assert.equal(res.status,status);assert.equal(res.headers.get('cache-control'),'no-store');assert.equal(f.writes.length,writes);assert.deepEqual(await res.json(),{ok:status===200});}
test('malformed signature is rejected before attempting to acquire a body reader',async()=>{let touched=0;const r={method:'POST',headers:req(payload,{signature:'invalid'}).headers,body:{getReader(){touched++;throw Error('fixture')}}};await expectResponse(r,401);assert.equal(touched,0)});
test('errored stream returns a controlled failure without writes',async()=>{const body=new ReadableStream({pull(controller){controller.error(Error('fixture failure'))}});await expectResponse(req(body),400)});
test('oversized stream with rejected cancellation still returns 413',async()=>{const body=new ReadableStream({pull(c){c.enqueue(new Uint8Array(262145))},cancel(){throw Error('fixture cancel')}});await expectResponse(req(body),413)});
test('authenticated malformed UTF-8 is rejected instead of repaired',async()=>{const body=Buffer.concat([payload.subarray(0,-1),Buffer.from(',"extra":"'),Buffer.from([0xff]),Buffer.from('"}')]);await expectResponse(req(body,{signature:sign(body)}),400)});
test('malformed declared length is rejected without writes',async()=>{await expectResponse(req(payload,{length:'invalid'}),400)});
test('valid signed multi-chunk payload remains accepted',async()=>{let i=0;const body=new ReadableStream({pull(c){if(i>=payload.length)c.close();else c.enqueue(payload.subarray(i,++i))}});await expectResponse(req(body),200,{writes:1})});
test('valid declared length and exact maximum signed ping are accepted',async()=>{const body=Buffer.alloc(262144,97);await expectResponse(req(body,{signature:sign(body),event:'ping',length:String(body.length)}),200)});
test('declared oversize is rejected even for a short payload',async()=>{await expectResponse(req(payload,{length:'262145'}),413)});
test('wrong but well-formed signature does not write',async()=>{await expectResponse(req(payload,{signature:'sha256='+'0'.repeat(64)}),401)});
test('declared length mismatch is rejected even with a valid signature',async()=>{await expectResponse(req(payload,{length:String(payload.length-1)}),400)});
test('oversized stream with pending cancellation does not hang response',async()=>{const body=new ReadableStream({pull(c){c.enqueue(new Uint8Array(262145))},cancel(){return new Promise(()=>{})}});await expectResponse(req(body),413)});
