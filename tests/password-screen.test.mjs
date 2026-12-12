import {test} from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {screenNewPassword} from "../assets/veyrost-password-screen.mjs";
import {documentPolicy} from "../hosting/portal-security.mjs";
const password = "Synthetic-only Unicode 🧪 test 2026";
const hash = createHash("sha1").update(password).digest("hex").toUpperCase();
const suffix = hash.slice(5);
const other = "0".repeat(35);
const plain = (value, options={}) => new Response(value,{headers:{"Content-Type":"text/plain; charset=utf-8"},...options});
test("sends only five hex characters and requests padding without browser identity data", async () => {
  let seen = 0;
  const result=await screenNewPassword(password,{request:async (url,init)=>{
    ++seen;
    assert.equal(url,"https://api.pwnedpasswords.com/range/"+hash.slice(0,5));
    assert.deepEqual(init.headers,{"Add-Padding":"true"});
    assert.equal(init.credentials,"omit");
    assert.equal(init.referrerPolicy,"no-referrer");
    assert.equal(init.redirect,"error");
    assert.equal(init.cache,"no-store");
    assert.equal(init.method,"GET");
    assert.equal(init.body,undefined);
    return plain(other+":5\r\n"+suffix+":0\r\n");
  }});
  assert.equal(seen,1);
  assert.equal(result,"");
});
test("distinguishes absent, padding-only and positive matches",async()=>{
  for(const [body,want] of [[other+":2",""],[suffix+":0",""],[suffix+":42","passwordCompromised"]]){
    assert.equal(await screenNewPassword(password,{request:async()=>plain(body)}),want);
  }
});
test("accepts a large, well-formed padded provider range",async()=>{
  const body=Array.from({length:2600},(_,i)=>i.toString(16).toUpperCase().padStart(35,"0")+":0").join("\r\n");
  assert.equal(await screenNewPassword(password,{request:async()=>plain(body)}),"");
});
test("rejects upstream errors, bad type and malformed, duplicated or oversized ranges",async()=>{
  const requests=[
    async()=>plain(other+":1",{status:429}),
    async()=>plain(other+":1",{status:206}),
    async()=>new Response('{"error":true}',{headers:{"Content-Type":"application/json"}}),
    async()=>plain(""),
    async()=>plain(suffix+":1\ninvalid"),
    async()=>plain(other+":0\n"+other+":1"),
    async()=>plain(other+":0\n"+"x".repeat(530000)),
    async()=>{throw Error("synthetic network failure");}
  ];
  for(const request of requests) assert.equal(await screenNewPassword(password,{request}),"passwordCheckUnavailable");
});
test("enforces the deadline even if transport or a body stalls",async()=>{
  for(const make of [()=>new Promise(()=>{}),()=>plain(new ReadableStream({pull(){return new Promise(()=>{});}}))]){
    let signal;
    const answer=await screenNewPassword(password,{timeoutMs:30,request:(_url,init)=>{signal=init.signal;return make();}});
    assert.equal(answer,"passwordCheckUnavailable");
    assert.equal(signal?.aborted,true);
  }
});
test("only the account CSP may contact the password range service",async()=>{
  assert.match(await documentPolicy("", "/account"),/connect-src[^;]+https:\/\/api\.pwnedpasswords\.com/);
  for(const path of ["/orders","/moderator","/dashboard","/accounting"]) assert.doesNotMatch(await documentPolicy("",path),/api\.pwnedpasswords/);
});

test("password screening cancels invalid and late provider bodies without waiting for cleanup",async()=>{
 for(const status of [429,200]){
  let cancelled=false;
  const response=new Response(new ReadableStream({cancel(){cancelled=true;return new Promise(()=>{});}}),{status,headers:{"content-type":"application/json"}});
  assert.equal(await screenNewPassword(password,{request:async()=>response}),"passwordCheckUnavailable");
  assert.equal(cancelled,true);
 }
 let resolveLate,started=false,cancelled=false;
 const pending=screenNewPassword(password,{timeoutMs:100,request:()=>{started=true;return new Promise(resolve=>{resolveLate=resolve;});}});
 assert.equal(await pending,"passwordCheckUnavailable");
 assert.equal(started,true);
 resolveLate(plain(new ReadableStream({cancel(){cancelled=true;}})));
 await new Promise(resolve=>setTimeout(resolve,0));
 assert.equal(cancelled,true);
});
test("password screening cancels a stalled reader and rejects non-byte chunks",async()=>{
 let cancelled=false;
 const stalled=plain(new ReadableStream({pull(){return new Promise(()=>{});},cancel(){cancelled=true;return new Promise(()=>{});}}));
 assert.equal(await screenNewPassword(password,{timeoutMs:100,request:async()=>stalled}),"passwordCheckUnavailable");
 assert.equal(cancelled,true);
 assert.equal(stalled.body.locked,false);
 let invalidCancelled=false;
 const invalid=plain(new ReadableStream({start(c){c.enqueue("not a byte chunk");},cancel(){invalidCancelled=true;}}));
 assert.equal(await screenNewPassword(password,{request:async()=>invalid}),"passwordCheckUnavailable");
 assert.equal(invalidCancelled,true);
});
