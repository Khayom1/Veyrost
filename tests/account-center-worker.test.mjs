import test from "node:test";
import assert from "node:assert/strict";
import worker from "../hosting/account-center-worker.mjs";
import {accountHomePath,accountEntryPath,safeNextPath} from "../assets/veyrost-account-flow.mjs";
const origin="https://account.veyrost.com";
function fixture(){const calls=[];return {calls,env:{ACCOUNT_ISOLATED_TEST:"true",ACCOUNT_SERVER_PILOT:"true",ACCOUNT_TEST_AUTH_ORIGIN:"https://abcdefghijklmnopqrst.supabase.co",ACCOUNT_TEST_PUBLISHABLE_KEY:"sb_publishable_fixture",ACCOUNT_TEST_TURNSTILE_SITE_KEY:"fixture_sitekey",ACCOUNT_SESSIONS:{},ASSETS:{fetch:async r=>{calls.push(r);return new Response('<html><link rel="canonical" href="https://account.veyrost.com/account"><div data-sitekey="ACCOUNT_TEST_SITEKEY"></div></html>',{headers:{"Content-Type":"text/html"}})}}}};}
test("candidate fails closed by default and on unknown hosts",async()=>{const {env,calls}=fixture();assert.equal((await worker.fetch(new Request(origin+"/account"),{...env,ACCOUNT_ISOLATED_TEST:"false"})).status,404);assert.equal((await worker.fetch(new Request("https://evil.example/account"),env)).status,404);assert.equal(calls.length,0);});
test("only isolated account documents and explicit assets are served",async()=>{const {env,calls}=fixture();for(const p of ["/orders.json","/assets/dashboard.mjs","/assets/veyrost-auth-client.mjs","/moderator","/studio","/README.md"])assert.equal((await worker.fetch(new Request(origin+p),env)).status,404);assert.equal((await worker.fetch(new Request(origin+"/account",{method:"POST"}),env)).status,405);assert.equal(calls.length,0);const r=await worker.fetch(new Request(origin+"/account.html?code=fixture",{headers:{Cookie:"fixture",Authorization:"Bearer fixture"}}),env);assert.equal(r.status,200);assert.equal(calls.length,1);assert.equal(calls[0].url,origin+"/account.html");assert.equal(calls[0].headers.has("Cookie"),false);assert.equal(calls[0].headers.has("Authorization"),false);assert.equal(r.headers.get("cache-control"),"private, no-store");assert.match(r.headers.get("content-security-policy"),/frame-ancestors 'none'/);assert.match(await r.text(),/https:\/\/account\.veyrost\.com\/account/);});
test("external navigation is fixed and never forwards callback query values",async()=>{const {env}=fixture();for(const [path,to] of [["/","/account"],["/orders.html","https://veyrost.com/orders"],["/privacy.html","https://veyrost.com/privacy"]]){const r=await worker.fetch(new Request(origin+path+"?code=fixture"),env);assert.equal(r.status,302);assert.equal(r.headers.get("location"),to.startsWith("/")?origin+to:to);}});
test("account center retains its own origin and does not hand tokens to products",()=>{assert.equal(accountHomePath(origin),"/account");assert.equal(accountEntryPath(origin),"/account");for(const next of ["/orders","https://studio.veyrost.com","//evil.example","/account?code=fixture"])assert.equal(safeNextPath(next,origin),"/account");assert.equal(accountHomePath("https://veyrost.com"),"/");});

test("candidate rejects missing configuration or the production Auth project",async()=>{const {env,calls}=fixture();for(const bad of [{...env,ACCOUNT_SERVER_PILOT:"false"},{...env,ACCOUNT_TEST_AUTH_ORIGIN:"https://ausqyjwouxfkbnzbyogf.supabase.co"},{...env,ACCOUNT_TEST_TURNSTILE_SITE_KEY:'"><script>'}])assert.equal((await worker.fetch(new Request(origin+"/account"),bad)).status,404);assert.equal(calls.length,0);});

test("only the approved singular Account origin can reach the pilot",async()=>{
 const {env,calls}=fixture();
 for(const host of ["https://accounts.veyrost.com","https://veyrost.com","http://account.veyrost.com","https://account.veyrost.com:8443"]){
  for(const path of ["/account","/api/session","/api/session/oauth/callback"]){
   const response=await worker.fetch(new Request(host+path),env);
   assert.equal(response.status,404);
   assert.equal(response.headers.get("location"),null);
   assert.equal(response.headers.get("set-cookie"),null);
  }
 }
 assert.equal(calls.length,0);
});
