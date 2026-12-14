function assertEquals(actual:unknown,expected:unknown,message="values differ"){if(JSON.stringify(actual)!==JSON.stringify(expected))throw new Error(message+": "+JSON.stringify(actual)+" !== "+JSON.stringify(expected));}
import { createAuthHandler } from "./auth-core.ts";
const env=(v:Record<string,string>={})=>({get:(k:string)=>v[k]});
Deno.test("sign-in calls Supabase Auth and returns session without password",async()=>{let url="",init:RequestInit|undefined;const h=createAuthHandler({env:env({SUPABASE_URL:"https://project.supabase.co",SUPABASE_PUBLISHABLE_KEY:"sb_publishable_public"}),fetchImpl:async(u,i)=>{url=String(u);init=i;return Response.json({access_token:"user.jwt",refresh_token:"refresh",expires_in:3600,token_type:"bearer",user:{id:"u1",email:"a@b.co",password:"never-return"}});}});const r=await h(new Request("https://edge.test",{method:"POST",headers:{"content-type":"application/json","apikey":"sb_publishable_public"},body:JSON.stringify({action:"sign_in",email:"a@b.co",password:"password123",captchaToken:"synthetic"})}));const data=await r.json();assertEquals(r.status,200);assertEquals(url,"https://project.supabase.co/auth/v1/token?grant_type=password");assertEquals(new Headers(init?.headers).get("apikey"),"sb_publishable_public");assertEquals(data.access_token,"user.jwt");assertEquals(data.publishable_key,"sb_publishable_public");assertEquals(JSON.stringify(data).includes("never-return"),false);});
Deno.test("rejects an overlong email instead of silently truncating it before upstream auth",async()=>{
  let called=false,receivedEmail="";
  const email="a@"+"b".repeat(250)+".com";
  const h=createAuthHandler({env:env({SUPABASE_URL:"https://project.supabase.co",SUPABASE_ANON_KEY:"anon"}),fetchImpl:async(_url,init)=>{called=true;const body=JSON.parse(String(init?.body||"{}"));receivedEmail=String(body.email||"");return Response.json({access_token:"access.jwt",refresh_token:"refresh.jwt"});}});
  const r=await h(new Request("https://edge.test",{method:"POST",headers:{"content-type":"application/json","apikey":"anon"},body:JSON.stringify({action:"sign_in",email,password:"password123"})}));
  assertEquals(r.status,400);
  assertEquals(await r.json(),{error:"invalid_email"});
  assertEquals(called,false,"invalid overlong addresses must not be changed and forwarded to Supabase");
  assertEquals(receivedEmail,"");
});

Deno.test("sign-up reports email confirmation without inventing a session",async()=>{const h=createAuthHandler({env:env({SUPABASE_URL:"https://project.supabase.co",SUPABASE_ANON_KEY:"anon"}),fetchImpl:async()=>Response.json({user:{id:"u1"}})});const r=await h(new Request("https://edge.test",{method:"POST",headers:{"apikey":"anon"},body:JSON.stringify({action:"sign_up",email:"a@b.co",password:"Valid-fixture-003",captchaToken:"synthetic"})}));const data=await r.json();assertEquals(r.status,200);assertEquals(data.needs_email_confirmation,true);assertEquals(data.access_token,null);assertEquals(data.refresh_token,null);});
Deno.test("sign-in and refresh reject successful upstream responses without a complete session",async()=>{
  for(const action of ["sign_in","refresh"]){
    const h=createAuthHandler({env:env({SUPABASE_URL:"https://project.supabase.co",SUPABASE_ANON_KEY:"anon"}),fetchImpl:async()=>Response.json({user:{id:"u1"}})});
    const body=action==="sign_in"
      ? {action,email:"a@b.co",password:"password123",captchaToken:"synthetic"}
      : {action,refresh_token:"refresh.jwt"};
    const r=await h(new Request("https://edge.test",{method:"POST",headers:{
      apikey:"anon","content-type":"application/json"
    },body:JSON.stringify(body)}));
    assertEquals(r.status,502);
    assertEquals(await r.json(),{error:"auth_session_missing"});
  }
});

