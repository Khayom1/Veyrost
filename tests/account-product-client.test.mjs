import test from "node:test";
import assert from "node:assert/strict";
import {productClient} from "../hosting/account-product-client.mjs";
const config={issuer:"https://auth.example.invalid/auth/v1",clientId:"public-client",redirect:"https://app.example.invalid/callback"};
test("product callback binds issuer, client, scope, callback, state and expiry before exchange",async()=>{
 let calls=0;
 const adapter=productClient({...config,transport:async()=>{calls++;throw Error("unexpected exchange");}});
 const {url,transaction}=await adapter.start();
 const params=new URL(url).searchParams;
 assert.equal(params.get("scope"),"openid");
 assert.equal(params.get("code_challenge_method"),"S256");
 assert.equal(params.get("code_challenge"),Buffer.from(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(transaction.verifier))).toString("base64url"));
 assert.ok(!url.includes(transaction.verifier));
 const callback=config.redirect+"?code=synthetic&state="+transaction.state;
 for(const invalid of [callback+"&state=duplicate",callback+"&code=other",callback+"&iss=other",callback+"#fragment",callback+"&error=denied",callback.replace("/callback","/elsewhere")]){
  await assert.rejects(adapter.finish(invalid,async()=>transaction),/invalid callback/);
 }
 for(const patch of [{state:"other"},{expiresAt:0},{issuer:"other"},{clientId:"other"},{redirect:"other"}]){
  await assert.rejects(adapter.finish(callback,async()=>({...transaction,...patch})),/invalid transaction/);
 }
 assert.equal(calls,0);
});
test("product rejects forged or misbound ID token claims",async()=>{
 const keys=await crypto.subtle.generateKey({name:"ECDSA",namedCurve:"P-256"},true,["sign","verify"]);
 const jwk=await crypto.subtle.exportKey("jwk",keys.publicKey);
 let jwt;
 const adapter=productClient({...config,transport:async url=>url.endsWith("/oauth/token")?Response.json({id_token:jwt}):Response.json({keys:[{...jwk,kid:"one"}]})});
 const encode=x=>Buffer.from(JSON.stringify(x)).toString("base64url");
 const {transaction}=await adapter.start();
 const callback=config.redirect+"?state="+transaction.state+"&code=fixture";
 const base={iss:config.issuer,aud:config.clientId,iat:Math.floor(Date.now()/1000),exp:Math.floor(Date.now()/1000)+60,nonce:transaction.nonce,sub:"owner",email:"fixture@example.invalid",email_verified:true};
 for(const delta of [{nonce:"other"},{aud:"other"},{iss:"other"},{exp:0},{sub:""},{nbf:base.exp},{azp:"other"},{}]){
  const input=encode({alg:"ES256",kid:"one"})+"."+encode({...base,...delta});
  const sig=await crypto.subtle.sign({name:"ECDSA",hash:"SHA-256"},keys.privateKey,new TextEncoder().encode(input));
  jwt=input+"."+Buffer.from(sig).toString("base64url");
  if(Object.keys(delta).length)await assert.rejects(adapter.finish(callback,async()=>transaction),/invalid claims/);
  else assert.deepEqual(await adapter.finish(callback,async()=>transaction),{issuer:config.issuer,subject:"owner"});
 }
 jwt=jwt.replace(jwt.split(".")[1],encode({...base,sub:"forged"}));
 await assert.rejects(adapter.finish(callback,async()=>transaction),/invalid signature/);
});
