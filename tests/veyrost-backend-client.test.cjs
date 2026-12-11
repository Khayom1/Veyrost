"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "..", "assets", "veyrost-backend.js"), "utf8");
const PUBLIC_KEY = "sb_publishable_ALKlho-Snz1qsAADSyiB_Q_bTUQFGsL";

function createClientHarness(expiresIn = 3600) {
  let now = 1_000;
  const calls = [];
  let signInCount = 0;
  let signInGate = null;
  let refreshCount = 0;
  let failNextSignIn = false;
  let failNextSignOut = false;
  let failNextRefreshRequest = false;
  let invalidNextRefreshPayload = false;
  let refreshGate = null;
  let signOutGate = null;
  const FakeDate = class extends Date { static now() { return now; } };
  const fakeFetch = async (url, init = {}) => {
    calls.push({ url:String(url), init });
    if (String(url).endsWith("/veyrost-auth")) {
      const body = JSON.parse(init.body || "{}");
      if (body.action === "sign_in") {
        if (failNextSignIn) { failNextSignIn = false; return Response.json({error:"invalid credentials"},{status:401}); }
        signInCount += 1;
        const requestNumber=signInCount;
        if (signInGate) { const gate=signInGate; signInGate=null; await gate; }
        return Response.json({access_token:requestNumber===1?"user.jwt":`user-${requestNumber}.jwt`,refresh_token:`refresh-${requestNumber}`,expires_in:expiresIn,publishable_key:PUBLIC_KEY});
      }
      if (body.action === "refresh") {
        refreshCount += 1;
        if (refreshGate) await refreshGate;
        if (failNextRefreshRequest) { failNextRefreshRequest = false; return Response.json({error:"refresh_unavailable"},{status:503}); }
        if (invalidNextRefreshPayload) { invalidNextRefreshPayload = false; return Response.json({ok:true}); }
        return Response.json({access_token:"refreshed.jwt",refresh_token:"refresh-rotated",expires_in:3600,publishable_key:PUBLIC_KEY});
      }
      if (body.action === "sign_out") {
        if (signOutGate) await signOutGate;
        if (failNextSignOut) { failNextSignOut = false; return Response.json({error:"auth_sign_out_failed"},{status:502}); }
        return Response.json({ok:true,publishable_key:PUBLIC_KEY});
      }
      return Response.json({ok:true,publishable_key:PUBLIC_KEY});
    }
    return Response.json({ok:true});
  };
  const window = {};
  vm.runInNewContext(source, { window, fetch:fakeFetch, Headers, Response, Date:FakeDate, JSON, String, Object, Error, Number, Promise });
  return { api:window.VeyrostBackend, calls, setNow(value) { now=value; }, failNextSignIn() { failNextSignIn=true; }, failNextSignOut() { failNextSignOut=true; }, failNextRefreshRequest() { failNextRefreshRequest=true; }, invalidNextRefreshPayload() { invalidNextRefreshPayload=true; }, setRefreshGate(value) { refreshGate=value; }, setSignInGate(value) { signInGate=value; }, setSignOutGate(value) { signOutGate=value; }, get refreshCount() { return refreshCount; } };
}

test("sign-in uses public Supabase key, then proxies requests with the user JWT only", async () => {
  const h=createClientHarness();
  await h.api.signIn("user@example.com","password123");
  assert.equal(h.calls[0].url.endsWith("/veyrost-auth"),true);
  assert.equal(new Headers(h.calls[0].init.headers).get("apikey"),PUBLIC_KEY);
  assert.equal(new Headers(h.calls[0].init.headers).has("authorization"),false);

  await h.api.fetch("https://api.deepseek.com/chat/completions",{
    method:"POST",
    headers:{"Authorization":"Bearer browser-provider-secret","Content-Type":"application/json"},
    body:"{}"
  });
  const proxy=h.calls[1];
  assert.equal(proxy.url.endsWith("/veyrost-proxy"),true);
  assert.equal(new Headers(proxy.init.headers).get("authorization"),"Bearer user.jwt");
  assert.equal(new Headers(proxy.init.headers).get("apikey"),PUBLIC_KEY);
  const payload=JSON.parse(proxy.init.body);
  assert.equal(payload.target,"https://api.deepseek.com/chat/completions");
  assert.equal(payload.headers.authorization,undefined);
  assert.equal(payload.headers["content-type"],"application/json");
});

