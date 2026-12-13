import { screenNewPassword } from "./breached-password.ts";
function equal(a: unknown,b: unknown){if(a!==b)throw Error("unexpected result: "+String(a));}
const password = "synthetic fixture password";
const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-1", new TextEncoder().encode(password))), b=>b.toString(16).padStart(2,"0")).join("").toUpperCase();
const reply=(body:string)=>new Response(body,{headers:{"content-type":"text/plain"}});
Deno.test("only the hash prefix leaves the service; positive match denied",async()=>{
  equal(await screenNewPassword(password,async(url,init)=>{
    equal(String(url),"https://api.pwnedpasswords.com/range/"+hash.slice(0,5));
    equal(new Headers(init?.headers).get("add-padding"),"true");
    equal(init?.redirect,"error"); equal(init?.body,undefined);
    return reply(hash.slice(5)+":42\r\n");
  }),"compromised");
});
Deno.test("padding is not a breach; nonmatch is clear",async()=>{
  equal(await screenNewPassword(password,async()=>reply(hash.slice(5)+":0")),"clear");
  equal(await screenNewPassword(password,async()=>reply((hash[5]==="A"?"B":"A").repeat(35)+":1")),"clear");
});
Deno.test("malformed, duplicate, oversized and failed lookups fail closed",async()=>{
  for(const body of ["", "invalid", hash.slice(5)+":1\n"+hash.slice(5)+":0", "A".repeat(524289)]){
    equal(await screenNewPassword(password,async()=>reply(body)),"unavailable");
  }
  equal(await screenNewPassword(password,async()=>new Response("",{status:503})),"unavailable");
  equal(await screenNewPassword(password,async()=>{throw Error("offline")}),"unavailable");
});
