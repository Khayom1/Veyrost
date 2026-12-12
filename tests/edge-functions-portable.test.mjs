// Execute the existing portable Edge Function tests with Node's native TS stripping.
// This is synthetic Web API coverage, not a Deno deployment or provider integration.
import test from "node:test";
const root=new URL("../supabase/functions/",import.meta.url);
const suites=["_shared/request-body_test.ts","_shared/rate-limit_test.ts","_shared/pwned-passwords_test.ts","veyrost-auth/index_test.ts","veyrost-proxy/index_test.ts"];
// Undici requires duplex for streamed Request bodies; the Edge runtime does not.
const NativeRequest=globalThis.Request;
globalThis.Request=class PortableRequest extends NativeRequest {
 constructor(input,init){
  super(input,init?.body instanceof ReadableStream&&init.duplex===undefined?{...init,duplex:"half"}:init);
 }
};
const original=globalThis.fetch;
globalThis.fetch=async()=>{throw Error("Unexpected external network call in isolated Edge test");};
globalThis.Deno=Object.freeze({test(name,fn){
 if(typeof name!=="string"||typeof fn!=="function")throw Error("Unsupported Edge test declaration");
 test(name,fn);
}});
try{for(const suite of suites)await import(new URL(suite,root));}
finally{delete globalThis.Deno;}
// Restore only after test callbacks have completed; no live provider access during execution.
process.once("exit",()=>{globalThis.fetch=original;globalThis.Request=NativeRequest;});