Deno.test("invalid actions, weak passwords and unsupported methods are rejected",async()=>{const h=createAuthHandler({env:env({SUPABASE_URL:"https://project.supabase.co",SUPABASE_ANON_KEY:"anon"})});assertEquals((await h(new Request("https://edge.test",{method:"GET"}))).status,405);assertEquals((await h(new Request("https://edge.test",{method:"POST",headers:{"apikey":"anon"},body:JSON.stringify({action:"admin",email:"a@b.co",password:"password123"})}))).status,400);assertEquals((await h(new Request("https://edge.test",{method:"POST",headers:{"apikey":"anon"},body:JSON.stringify({action:"sign_in",email:"a@b.co",password:"123"})}))).status,400);});
Deno.test("missing Supabase environment fails closed",async()=>{const h=createAuthHandler({env:env()});const r=await h(new Request("https://edge.test",{method:"POST",headers:{"apikey":"anon"},body:JSON.stringify({action:"sign_in",email:"a@b.co",password:"password123",captchaToken:"synthetic"})}));assertEquals(r.status,503);});
Deno.test("public auth endpoint has per-IP rate limit",async()=>{let clock=1000;const h=createAuthHandler({env:env({SUPABASE_URL:"https://project.supabase.co",SUPABASE_ANON_KEY:"anon"}),now:()=>clock,fetchImpl:async()=>Response.json({access_token:"x",refresh_token:"r"})});const make=()=>new Request("https://edge.test",{method:"POST",headers:{"x-forwarded-for":"1.2.3.4","apikey":"anon"},body:JSON.stringify({action:"sign_in",email:"a@b.co",password:"password123",captchaToken:"synthetic"})});for(let i=0;i<8;i++)assertEquals((await h(make())).status,200);assertEquals((await h(make())).status,429);});

Deno.test("oversized declared auth body is rejected before calling Supabase",async()=>{
  let called=false;
  const h=createAuthHandler({env:env({SUPABASE_URL:"https://project.supabase.co",SUPABASE_ANON_KEY:"anon"}),fetchImpl:async()=>{called=true;return Response.json({access_token:"x",refresh_token:"r"});}});
  const body=new ReadableStream<Uint8Array>({start(c){c.enqueue(new TextEncoder().encode('{"action":"sign_in"}'));c.close();}});
  const r=await h(new Request("https://edge.test",{method:"POST",headers:{"apikey":"anon","content-length":"20000"},body}));
  assertEquals(r.status,413);
  assertEquals(called,false);
});

Deno.test("chunked auth body is stopped at the byte limit",async()=>{
  let called=false,cancelled=false;
  const h=createAuthHandler({env:env({SUPABASE_URL:"https://project.supabase.co",SUPABASE_ANON_KEY:"anon"}),fetchImpl:async()=>{called=true;return Response.json({access_token:"x",refresh_token:"r"});}});
  const body=new ReadableStream<Uint8Array>({start(c){c.enqueue(new Uint8Array(9000));c.enqueue(new Uint8Array(9000));},cancel(){cancelled=true;}});
  const r=await h(new Request("https://edge.test",{method:"POST",headers:{"apikey":"anon"},body}));
  assertEquals(r.status,413);
  assertEquals(called,false);
  assertEquals(cancelled,true);
});

Deno.test("invalid UTF-8 auth bodies fail closed",async()=>{
  const h=createAuthHandler({env:env({SUPABASE_URL:"https://project.supabase.co",SUPABASE_ANON_KEY:"anon"})});
  const r=await h(new Request("https://edge.test",{method:"POST",headers:{"apikey":"anon"},body:new Uint8Array([0xc3,0x28])}));
  assertEquals(r.status,400);
});