test("expired user JWT is refreshed before the proxy request", async () => {
  const h=createClientHarness(1);
  await h.api.signIn("user@example.com","password123");
  h.setNow(3_000);
  await h.api.fetch("https://api.github.com/repos/octocat/Hello-World",{method:"GET"});
  const refresh=h.calls.find(x=>x.url.endsWith("/veyrost-auth") && JSON.parse(x.init.body).action==="refresh");
  assert.ok(refresh,"refresh request should be sent");
  assert.equal(JSON.parse(refresh.init.body).refresh_token,"refresh-1");
  const proxy=h.calls.at(-1);
  assert.equal(JSON.parse(proxy.init.body).target,"https://api.github.com/repos/octocat/Hello-World");
  assert.equal(new Headers(proxy.init.headers).get("authorization"),"Bearer refreshed.jwt");
});

test("refresh response without a token pair clears stale session and never reaches the proxy", async () => {
  const h=createClientHarness(1);
  await h.api.signIn("user@example.com","password123");
  h.setNow(3_000);
  h.invalidNextRefreshPayload();
  await assert.rejects(
    ()=>h.api.fetch("https://api.github.com/repos/octocat/Hello-World",{method:"GET"}),
    /ворид шавед/
  );
  assert.equal(h.api.isAuthenticated(),false);
  assert.equal(h.api.accessToken(),"");
  assert.equal(h.calls.some(x=>x.url.endsWith("/veyrost-proxy")),false);
});

test("sign-out clears the in-memory session", async () => {
  const h=createClientHarness();
  await h.api.signIn("user@example.com","password123");
  await h.api.signOut();
  assert.equal(h.api.isAuthenticated(),false);
  await assert.rejects(()=>h.api.fetch("https://api.deepseek.com/chat/completions",{method:"POST",body:"{}"}),/ворид шавед/);
});

test("sign-out keeps the local session cleared when remote revocation fails", async () => {
  const h=createClientHarness();
  await h.api.signIn("user@example.com","password123");
  h.failNextSignOut();
  await assert.rejects(()=>h.api.signOut(),/auth_sign_out_failed/);
  assert.equal(h.api.isAuthenticated(),false);
  assert.equal(h.api.accessToken(),"");
});

test("concurrent expired-session requests share one refresh-token rotation", async () => {
  const h=createClientHarness(1);
  await h.api.signIn("user@example.com","password123");
  h.setNow(3_000);
  let release;
  h.setRefreshGate(new Promise(resolve=>{release=resolve;}));
  const first=h.api.fetch("https://api.github.com/repos/octocat/Hello-World",{method:"GET"});
  const second=h.api.fetch("https://api.deepseek.com/chat/completions",{method:"POST",body:"{}"});
  await Promise.resolve();
  assert.equal(h.refreshCount,1,"only one refresh request may consume the rotating refresh token");
  release();
  await Promise.all([first,second]);
  assert.equal(h.refreshCount,1);
  assert.equal(h.api.accessToken(),"refreshed.jwt");
});

test("failed account switch clears the previous authenticated session", async () => {
  const h=createClientHarness();
  await h.api.signIn("first@example.com","password123");
  assert.equal(h.api.isAuthenticated(),true);
  h.failNextSignIn();
  await assert.rejects(()=>h.api.signIn("second@example.com","wrong-password"),/invalid credentials/);
  assert.equal(h.api.isAuthenticated(),false);
  assert.equal(h.api.accessToken(),"");
});

