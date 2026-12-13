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

import {DatabaseSync} from "node:sqlite";
import {productSessionStore} from "../hosting/account-product-client.mjs";

test("two signed OIDC clients isolate owners, scopes, quotas, revocation and outages",async t=>{
 const keys=await crypto.subtle.generateKey({name:"ECDSA",namedCurve:"P-256"},true,["sign","verify"]);
 const jwk=await crypto.subtle.exportKey("jwk",keys.publicKey);
 const encode=value=>Buffer.from(JSON.stringify(value)).toString("base64url");
 function fixture(clientId,allowEmail){
  const db=new DatabaseSync(":memory:");
  t.after(()=>{if(db.isOpen)db.close();});
  const store=productSessionStore({
   sql:{exec:(q,...args)=>db.prepare(q).all(...args)},
   transactionSync(fn){
    db.exec("BEGIN");
    try{const result=fn();db.exec("COMMIT");return result;}
    catch(error){db.exec("ROLLBACK");throw error;}
   }
  },{limit:3});
  const redirect="https://"+clientId+".example.invalid/callback";
  let jwt;
  const adapter=productClient({...config,clientId,redirect,allowEmail,transport:async url=>
   url.endsWith("/oauth/token")?Response.json({id_token:jwt}):Response.json({keys:[{...jwk,kid:"one"}]})});
  const sessions=adapter.sessions({store,permissions:["read","write"]});
  const records=new Map();
  async function login(sub){
   const {transaction,url}=await adapter.start();
   assert.equal(new URL(url).searchParams.get("scope"),allowEmail?"openid email":"openid");
   const now=Math.floor(Date.now()/1000);
   const input=encode({alg:"ES256",kid:"one"})+"."+encode({iss:config.issuer,aud:clientId,sub,iat:now,exp:now+60,nonce:transaction.nonce,email_verified:true,email:"fixture@example.invalid"});
   jwt=input+"."+Buffer.from(await crypto.subtle.sign({name:"ECDSA",hash:"SHA-256"},keys.privateKey,new TextEncoder().encode(input))).toString("base64url");
   const result=await sessions.login(redirect+"?state="+transaction.state+"&code=fixture",async()=>transaction);
   assert.equal("email" in result.identity,allowEmail);
   return result.handle;
  }
  async function access(handle,operation,value){
   const auth=await sessions.authorize(handle,operation);
   if(auth.status!==200)return auth.status;
   const key=JSON.stringify(auth.owner);
   if(operation==="write")records.set(key,value);
   return records.get(key);
  }
  return {...sessions,access,login,store,db};
 }
 const a=fixture("one",true),b=fixture("two",false);
 a.store.grant("A",["read","write"]);a.store.grant("B",["read"]);b.store.grant("A",["read"]);
 const first=await a.login("A"),second=await b.login("A"),other=await a.login("B");
 assert.equal(await a.access(first,"write","private"),"private");
 assert.equal(await b.access(first,"read"),401);
 assert.equal(await b.access(second,"write"),403);
 assert.equal(await b.access(second,"read"),undefined);
 assert.equal(await a.access(other,"read"),undefined);
 assert.equal(await a.access(first,"read"),"private");
 assert.equal(await a.access(first,"read"),"private");
 assert.equal(await a.access(first,"read"),429);
 a.store.revoke("A");
 assert.equal(await a.access(first,"read"),401);
 await assert.rejects(a.login("A"),/session unavailable/);
 a.store.grant("A",["read"]);
 assert.equal(await a.access(first,"read"),401);
 await a.logout(other);
 assert.equal(await a.access(other,"read"),401);
 a.db.close();
 assert.equal(await a.access(first,"read"),503);
 assert.equal((await b.authorize(second,"read")).status,200);
});