Deno.test("auth limiter prefers the edge-provided client IP over spoofed forwarded values",async()=>{
  const h=createAuthHandler({env:env({SUPABASE_URL:"https://project.supabase.co",SUPABASE_ANON_KEY:"anon"}),fetchImpl:async()=>Response.json({access_token:"x",refresh_token:"r"})});
  const make=(spoof:string)=>new Request("https://edge.test",{method:"POST",headers:{"cf-connecting-ip":"203.0.113.9","x-forwarded-for":spoof,"apikey":"anon"},body:JSON.stringify({action:"sign_in",email:"a@b.co",password:"password123",captchaToken:"synthetic"})});
  for(let i=0;i<8;i++)assertEquals((await h(make("198.51.100."+i))).status,200);
  assertEquals((await h(make("192.0.2.99"))).status,429);
});

Deno.test("auth limiter uses the rightmost forwarded address when no edge client IP is supplied",async()=>{
  const h=createAuthHandler({env:env({SUPABASE_URL:"https://project.supabase.co",SUPABASE_ANON_KEY:"anon"}),fetchImpl:async()=>Response.json({access_token:"x",refresh_token:"r"})});
  const make=(spoof:string)=>new Request("https://edge.test",{method:"POST",headers:{"x-forwarded-for":spoof+", 203.0.113.10","apikey":"anon"},body:JSON.stringify({action:"sign_in",email:"a@b.co",password:"password123",captchaToken:"synthetic"})});
  for(let i=0;i<8;i++)assertEquals((await h(make("198.51.100."+i))).status,200);
  assertEquals((await h(make("192.0.2.99"))).status,429);
});


Deno.test("auth rejects a malformed explicit origin allowlist instead of enabling wildcard CORS",async()=>{
  let called=false;
  const h=createAuthHandler({env:env({
    SUPABASE_URL:"https://project.supabase.co",
    SUPABASE_ANON_KEY:"anon",
    VEYROST_ALLOWED_ORIGINS:","
  }),fetchImpl:async()=>{called=true;return Response.json({access_token:"x",refresh_token:"r"});}});
  const r=await h(new Request("https://edge.test",{method:"POST",headers:{
    origin:"https://evil.example","apikey":"anon","content-type":"application/json"
  },body:JSON.stringify({action:"sign_in",email:"a@b.co",password:"password123",captchaToken:"synthetic"})}));
  assertEquals(r.status,403);
  assertEquals(await r.json(),{error:"origin_not_allowed"});
  assertEquals(called,false);
});


Deno.test("auth keeps default origins when the explicit allowlist is blank",async()=>{
  const h=createAuthHandler({env:env({VEYROST_ALLOWED_ORIGINS:" ",SUPABASE_URL:"https://project.supabase.co",SUPABASE_ANON_KEY:"anon"}),fetchImpl:async()=>{throw Error("unexpected upstream call");}});
  const r=await h(new Request("https://edge.test",{method:"POST",headers:{
    origin:"https://veyrost.com","content-type":"application/json",apikey:"anon"
  },body:JSON.stringify({action:"unsupported"})}));
  assertEquals(r.status,400);
  assertEquals(await r.json(),{error:"unsupported_auth_action"});
});


Deno.test("sign-out succeeds only after Supabase confirms session revocation",async()=>{
  let url="",authorization="";
  const h=createAuthHandler({env:env({SUPABASE_URL:"https://project.supabase.co",SUPABASE_ANON_KEY:"anon"}),fetchImpl:async(u,i)=>{
    url=String(u);
    authorization=new Headers(i?.headers).get("authorization")||"";
    return new Response(null,{status:204});
  }});
  const r=await h(new Request("https://edge.test",{method:"POST",headers:{
    apikey:"anon","content-type":"application/json"
  },body:JSON.stringify({action:"sign_out",access_token:"access.jwt"})}));
  assertEquals(r.status,200);
  assertEquals(await r.json(),{ok:true});
  assertEquals(url,"https://project.supabase.co/auth/v1/logout");
  assertEquals(authorization,"Bearer access.jwt");
});