test("a late sign-in response is revoked locally when a newer sign-in supersedes it", async () => {
  const h=createClientHarness();
  let release;
  h.setSignInGate(new Promise(resolve=>{release=resolve;}));
  const staleRequest=h.api.signIn("first@example.com","password123");
  await Promise.resolve();
  await h.api.signIn("second@example.com","password123");
  assert.equal(h.api.accessToken(),"user-2.jwt");
  release();
  await assert.rejects(staleRequest,error=>error.code==="auth_session_superseded");
  const cleanup=h.calls.find(x=>x.url.endsWith("/veyrost-auth") && JSON.parse(x.init.body).action==="sign_out");
  assert.ok(cleanup,"superseded server session must be revoked");
  assert.equal(JSON.parse(cleanup.init.body).access_token,"user.jwt");
  assert.equal(JSON.parse(cleanup.init.body).scope,"local");
  assert.equal(h.api.accessToken(),"user-2.jwt");
  assert.equal(h.api.isAuthenticated(),true);
});

test("a late refresh response cannot overwrite a newer sign-in session", async () => {
  const h=createClientHarness(1);
  await h.api.signIn("first@example.com","password123");
  h.setNow(3_000);
  let release;
  h.setRefreshGate(new Promise(resolve=>{release=resolve;}));
  const staleRequest=h.api.fetch("https://api.github.com/repos/octocat/Hello-World",{method:"GET"}).catch(error=>error);
  await Promise.resolve();
  await h.api.signIn("second@example.com","password123");
  assert.equal(h.api.accessToken(),"user-2.jwt");
  release();
  const result=await staleRequest;
  assert.equal(result.code,"auth_session_superseded");
  const cleanup=h.calls.find(x=>x.url.endsWith("/veyrost-auth") && JSON.parse(x.init.body).action==="sign_out");
  assert.ok(cleanup,"superseded refresh session must be revoked");
  assert.equal(JSON.parse(cleanup.init.body).access_token,"refreshed.jwt");
  assert.equal(JSON.parse(cleanup.init.body).scope,"local");
  assert.equal(h.api.accessToken(),"user-2.jwt");
  assert.equal(h.api.isAuthenticated(),true);
});

test("sign-out waits for an in-flight refresh and revokes the rotated access token", async () => {
  const h=createClientHarness(1);
  await h.api.signIn("user@example.com","password123");
  h.setNow(3_000);
  let release;
  h.setRefreshGate(new Promise(resolve=>{release=resolve;}));
  const pending=h.api.fetch("https://api.github.com/repos/octocat/Hello-World",{method:"GET"});
  await Promise.resolve();
  const signingOut=h.api.signOut();
  assert.equal(h.api.isAuthenticated(),false);
  assert.equal(h.api.accessToken(),"");
  const blocked=assert.rejects(pending,/ворид шавед/);
  release();
  await Promise.all([blocked,signingOut]);
  assert.equal(h.calls.some(x=>x.url.endsWith("/veyrost-proxy")),false);
  const signOutCall=h.calls.find(x=>x.url.endsWith("/veyrost-auth") && JSON.parse(x.init.body).action==="sign_out");
  assert.ok(signOutCall);
  assert.equal(JSON.parse(signOutCall.init.body).access_token,"refreshed.jwt");
  assert.equal(h.api.isAuthenticated(),false);
});

test("sign-out revokes the original session when an in-flight refresh fails", async () => {
  const h=createClientHarness(1);
  await h.api.signIn("user@example.com","password123");
  h.setNow(3_000);
  let release;
  h.setRefreshGate(new Promise(resolve=>{release=resolve;}));
  h.failNextRefreshRequest();
  const pending=h.api.fetch("https://api.github.com/repos/octocat/Hello-World",{method:"GET"}).catch(error=>error);
  await Promise.resolve();
  const signingOut=h.api.signOut();
  release();
  const requestError=await pending;
  await signingOut;
  assert.equal(requestError.code,"auth_503");
  const signOutCall=h.calls.find(x=>x.url.endsWith("/veyrost-auth") && JSON.parse(x.init.body).action==="sign_out");
  assert.ok(signOutCall,"sign-out must still attempt remote revocation after refresh failure");
  assert.equal(JSON.parse(signOutCall.init.body).access_token,"user.jwt");
  assert.equal(h.api.isAuthenticated(),false);
});

