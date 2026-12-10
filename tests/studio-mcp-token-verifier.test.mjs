import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {createPinnedTokenVerifier} from '../studio/mcp-token-verifier.mjs';
import {MCP_RESOURCE} from '../studio/mcp-connector.mjs';
const now=1800000000000,issuer='https://auth.example.test',client='studio-client';
const encode=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
const claims=()=>({iss:issuer,aud:MCP_RESOURCE,client_id:client,iat:now/1000,exp:now/1000+600});
async function pair(kid){const keys=await webcrypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);return {privateKey:keys.privateKey,jwk:{...await webcrypto.subtle.exportKey('jwk',keys.publicKey),kid,alg:'ES256',use:'sig'}}}
async function sign(p,c=claims(),h={alg:'ES256',typ:'at+jwt',kid:p.jwk.kid}){const payload=encode(h)+'.'+encode(c),sig=await webcrypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},p.privateKey,Buffer.from(payload));return payload+'.'+Buffer.from(sig).toString('base64url')}
const config=publicKeys=>({issuer,clients:[client],publicKeys,clock:()=>now});
const expected={issuer,audience:MCP_RESOURCE};
test('real WebCrypto signatures, pinned key rotation, and client/audience/time restrictions',async()=>{
 const a=await pair('current'),b=await pair('next'),foreign=await pair('foreign'),verify=await createPinnedTokenVerifier(config([a.jwk,b.jwk]));
 assert.deepEqual(await verify(await sign(a),expected),claims());assert.deepEqual(await verify(await sign(b),expected),claims());
 for(const patch of [{iss:'https://wrong.test'},{aud:'other'},{aud:[MCP_RESOURCE]},{client_id:'other'},{exp:now/1000},{exp:now/1000+901},{iat:now/1000+1},{iat:now/1000-901},{nbf:now/1000+1}])assert.equal(await verify(await sign(a,{...claims(),...patch}),expected),null);
 assert.equal(await verify(await sign(foreign,claims(),{alg:'ES256',typ:'at+jwt',kid:'current'}),expected),null);
 for(const h of [{alg:'none',typ:'at+jwt',kid:'current'},{alg:'HS256',typ:'at+jwt',kid:'current'},{alg:'ES256',typ:'JWT',kid:'current'},{alg:'ES256',typ:'at+jwt',kid:'missing'},{alg:'ES256',typ:'at+jwt',kid:'current',jku:'https://example.test/keys'},{alg:'ES256',typ:'at+jwt',kid:'current',crit:['custom']}])assert.equal(await verify(await sign(a,claims(),h),expected),null);
 const original=await sign(a);const [h,bod,s]=original.split('.');assert.equal(await verify(h+'.'+encode({...claims(),extra:true})+'.'+s,expected),null);
 for(const bad of ['', 'a.b.c','x'.repeat(4097),original+'.x',h+'.'+bod+'.'+s+'=',h+'.'+bod+'.'+Buffer.alloc(63).toString('base64url')])assert.equal(await verify(bad,expected),null);
 assert.equal(await verify(original,{issuer,audience:'other'}),null);
});
test('configuration rejects private keys, duplicate keys and invalid algorithms',async()=>{
 const a=await pair('current');
 for(const keys of [[],[a.jwk,a.jwk],[{...a.jwk,d:'private'}],[{...a.jwk,alg:'HS256'}],[{...a.jwk,key_ops:['sign']}],[{...a.jwk,x:'bad'}]])await assert.rejects(()=>createPinnedTokenVerifier(config(keys)));
 await assert.rejects(()=>createPinnedTokenVerifier({...config([a.jwk]),clients:[]}));
});
