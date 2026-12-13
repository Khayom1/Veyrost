import { createAuthHandler } from "./auth-core.ts";
function equal(a:unknown,b:unknown){if(a!==b)throw Error("unexpected: "+String(a));}
Deno.test("enabled supplementary gate screens signup only and denies on failure",async()=>{
  const password="synthetic fixture password";
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-1",new TextEncoder().encode(password))),b=>b.toString(16).padStart(2,"0")).join("").toUpperCase();
  let authCalls=0, screenCalls=0, result="compromised";
  const settings:Record<string,string>={SUPABASE_URL:"https://fixture.example",SUPABASE_ANON_KEY:"fixture-key",VEYROST_BREACH_SCREEN:"true"};
  const h=createAuthHandler({env:{get:k=>settings[k]},fetchImpl:async()=>{authCalls++;return Response.json({user:{id:"fixture"},access_token:"fixture-access",refresh_token:"fixture-refresh"});},breachFetchImpl:async()=>{screenCalls++;return result==="unavailable"?new Response("",{status:503}):new Response(hash.slice(5)+":"+(result==="compromised"?"1":"0"),{headers:{"content-type":"text/plain"}});}});
  const req=(action:string)=>new Request("https://edge.example",{method:"POST",headers:{apikey:"fixture-key"},body:JSON.stringify({action,email:"fixture@example.com",password,captchaToken:"fixture-captcha"})});
  equal((await h(req("sign_up"))).status,400);equal(authCalls,0);
  result="unavailable";equal((await h(req("sign_up"))).status,503);equal(authCalls,0);
  result="clear";equal((await h(req("sign_up"))).status,200);equal(authCalls,1);
  equal((await h(req("sign_in"))).status,200);equal(authCalls,2);equal(screenCalls,3);
});