test("sign-out during refresh revokes the old session without clearing a newer account", async () => {
  const h=createClientHarness(1);
  await h.api.signIn("first@example.com","password123");
  h.setNow(3_000);
  let release;
  h.setRefreshGate(new Promise(resolve=>{release=resolve;}));
  const pending=h.api.fetch("https://api.github.com/repos/octocat/Hello-World",{method:"GET"}).catch(error=>error);
  await Promise.resolve();
  const signingOut=h.api.signOut();
  await h.api.signIn("second@example.com","password123");
  assert.equal(h.api.accessToken(),"user-2.jwt");
  release();
  await Promise.all([pending,signingOut]);
  const signOutCalls=h.calls.filter(x=>x.url.endsWith("/veyrost-auth") && JSON.parse(x.init.body).action==="sign_out");
  assert.ok(signOutCalls.some(x=>JSON.parse(x.init.body).access_token==="refreshed.jwt" && JSON.parse(x.init.body).scope==="local"),"the superseded rotated session must be revoked locally");
  assert.ok(signOutCalls.some(x=>JSON.parse(x.init.body).access_token==="user.jwt"),"the original session must also be revoked by the in-progress sign-out");
  assert.equal(h.api.accessToken(),"user-2.jwt");
  assert.equal(h.api.isAuthenticated(),true);
});

test("sign-out reports remote revocation failure after an in-flight refresh fails", async () => {
  const h=createClientHarness(1);
  await h.api.signIn("user@example.com","password123");
  h.setNow(3_000);
  let release;
  h.setRefreshGate(new Promise(resolve=>{release=resolve;}));
  h.failNextRefreshRequest();
  h.failNextSignOut();
  const pending=h.api.fetch("https://api.github.com/repos/octocat/Hello-World",{method:"GET"}).catch(error=>error);
  await Promise.resolve();
  const signingOut=h.api.signOut();
  release();
  await pending;
  await assert.rejects(()=>signingOut,/auth_sign_out_failed/);
  const signOutCall=h.calls.find(x=>x.url.endsWith("/veyrost-auth") && JSON.parse(x.init.body).action==="sign_out");
  assert.ok(signOutCall);
  assert.equal(JSON.parse(signOutCall.init.body).access_token,"user.jwt");
  assert.equal(h.api.isAuthenticated(),false);
});

test("a late sign-out response cannot clear a newer sign-in session", async () => {
  const h=createClientHarness();
  await h.api.signIn("first@example.com","password123");
  let release;
  h.setSignOutGate(new Promise(resolve=>{release=resolve;}));
  const signingOut=h.api.signOut();
  await Promise.resolve();
  await h.api.signIn("second@example.com","password123");
  assert.equal(h.api.accessToken(),"user-2.jwt");
  release();
  await signingOut;
  assert.equal(h.api.accessToken(),"user-2.jwt");
  assert.equal(h.api.isAuthenticated(),true);
});

test("logout immediately blocks new requests and shares a single remote revocation",async()=>{
 const h=createClientHarness(1);
 await h.api.signIn("user@example.com","password123");
 h.setNow(3000);
 let release;
 h.setRefreshGate(new Promise(resolve=>{release=resolve;}));
 const pending=h.api.fetch("https://api.github.com/repos/example/example").catch(error=>error);
 await Promise.resolve();
 const first=h.api.signOut(),second=h.api.signOut();
 assert.equal(first,second);
 assert.equal(h.api.isAuthenticated(),false);
 assert.equal(h.api.accessToken(),"");
 await assert.rejects(()=>h.api.fetch("https://api.github.com/repos/example/example"),/ворид шавед/);
 release();
 assert.equal((await pending).code,"not_configured");
 await Promise.all([first,second]);
 assert.equal(h.calls.filter(x=>x.url.endsWith("/veyrost-proxy")).length,0);
 assert.equal(h.calls.filter(x=>x.url.endsWith("/veyrost-auth")&&JSON.parse(x.init.body).action==="sign_out").length,1);
});
test("missing or invalid expiry never grants a default hour of access",async()=>{
 for(const expiresIn of [null,0,-1,"3600"]){
  const h=createClientHarness(expiresIn);
  await h.api.signIn("user@example.com","password123");
  assert.equal(h.api.accessToken(),"");
  await h.api.fetch("https://api.github.com/repos/example/example");
  assert.equal(h.refreshCount,1);
  assert.equal(h.api.accessToken(),"refreshed.jwt");
 }
});