Deno.test("sign-out supports local scope for a superseded session",async()=>{
  let url="";
  const h=createAuthHandler({env:env({SUPABASE_URL:"https://project.supabase.co",SUPABASE_ANON_KEY:"anon"}),fetchImpl:async(u)=>{url=String(u);return new Response(null,{status:204});}});
  const r=await h(new Request("https://edge.test",{method:"POST",headers:{"apikey":"anon"},body:JSON.stringify({action:"sign_out",access_token:"stale.jwt",scope:"local"})}));
  assertEquals(r.status,200);
  assertEquals(url,"https://project.supabase.co/auth/v1/logout?scope=local");
});
Deno.test("sign-out rejects unsupported scopes before calling Supabase",async()=>{
  let called=false;
  const h=createAuthHandler({env:env({SUPABASE_URL:"https://project.supabase.co",SUPABASE_ANON_KEY:"anon"}),fetchImpl:async()=>{called=true;return new Response(null,{status:204});}});
  const r=await h(new Request("https://edge.test",{method:"POST",headers:{"apikey":"anon"},body:JSON.stringify({action:"sign_out",access_token:"stale.jwt",scope:"everything"})}));
  assertEquals(r.status,400);
  assertEquals(called,false);
});
Deno.test("sign-out reports unconfirmed server-side revocation without provider details",async()=>{
  for(const status of [401,403,404,429]){
    for(const scope of ["global","local"]){
      const h=createAuthHandler({env:env({SUPABASE_URL:"https://project.supabase.co",SUPABASE_ANON_KEY:"anon"}),fetchImpl:async()=>new Response("private provider fixture",{status})});
      const r=await h(new Request("https://edge.test",{method:"POST",headers:{apikey:"anon"},body:JSON.stringify({action:"sign_out",access_token:"fixture.access",scope})}));
      assertEquals(r.status,status===429?429:502);
      assertEquals(r.headers.get("retry-after"),status===429?"60":null);
      assertEquals(await r.json(),{error:status===429?"rate_limit_exceeded":"auth_sign_out_failed"});
    }
  }
});

Deno.test("sign-out does not follow unexpected upstream redirects",async()=>{
  let redirectMode="";
  const h=createAuthHandler({env:env({SUPABASE_URL:"https://project.supabase.co",SUPABASE_ANON_KEY:"anon"}),fetchImpl:async(_u,i)=>{
    redirectMode=String(i?.redirect||"");
    return new Response(null,{status:302,headers:{location:"https://untrusted.example/collect"}});
  }});
  const r=await h(new Request("https://edge.test",{method:"POST",headers:{
    apikey:"anon","content-type":"application/json"
  },body:JSON.stringify({action:"sign_out",access_token:"access.jwt"})}));
  assertEquals(redirectMode,"manual");
  assertEquals(r.status,502);
  assertEquals(await r.json(),{error:"auth_sign_out_failed"});
});

Deno.test("sign-out reports an upstream HTTP failure instead of false success",async()=>{
  const h=createAuthHandler({env:env({SUPABASE_URL:"https://project.supabase.co",SUPABASE_ANON_KEY:"anon"}),fetchImpl:async()=>new Response("private provider detail",{status:503})});
  const r=await h(new Request("https://edge.test",{method:"POST",headers:{
    apikey:"anon","content-type":"application/json"
  },body:JSON.stringify({action:"sign_out",access_token:"access.jwt"})}));
  assertEquals(r.status,502);
  assertEquals(await r.json(),{error:"auth_sign_out_failed"});
});

Deno.test("sign-out reports network failure when Supabase cannot be reached",async()=>{
  const h=createAuthHandler({env:env({SUPABASE_URL:"https://project.supabase.co",SUPABASE_ANON_KEY:"anon"}),fetchImpl:async()=>{throw Error("network down");}});
  const r=await h(new Request("https://edge.test",{method:"POST",headers:{
    apikey:"anon","content-type":"application/json"
  },body:JSON.stringify({action:"sign_out",access_token:"access.jwt"})}));
  assertEquals(r.status,502);
  assertEquals(await r.json(),{error:"auth_upstream_unavailable"});
});

