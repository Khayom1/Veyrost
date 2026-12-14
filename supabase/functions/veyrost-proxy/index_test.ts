function assertEquals(actual:unknown,expected:unknown,message="values differ"){if(JSON.stringify(actual)!==JSON.stringify(expected))throw new Error(message+": "+JSON.stringify(actual)+" !== "+JSON.stringify(expected));}
function assertStringIncludes(actual:string,expected:string){if(!actual.includes(expected))throw new Error("expected string to include "+expected);}
import { createProxyHandler } from "./proxy-core.ts";
const token=(role="authenticated",sub="user-123",exp=2_000_000_000)=>"h."+btoa(JSON.stringify({role,sub,exp})).replace(/=/g,"").replace(/\+/g,"-").replace(/\//g,"_")+".s";
const env=(v:Record<string,string>={})=>({get:(k:string)=>v[k]??(k==="SUPABASE_PUBLISHABLE_KEY"?"public-key":undefined)});
const req=(body:unknown,bearer=token())=>new Request("https://edge.test/functions/v1/veyrost-proxy",{method:"POST",headers:{"content-type":"application/json","authorization":bearer?"Bearer "+bearer:"","apikey":"public-key"},body:JSON.stringify(body)});
Deno.test("requires an authenticated Supabase user",async()=>{const h=createProxyHandler({env:env(),fetchImpl:async()=>new Response("no")});assertEquals((await h(req({action:"health"},""))).status,401);assertEquals((await h(req({action:"health"},token("anon")))).status,401);});
Deno.test("rejects a missing or incorrect project publishable key",async()=>{
  const h=createProxyHandler({env:env(),fetchImpl:async()=>Response.json({})});
  const r=new Request("https://edge.test/functions/v1/veyrost-proxy",{method:"POST",headers:{"authorization":"Bearer "+token(),"apikey":"wrong","content-type":"application/json"},body:JSON.stringify({action:"health"})});
  assertEquals((await h(r)).status,401);
});
Deno.test("health works without external calls",async()=>{const h=createProxyHandler({env:env(),fetchImpl:async()=>{throw Error("unexpected");}});const r=await h(req({action:"health"}));assertEquals(r.status,200);assertEquals(await r.json(),{ok:true,authenticated:true,configured:{deepseek:false,siliconflow:false,github:false,google:false},capabilities:{github:"public-read-only",githubPrivateRepositories:false,githubWrites:false}});});
Deno.test("DeepSeek secret is injected by server",async()=>{let init:RequestInit|undefined;const h=createProxyHandler({env:env({DEEPSEEK_API_KEY:"server-secret"}),fetchImpl:async(_u,i)=>{init=i;return new Response("data: [DONE]",{headers:{"content-type":"text/event-stream"}});}});const r=await h(req({target:"https://api.deepseek.com/chat/completions",method:"POST",headers:{authorization:"Bearer attacker"},body:"{}"}));assertEquals(r.status,200);assertEquals(new Headers(init?.headers).get("authorization"),"Bearer server-secret");assertStringIncludes(r.headers.get("content-type")||"","text/event-stream");assertEquals(await r.text(),"data: [DONE]");});
Deno.test("proxy keeps the upstream timeout active while a streamed response body is pending",async()=>{
  let signal:AbortSignal|undefined;
  const h=createProxyHandler({env:env({DEEPSEEK_API_KEY:"server-secret"}),upstreamTimeoutMs:15,fetchImpl:async(_url,init)=>{
    signal=init?.signal as AbortSignal;
    const body=new ReadableStream<Uint8Array>({start(controller){signal?.addEventListener("abort",()=>controller.error(new Error("upstream aborted")),{once:true});}});
    return new Response(body,{headers:{"content-type":"text/event-stream"}});
  }});
  const r=await h(req({target:"https://api.deepseek.com/chat/completions",method:"POST",body:"{}"}));
  assertEquals(r.status,200);
  const reader=r.body!.getReader();
  const pending=reader.read().then(()=>"resolved",()=>"rejected");
  let watchdog: ReturnType<typeof setTimeout> | undefined;
  try {
    const outcome=await Promise.race([pending,new Promise(resolve=>{watchdog=setTimeout(()=>resolve("still_pending"),500);})]);
    assertEquals(outcome,"rejected");
    assertEquals(signal?.aborted,true);
  } finally {
    clearTimeout(watchdog);
    reader.releaseLock();
  }
});
Deno.test("proxy aborts and cancels the upstream stream when the client disconnects",async()=>{
  let signal:AbortSignal|undefined,upstreamCancelled=false;
  const h=createProxyHandler({env:env({DEEPSEEK_API_KEY:"server-secret"}),upstreamTimeoutMs:5_000,fetchImpl:async(_url,init)=>{
    signal=init?.signal as AbortSignal;
    const body=new ReadableStream<Uint8Array>({cancel(){upstreamCancelled=true;}});
    return new Response(body,{headers:{"content-type":"text/event-stream"}});
  }});
  const r=await h(req({target:"https://api.deepseek.com/chat/completions",method:"POST",body:"{}"}));
  await r.body!.cancel();
  assertEquals(signal?.aborted,true);
  assertEquals(upstreamCancelled,true);
});
Deno.test("GitHub proxy permits public repository reads without forwarding a shared token",async()=>{
  let seenUrl="",seenHeaders:Headers|undefined;
  const h=createProxyHandler({env:env({GITHUB_TOKEN:"legacy-server-token"}),fetchImpl:async(u,i)=>{seenUrl=String(u);seenHeaders=new Headers(i?.headers);return Response.json({public:true});}});
  const r=await h(req({target:"https://api.github.com/repos/octocat/Hello-World/contents/README.md",method:"GET"}));
  assertEquals(r.status,200);
  assertEquals(await r.json(),{public:true});
  assertEquals(seenUrl,"https://api.github.com/repos/octocat/Hello-World/contents/README.md");
  assertEquals(seenHeaders?.has("authorization"),false);
  assertEquals(seenHeaders?.get("x-github-api-version"),"2022-11-28");
  const repoInfo=await h(req({target:"https://api.github.com/repos/octocat/Hello-World",method:"GET"}));
  assertEquals(repoInfo.status,200);
  assertEquals(await repoInfo.json(),{public:true});
});

Deno.test("GitHub proxy rejects account-private listings and every mutation method",async()=>{
  let calls=0;
  const h=createProxyHandler({env:env({GITHUB_TOKEN:"legacy-server-token"}),fetchImpl:async()=>{calls++;return Response.json({});}});
  for(const [target,method] of [
    ["https://api.github.com/user/repos","GET"],
    ["https://api.github.com/user/repos","POST"],
    ["https://api.github.com/repos/a/b/contents/file.txt","PUT"],
    ["https://api.github.com/repos/a/b/contents/file.txt","DELETE"],
    ["https://api.github.com/repos/a/b/issues","POST"]
  ]){
    const r=await h(req({target,method}));
    assertEquals(r.status,403,target+" "+method);
    assertEquals(await r.json(),{error:"github_user_oauth_required"});
  }
  assertEquals(calls,0);
});

Deno.test("GitHub proxy denies sensitive repository routes even for GET",async()=>{
  const h=createProxyHandler({env:env(),fetchImpl:async()=>Response.json({})});
  assertEquals((await h(req({target:"https://api.github.com/repos/a/b/actions/secrets",method:"GET"}))).status,403);
});
Deno.test("Google API key and CX are injected from environment",async()=>{let seen="";const h=createProxyHandler({env:env({GOOGLE_API_KEY:"google-secret",GOOGLE_CX:"cx-server"}),fetchImpl:async(u)=>{seen=String(u);return Response.json({items:[]});}});const response=await h(req({target:"https://www.googleapis.com/customsearch/v1?key=attacker&cx=attacker&q=hi",method:"GET"}));assertEquals(response.status,200);assertEquals(await response.json(),{items:[]});const u=new URL(seen);assertEquals(u.searchParams.get("key"),"google-secret");assertEquals(u.searchParams.get("cx"),"cx-server");});
Deno.test("Jina Reader rejects private and non-HTTPS targets",async()=>{const h=createProxyHandler({env:env(),fetchImpl:async()=>Response.json({ok:true})});for(const target of ["http://127.0.0.1/","https://localhost/","https://10.0.0.2/","https://169.254.169.254/latest/meta-data/","file:///etc/passwd"])assertEquals((await h(req({target:"https://r.jina.ai/"+target}))).status,400,target);});
Deno.test("unknown hosts, private hosts and unsupported methods are blocked",async()=>{const h=createProxyHandler({env:env(),fetchImpl:async()=>Response.json({})});assertEquals((await h(req({target:"https://evil.example/x"}))).status,403);assertEquals((await h(req({target:"https://192.168.1.1/x"}))).status,400);assertEquals((await h(req({target:"https://api.deepseek.com/chat/completions",method:"DELETE"}))).status,403);});
Deno.test("origin allowlist is enforced",async()=>{const h=createProxyHandler({env:env({VEYROST_ALLOWED_ORIGINS:"https://staging.example"}),fetchImpl:async()=>Response.json({})});const r=new Request("https://edge.test",{method:"POST",headers:{"origin":"https://evil.example","authorization":"Bearer "+token(),"content-type":"application/json","apikey":"public-key"},body:JSON.stringify({action:"health"})});assertEquals((await h(r)).status,403);});
Deno.test("per-user rate limit resets after window",async()=>{let clock=1000;const h=createProxyHandler({env:env(),now:()=>clock,maxRequestsPerMinute:2,fetchImpl:async()=>Response.json({})});assertEquals(await (await h(req({action:"health"}))).status,200);assertEquals(await (await h(req({action:"health"}))).status,200);assertEquals(await (await h(req({action:"health"}))).status,429);clock+=60001;assertEquals(await (await h(req({action:"health"}))).status,200);});
Deno.test("oversized request is rejected",async()=>{const h=createProxyHandler({env:env(),fetchImpl:async()=>Response.json({})});const r=new Request("https://edge.test",{method:"POST",headers:{"authorization":"Bearer "+token(),"apikey":"public-key"},body:"x".repeat(1_000_100)});assertEquals((await h(r)).status,413);});

Deno.test("proxy rejects oversized declared bodies before parsing or upstream access",async()=>{
  let called=false;
  const h=createProxyHandler({env:env(),fetchImpl:async()=>{called=true;return Response.json({});}});
  const r=await h(new Request("https://edge.test/functions/v1/veyrost-proxy",{method:"POST",headers:{"authorization":"Bearer "+token(),"apikey":"public-key","content-length":"1000001"},body:"{}"}));
  assertEquals(r.status,413);
  assertEquals(called,false);
});

Deno.test("proxy cancels chunked bodies immediately after crossing the byte limit",async()=>{
  let called=false,cancelled=false;
  const h=createProxyHandler({env:env(),fetchImpl:async()=>{called=true;return Response.json({});}});
  const body=new ReadableStream<Uint8Array>({start(c){c.enqueue(new Uint8Array(600_000));c.enqueue(new Uint8Array(600_000));},cancel(){cancelled=true;}});
  const r=await h(new Request("https://edge.test/functions/v1/veyrost-proxy",{method:"POST",headers:{"authorization":"Bearer "+token(),"apikey":"public-key"},body}));
  assertEquals(r.status,413);
  assertEquals(called,false);
  assertEquals(cancelled,true);
});

Deno.test("proxy rejects malformed UTF-8 before JSON parsing",async()=>{
  const h=createProxyHandler({env:env(),fetchImpl:async()=>Response.json({})});
  const r=await h(new Request("https://edge.test/functions/v1/veyrost-proxy",{method:"POST",headers:{"authorization":"Bearer "+token(),"apikey":"public-key"},body:new Uint8Array([0xc3,0x28])}));
  assertEquals(r.status,400);
  assertEquals(await r.json(),{error:"invalid_body"});
});


Deno.test("proxy rejects non-default ports on every allowlisted upstream",async()=>{
  let calls=0;
  const h=createProxyHandler({env:env(),fetchImpl:async()=>{calls++;return Response.json({});}});
  const cases:[string,string,string?][]=[
    ["https://api.deepseek.com:8443/chat/completions","POST"],
    ["https://api.siliconflow.com:8443/v1/chat/completions","POST"],
    ["https://api.github.com:8443/repos/octocat/Hello-World","GET"],
    ["https://www.googleapis.com:8443/customsearch/v1","GET"],
    ["https://s.jina.ai:8443/search","GET"],
    ["https://r.jina.ai:8443/https://example.com","GET"],
    ["https://r.jina.ai/https://example.com:8443","GET","jina_target_not_allowed"]
  ];
  for(const [target,method,expectedError="target_not_allowed"] of cases){
    const r=await h(req({target,method}));
    assertEquals(r.status,400,target);
    assertEquals(await r.json(),{error:expectedError},target);
  }
  assertEquals(calls,0,"non-default ports must be rejected before upstream fetch");
});

Deno.test("proxy accepts the default HTTPS port when it is written explicitly",async()=>{
  let seen="";
  const h=createProxyHandler({env:env({DEEPSEEK_API_KEY:"server-secret"}),fetchImpl:async(u)=>{seen=String(u);return Response.json({ok:true});}});
  const r=await h(req({target:"https://api.deepseek.com:443/chat/completions",method:"POST",body:"{}"}));
  assertEquals(r.status,200);
  assertEquals(await r.json(),{ok:true});
  assertEquals(seen,"https://api.deepseek.com/chat/completions");
});


Deno.test("proxy rejects a malformed explicit origin allowlist instead of enabling wildcard CORS",async()=>{
  let called=false;
  const h=createProxyHandler({env:env({VEYROST_ALLOWED_ORIGINS:","}),fetchImpl:async()=>{called=true;return Response.json({ok:true});}});
  const r=await h(new Request("https://edge.test",{method:"POST",headers:{
    origin:"https://evil.example",
    authorization:"Bearer "+token(),
    apikey:"public-key",
    "content-type":"application/json"
  },body:JSON.stringify({action:"health"})}));
  assertEquals(r.status,403);
  assertEquals(await r.json(),{error:"origin_not_allowed"});
  assertEquals(called,false);
});


Deno.test("proxy keeps default origins when the explicit allowlist is blank",async()=>{
  const h=createProxyHandler({env:env({VEYROST_ALLOWED_ORIGINS:" "}),fetchImpl:async()=>{throw Error("unexpected upstream call");}});
  const r=await h(new Request("https://edge.test",{method:"POST",headers:{
    origin:"https://veyrost.com",
    authorization:"Bearer "+token(),
    apikey:"public-key",
    "content-type":"application/json"
  },body:JSON.stringify({action:"health"})}));
  assertEquals(r.status,200);
  assertEquals((await r.json()).ok,true);
});

Deno.test("proxy serves the official origin and rejects retired origins even in a stale allowlist", async () => {
  const official = "https://veyrost.com";
  const retired = ["https://veyrost.is-a.dev", "https://khayom1.github.io", "null"];
  for (const allowlist of [undefined, [official, ...retired].join(",")]) {
    const originEnv = allowlist === undefined ? env() : env({ VEYROST_ALLOWED_ORIGINS: allowlist });
    const handler = createProxyHandler({ env: originEnv, fetchImpl: async () => { throw new Error("unexpected upstream call"); } });
    const allowed = await handler(new Request("https://edge.test", { method: "OPTIONS", headers: { origin: official } }));
    assertEquals(allowed.status, 200);
    assertEquals(allowed.headers.get("access-control-allow-origin"), official);
    for (const origin of retired) {
      const denied = await handler(new Request("https://edge.test", { method: "OPTIONS", headers: { origin } }));
      assertEquals(denied.status, 403, origin);
    }
  }
});
Deno.test("product OAuth tokens are never portal proxy credentials",async()=>{
 let calls=0;
 const handler=createProxyHandler({env:env(),fetchImpl:async()=>{calls++;return Response.json({});}});
 const claims={role:"authenticated",sub:"fixture",exp:2_000_000_000,client_id:"fixture-client"};
 const delegated="h."+btoa(JSON.stringify(claims)).replace(/=/g,"")+".s";
 assertEquals((await handler(req({action:"health"},delegated))).status,401);
 assertEquals(calls,0);
});

Deno.test("CORS emits a response grant only for an explicitly permitted canonical browser origin",async()=>{
 const h=createProxyHandler({env:env({VEYROST_ALLOWED_ORIGINS:"https://veyrost.com, http://127.0.0.1:19998, https://example.invalid/path"}),fetchImpl:async()=>{throw Error("unexpected external call");}});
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

Deno.test("proxy requires a current non-anonymous authenticated claim shape",async()=>{
 const h=createProxyHandler({env:env(),now:()=>1000000,fetchImpl:async()=>{throw Error("unexpected external call");}});
 for(const claims of [{role:"authenticated",sub:"fixture"},{role:"authenticated",sub:"fixture",exp:"2000"},{role:"authenticated",sub:"fixture",exp:1000},{role:"authenticated",sub:"fixture",exp:2000,is_anonymous:true}]){
  const synthetic="h."+btoa(JSON.stringify(claims)).replace(/=/g,"")+".s";
  assertEquals((await h(req({action:"health"},synthetic))).status,401);
 }
 assertEquals((await h(req({action:"health"},token("authenticated","fixture",2000)))).status,200);
});
Deno.test("proxy handles malformed request headers with a stable no-store response",async()=>{
 const h=createProxyHandler({env:env(),fetchImpl:async()=>{throw Error("unexpected external call");}});
 const r=await h(req({target:"https://api.github.com/repos/example/example",method:"GET",headers:{accept:"invalid\nheader"}}));
 assertEquals(r.status,400);assertEquals(await r.json(),{error:"invalid_headers"});assertEquals(r.headers.get("x-content-type-options"),"nosniff");
});

Deno.test("proxy bounds a stalled provider handshake independently of transport cancellation",async()=>{
 const h=createProxyHandler({env:env(),upstreamTimeoutMs:20,fetchImpl:()=>new Promise<Response>(()=>{})});
 const r=await h(req({target:"https://api.github.com/repos/example/example"}));
 assertEquals(r.status,504);assertEquals(await r.json(),{error:"upstream_timeout"});
});
Deno.test("proxy terminates oversized streams and does not await provider cleanup",async()=>{
 let cancelled=false;
 const h=createProxyHandler({env:env(),maxResponseBytes:8,fetchImpl:async()=>new Response(new ReadableStream<Uint8Array>({
  start(c){c.enqueue(new Uint8Array(9));},
  cancel(){cancelled=true;return new Promise<void>(()=>{});}
 }))});
 const r=await h(req({target:"https://api.github.com/repos/example/example"}));
 let rejected=false;try{await r.arrayBuffer();}catch{rejected=true;}
 assertEquals(rejected,true);assertEquals(cancelled,true);
});
Deno.test("proxy suppresses provider error bodies and preserves successful streaming",async()=>{
 for(const status of [302,400,429,503]){
  const h=createProxyHandler({env:env(),fetchImpl:async()=>new Response("synthetic provider detail",{status})});
  const r=await h(req({target:"https://api.github.com/repos/example/example"}));
  assertEquals(r.status,status===400||status===429?status:502);
  assertEquals(await r.json(),{error:status===429?"upstream_rate_limited":"upstream_request_failed"});
 }
 const h=createProxyHandler({env:env(),maxResponseBytes:8,fetchImpl:async()=>new Response("12345678")});
 const r=await h(req({target:"https://api.github.com/repos/example/example"}));
 assertEquals(await r.text(),"12345678");
});
Deno.test("proxy aborts pending upstream reads on incoming request cancellation",async()=>{
 let cancelled=false;
 const abort=new AbortController();
 const h=createProxyHandler({env:env(),fetchImpl:async()=>new Response(new ReadableStream<Uint8Array>({cancel(){cancelled=true;}}))});
 const r=await h(new Request("https://edge.test",{method:"POST",headers:{authorization:"Bearer "+token(),apikey:"public-key"},signal:abort.signal,body:JSON.stringify({target:"https://api.github.com/repos/example/example"})}));
 const pending=r.body!.getReader().read().then(()=>false,()=>true);abort.abort();
 assertEquals(await pending,true);assertEquals(cancelled,true);
});

Deno.test("proxy isolates upstream document media from executable browser contexts",async()=>{
 for(const type of ["text/html","image/svg+xml","application/javascript","application/xhtml+xml"]){
  const h=createProxyHandler({env:env(),fetchImpl:async()=>new Response("synthetic data",{headers:{"content-type":type,"set-cookie":"fixture=1","content-security-policy":"default-src *"}})});
  const result=await h(req({target:"https://s.jina.ai/example"}));
  assertEquals(result.status,200);
  assertEquals(result.headers.get("content-type"),"application/octet-stream");
  assertEquals(result.headers.get("content-disposition"),"attachment");
  assertEquals(result.headers.get("content-security-policy"),"default-src 'none'; sandbox; frame-ancestors 'none'");
  assertEquals(result.headers.has("set-cookie"),false);
  assertEquals(await result.text(),"synthetic data");
 }
});
Deno.test("proxy rechecks session expiry after body admission and before provider dispatch",async()=>{
 let clock=1000,calls=0;
 const handler=createProxyHandler({env:env(),now:()=>clock,fetchImpl:async()=>{calls++;return Response.json({});}});
 const payload=new TextEncoder().encode(JSON.stringify({target:"https://s.jina.ai/example"}));
 const body=new ReadableStream<Uint8Array>({pull(controller){clock=3000;controller.enqueue(payload);controller.close();}},{highWaterMark:0});
 const request=new Request("https://edge.test",{method:"POST",headers:{apikey:"public-key",authorization:"Bearer "+token("authenticated","fixture",3)},body});
 const result=await handler(request);
 assertEquals(result.status,401);assertEquals(calls,0);
});
Deno.test("proxy terminates a response when the session expires during streaming",async()=>{
 let clock=1000,cancelled=false;
 const handler=createProxyHandler({env:env(),now:()=>clock,fetchImpl:async()=>new Response(new ReadableStream<Uint8Array>({pull(controller){clock=3000;controller.enqueue(new Uint8Array([65]));},cancel(){cancelled=true;}},{highWaterMark:0}),{headers:{"content-type":"text/plain"}})});
 const result=await handler(req({target:"https://s.jina.ai/example"},token("authenticated","fixture",3)));
 assertEquals(result.status,200);
 let rejected=false;try{await result.text();}catch{rejected=true;}
 assertEquals(rejected,true);assertEquals(cancelled,true);
});

Deno.test("proxy concurrent admission remains occupied until streamed responses finish or cancel",async()=>{
 let calls=0,cancelled=0;
 const handler=createProxyHandler({env:env(),upstreamTimeoutMs:5000,fetchImpl:async()=>{
  calls++;
  return new Response(new ReadableStream<Uint8Array>({cancel(){cancelled++;}}),{headers:{"content-type":"text/plain"}});
 }});
 const payload={target:"https://s.jina.ai/example"};
 const open:Response[]=[];
 try{
  for(let i=0;i<4;i++){const r=await handler(req(payload));assertEquals(r.status,200);open.push(r);}
  const denied=await handler(req(payload));assertEquals(denied.status,429);assertEquals(await denied.json(),{error:"concurrent_request_limit"});assertEquals(calls,4);
  const other=await handler(req(payload,token("authenticated","other-user")));assertEquals(other.status,200);open.push(other);
  await open[0].body!.cancel();
  const next=await handler(req(payload));assertEquals(next.status,200);open.push(next);assertEquals(calls,6);
 }finally{for(const response of open)await response.body?.cancel().catch(()=>{});}
 assertEquals(cancelled,6);
});
Deno.test("proxy releases admission on provider failures and malformed requests",async()=>{
 let calls=0;
 const handler=createProxyHandler({env:env(),fetchImpl:async()=>{calls++;return new Response(null,{status:503});}});
 for(let i=0;i<8;i++)assertEquals((await handler(req({target:"https://s.jina.ai/example"}))).status,502);
 for(let i=0;i<8;i++)assertEquals((await handler(req({target:"invalid"}))).status,400);
 assertEquals(calls,8);
});