Deno.test("auth serves the official origin and rejects retired origins even in a stale allowlist", async () => {
  const official = "https://veyrost.com";
  const retired = ["https://veyrost.is-a.dev", "https://khayom1.github.io", "null"];
  for (const allowlist of [undefined, [official, ...retired].join(",")]) {
    const originEnv = allowlist === undefined ? env() : env({ VEYROST_ALLOWED_ORIGINS: allowlist });
    const handler = createAuthHandler({ env: originEnv, fetchImpl: async () => { throw new Error("unexpected upstream call"); } });
    const allowed = await handler(new Request("https://edge.test", { method: "OPTIONS", headers: { origin: official } }));
    assertEquals(allowed.status, 200);
    assertEquals(allowed.headers.get("access-control-allow-origin"), official);
    for (const origin of retired) {
      const denied = await handler(new Request("https://edge.test", { method: "OPTIONS", headers: { origin } }));
      assertEquals(denied.status, 403, origin);
    }
  }
});

Deno.test("password gateway enforces CAPTCHA, new password policy and safe upstream errors",async()=>{
 let called=0;
 const handler=createAuthHandler({env:env({SUPABASE_URL:"https://project.supabase.co",SUPABASE_ANON_KEY:"anon"}),fetchImpl:async(_url,init)=>{
  called++;
  assertEquals(JSON.parse(String(init?.body)).gotrue_meta_security,{captcha_token:"test-captcha"});
  return Response.json({msg:"sensitive provider details"},{status:422});
 }});
 const send=(password:string,captchaToken?:string)=>handler(new Request("https://edge.test",{method:"POST",headers:{apikey:"anon"},body:JSON.stringify({action:"sign_up",email:"a@example.invalid",password,captchaToken})}));
 for(const password of ["password123","Password123!","a@example.invalid","🔐".repeat(19)]){
  assertEquals((await send(password,"test-captcha")).status,400);
 }
 assertEquals((await (await send("Valid-fixture-003")).json()).error,"captcha_required");
 assertEquals(called,0);
 assertEquals(await (await send("Valid-fixture-003","test-captcha")).json(),{error:"authentication_failed"});
 assertEquals(called,1);
});
Deno.test("auth rejects non-string actions and missing sign-out credentials before provider calls",async()=>{
  let calls=0;
  const h=createAuthHandler({env:env({SUPABASE_URL:"https://project.supabase.co",SUPABASE_ANON_KEY:"anon"}),fetchImpl:async()=>{calls++;return Response.json({});}});
  for(const input of [{action:["sign_in"],email:"a@b.co",password:"fixture-password"},{action:{},email:"a@b.co",password:"fixture-password"},{action:"sign_out"}]){
    const r=await h(new Request("https://edge.test",{method:"POST",headers:{apikey:"anon"},body:JSON.stringify(input)}));
    assertEquals(r.status,400);
    assertEquals(await r.json(),{error:input.action==="sign_out"?"access_token_required":"unsupported_auth_action"});
  }
  assertEquals(calls,0);
});
Deno.test("auth sanitizes provider errors and rejects malformed successful responses",async()=>{
  for(const [status,expected,error] of [[400,400,"authentication_failed"],[429,429,"rate_limit_exceeded"],[302,502,"auth_upstream_unavailable"],[503,502,"auth_upstream_unavailable"]] as const){
    const h=createAuthHandler({env:env({SUPABASE_URL:"https://project.supabase.co",SUPABASE_ANON_KEY:"anon"}),fetchImpl:async()=>Response.json({message:"private provider fixture"},{status})});
    const r=await h(new Request("https://edge.test",{method:"POST",headers:{apikey:"anon"},body:JSON.stringify({captchaToken:"test-captcha",action:"sign_in",email:"a@b.co",password:"fixture-password"})}));
    assertEquals(r.status,expected);assertEquals(await r.json(),{error});
    assertEquals(r.headers.get("cache-control"),"no-store");
    if(status===429)assertEquals(r.headers.get("retry-after"),"60");
  }
  for(const value of [null,[],42,"fixture"]){
    const h=createAuthHandler({env:env({SUPABASE_URL:"https://project.supabase.co",SUPABASE_ANON_KEY:"anon"}),fetchImpl:async()=>Response.json(value)});
    const r=await h(new Request("https://edge.test",{method:"POST",headers:{apikey:"anon"},body:JSON.stringify({captchaToken:"test-captcha",action:"sign_in",email:"a@b.co",password:"fixture-password"})}));
    assertEquals(r.status,502);assertEquals(await r.json(),{error:"auth_upstream_invalid_response"});
  }
});

Deno.test("signup screening failure prevents provider account creation; existing sign-in does not screen",async()=>{
 const password="synthetic-fixture-only";
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-1",new TextEncoder().encode(password))),b=>b.toString(16).padStart(2,"0")).join("").toUpperCase();
 for(const compromised of [true,false]){
  let accounts=0,ranges=0;
  const h=createAuthHandler({env:env({VEYROST_BREACH_SCREEN:"true",SUPABASE_URL:"https://project.supabase.co",SUPABASE_ANON_KEY:"anon"}),breachFetchImpl:async url=>{
   if(String(url).startsWith("https://api.pwnedpasswords.com/range/")){ranges++;return compromised?new Response(hash.slice(5)+":1"):new Response("fixture",{status:503});}
   throw Error();},fetchImpl:async()=>{
   accounts++;return Response.json({access_token:"fixture",refresh_token:"fixture"});
  }});
  const send=(action:string)=>h(new Request("https://edge.test",{method:"POST",headers:{apikey:"anon"},body:JSON.stringify({captchaToken:"test-captcha",action,email:"a@b.co",password})}));
  const signup=await send("sign_up");assertEquals(signup.status,compromised?400:503);assertEquals(await signup.json(),{error:compromised?"invalid_password":"password_screen_unavailable"});assertEquals(accounts,0);assertEquals(ranges,1);
  assertEquals((await send("sign_in")).status,200);assertEquals(accounts,1);assertEquals(ranges,1);
 }
});

Deno.test("CORS emits a response grant only for an explicitly permitted canonical browser origin",async()=>{
 const h=createAuthHandler({env:env({VEYROST_ALLOWED_ORIGINS:"https://veyrost.com, http://127.0.0.1:19998, https://example.invalid/path"}),fetchImpl:async()=>{throw Error("unexpected external call");}});
 for(const origin of ["https://veyrost.com","http://127.0.0.1:19998"]){
  const r=await h(new Request("https://edge.test",{method:"OPTIONS",headers:{origin}}));
  assertEquals(r.status,200);assertEquals(r.headers.get("access-control-allow-origin"),origin);
 }
 for(const origin of ["null","https://example.invalid/path","https://unlisted.invalid",""]){
  const r=await h(new Request("https://edge.test",{method:"OPTIONS",headers:{origin}}));
  assertEquals(r.status,403);assertEquals(r.headers.has("access-control-allow-origin"),false);
 }
 const nonbrowser=await h(new Request("https://edge.test",{method:"OPTIONS"}));
 assertEquals(nonbrowser.status,200);assertEquals(nonbrowser.headers.has("access-control-allow-origin"),false);
});

Deno.test("auth bounds stalled provider handshakes and response bodies",async()=>{
 const envFixture=env({SUPABASE_URL:"https://project.supabase.co",SUPABASE_ANON_KEY:"anon"});
 const send=(h:ReturnType<typeof createAuthHandler>)=>h(new Request("https://edge.test",{method:"POST",headers:{apikey:"anon"},body:JSON.stringify({captchaToken:"test-captcha",action:"sign_in",email:"a@b.co",password:"fixture-password"})}));
 const stalled=createAuthHandler({env:envFixture,upstreamTimeoutMs:20,fetchImpl:()=>new Promise<Response>(()=>{})});
 const first=await send(stalled);assertEquals(first.status,502);assertEquals(await first.json(),{error:"auth_upstream_unavailable"});
 let cancelled=false;
 const slowBody=createAuthHandler({env:envFixture,upstreamTimeoutMs:50,fetchImpl:async()=>new Response(new ReadableStream<Uint8Array>({cancel(){cancelled=true;return new Promise<void>(()=>{});}}))});
 const second=await send(slowBody);assertEquals(second.status,502);assertEquals(cancelled,true);
});
Deno.test("auth rejects oversized provider responses without relaying provider data",async()=>{
 let cancelled=false;
 const h=createAuthHandler({env:env({SUPABASE_URL:"https://project.supabase.co",SUPABASE_ANON_KEY:"anon"}),fetchImpl:async()=>new Response(new ReadableStream<Uint8Array>({
  start(c){c.enqueue(new Uint8Array(256*1024+1));},
  cancel(){cancelled=true;return new Promise<void>(()=>{});}
 }))});
 const r=await h(new Request("https://edge.test",{method:"POST",headers:{apikey:"anon"},body:JSON.stringify({captchaToken:"test-captcha",action:"sign_in",email:"a@b.co",password:"fixture-password"})}));
 assertEquals(r.status,502);assertEquals(await r.json(),{error:"auth_upstream_invalid_response"});assertEquals(cancelled,true);
});
Deno.test("auth cancellation interrupts a pending provider call",async()=>{
 const abort=new AbortController();let started:()=>void=()=>{};const ready=new Promise<void>(resolve=>{started=resolve;});
 const h=createAuthHandler({env:env({SUPABASE_URL:"https://project.supabase.co",SUPABASE_ANON_KEY:"anon"}),fetchImpl:()=>{started();return new Promise<Response>(()=>{});}});
 const pending=h(new Request("https://edge.test",{method:"POST",headers:{apikey:"anon"},signal:abort.signal,body:JSON.stringify({captchaToken:"test-captcha",action:"sign_in",email:"a@b.co",password:"fixture-password"})}));
 await ready;abort.abort();const r=await pending;assertEquals(r.status,502);
});

Deno.test("account-scoped quotas bound repeated sign-in across ingress IPs without affecting another account",async()=>{
 let calls=0,clock=1000;
 const handler=createAuthHandler({env:env({SUPABASE_URL:"https://project.supabase.co",SUPABASE_ANON_KEY:"anon"}),now:()=>clock,fetchImpl:async()=>{calls++;return Response.json({access_token:"fixture.access",refresh_token:"fixture.refresh"});}});
 const send=(email:string,i:number)=>handler(new Request("https://edge.test",{method:"POST",headers:{apikey:"anon","cf-connecting-ip":"192.0.2."+i},body:JSON.stringify({captchaToken:"test-captcha",action:"sign_in",email,password:"fixture-password"})}));
 for(let i=1;i<=8;i++)assertEquals((await send(i%2?"A@b.co":"a@b.co",i)).status,200);
 assertEquals((await send("a@b.co",9)).status,429);
 assertEquals((await send("c@b.co",10)).status,200);
 clock+=60000;assertEquals((await send("a@b.co",11)).status,200);
 assertEquals(calls,10);
});
Deno.test("cancelled sign-up stops screening and does not dispatch account creation",async()=>{
 const controller=new AbortController();let started!:()=>void;
 const ready=new Promise<void>(resolve=>{started=resolve;});let signup=0;
 const handler=createAuthHandler({env:env({VEYROST_BREACH_SCREEN:"true",SUPABASE_URL:"https://project.supabase.co",SUPABASE_ANON_KEY:"anon"}),breachFetchImpl:async(url)=>{
  if(String(url).startsWith("https://api.pwnedpasswords.com/range/")){started();return new Promise<Response>(()=>{});}
  throw Error();},fetchImpl:async()=>{
  signup++;return Response.json({user:{id:"fixture"}});
 }});
 const pending=handler(new Request("https://edge.test",{method:"POST",headers:{apikey:"anon"},signal:controller.signal,body:JSON.stringify({captchaToken:"test-captcha",action:"sign_up",email:"a@b.co",password:"fixture-password"})}));
 await ready;controller.abort();assertEquals((await pending).status,503);assertEquals(signup,0);
});

Deno.test("auth refuses malformed or partial successful provider sessions",async()=>{
 const cases=[
  {action:"sign_up",value:{},error:"auth_upstream_invalid_response"},
  {action:"sign_up",value:{refresh_token:"fixture.refresh",user:{id:"fixture"}},error:"auth_session_missing"},
  {action:"sign_up",value:{user:{id:42}},error:"auth_upstream_invalid_response"},
  {action:"sign_in",value:{access_token:"invalid token",refresh_token:"fixture.refresh"},error:"auth_session_missing"},
  {action:"refresh",value:{access_token:"fixture.access",refresh_token:42},error:"auth_session_missing"},
 ];
 for(const {action,value,error} of cases){
  const handler=createAuthHandler({env:env({SUPABASE_URL:"https://project.supabase.co",SUPABASE_ANON_KEY:"anon"}),fetchImpl:async url=>String(url).startsWith("https://api.pwnedpasswords.com/range/")?new Response("0".repeat(35)+":0"):Response.json(value)});
  const result=await handler(new Request("https://edge.test",{method:"POST",headers:{apikey:"anon"},body:JSON.stringify({captchaToken:"test-captcha",action,email:"a@b.co",password:"fixture-password",refresh_token:"fixture.refresh"})}));
  assertEquals(result.status,502);assertEquals(await result.json(),{error});
 }
});
Deno.test("auth accepts a direct signup user without inventing a session",async()=>{
 const handler=createAuthHandler({env:env({SUPABASE_URL:"https://project.supabase.co",SUPABASE_ANON_KEY:"anon"}),fetchImpl:async url=>String(url).startsWith("https://api.pwnedpasswords.com/range/")?new Response("0".repeat(35)+":0"):Response.json({id:"fixture",email:"a@b.co",private_fixture:"not returned"})});
 const result=await handler(new Request("https://edge.test",{method:"POST",headers:{apikey:"anon"},body:JSON.stringify({captchaToken:"test-captcha",action:"sign_up",email:"a@b.co",password:"fixture-password"})}));
 assertEquals(result.status,200);
 const body=await result.json();assertEquals(body.user.id,"fixture");assertEquals(body.access_token,null);assertEquals(body.refresh_token,null);assertEquals(body.needs_email_confirmation,true);assertEquals(JSON.stringify(body).includes("not returned"),false);
});

Deno.test("auth caps simultaneous requests from one ingress and releases on cancellation",async()=>{
 let started=0,notify:()=>void=()=>{};
 const ready=new Promise<void>(resolve=>{notify=resolve;});
 const controllers=Array.from({length:4},()=>new AbortController());
 const h=createAuthHandler({env:env({SUPABASE_URL:"https://project.supabase.co",SUPABASE_ANON_KEY:"anon"}),upstreamTimeoutMs:5000,fetchImpl:async()=>{
  started++;if(started===4)notify();
  if(started<=4)return new Promise<Response>(()=>{});
  return Response.json({access_token:"fixture.access",refresh_token:"fixture.refresh"});
 }});
 const send=(i:number,signal?:AbortSignal,ip="192.0.2.1")=>h(new Request("https://edge.test",{method:"POST",signal,headers:{apikey:"anon","cf-connecting-ip":ip},body:JSON.stringify({captchaToken:"test-captcha",action:"sign_in",email:"fixture"+i+"@example.invalid",password:"fixture-password"})}));
 const pending=controllers.map((c,i)=>send(i,c.signal));
 try{
  await Promise.race([ready,Promise.all(pending).then(()=>{throw Error("requests did not enter provider");})]);
  const denied=await send(4);assertEquals(denied.status,429);assertEquals(await denied.json(),{error:"concurrent_request_limit"});assertEquals(started,4);
  assertEquals((await send(5,undefined,"192.0.2.2")).status,200);
  controllers[0].abort();assertEquals((await pending[0]).status,502);
  assertEquals((await send(6)).status,200);assertEquals(started,6);
 }finally{for(const c of controllers)c.abort();await Promise.allSettled(pending);}
});

Deno.test("auth rejects missing project context before reading a request body",async()=>{
  const handler=createAuthHandler({env:env({SUPABASE_URL:"https://project.supabase.co",SUPABASE_ANON_KEY:"anon"}),fetchImpl:async()=>{throw Error("unexpected upstream request");}});
  let closed=false;
  const body=new ReadableStream<Uint8Array>({cancel(){closed=true;}},{highWaterMark:0});
  const request=new Request("https://edge.test",{method:"POST",body,duplex:"half"} as RequestInit);
  const response=await handler(request);
  assertEquals(response.status,401);
  assertEquals(closed,true);
});
