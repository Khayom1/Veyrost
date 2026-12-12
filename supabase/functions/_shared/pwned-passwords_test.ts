import { checkPwnedPassword } from "./pwned-passwords.ts";
const input = "fixture-∂-password";
const hex = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-1", new TextEncoder().encode(input))),
  (byte) => byte.toString(16).padStart(2, "0")).join("").toUpperCase();
const suffix = hex.slice(5);
const other = "A".repeat(35);
function expect(actual: unknown, expected: unknown) {
  if (actual !== expected) throw Error("Unexpected password screening result");
}

Deno.test("range request sends only five hash characters and ignores matching zero padding", async () => {
  let calls = 0;
  const fetchImpl = async (url: string, init?: RequestInit) => {
    calls++;
    expect(String(url), "https://api.pwnedpasswords.com/range/" + hex.slice(0, 5));
    expect(init?.method, "GET");
    expect(new Headers(init?.headers).get("add-padding"), "true");
    expect(new Headers(init?.headers).get("authorization"), null);
    expect(init?.credentials, "omit");
    expect(init?.redirect, "error");
    expect(init?.body, undefined);
    return new Response(other + ":1\r\n" + suffix + ":0\r\n");
  };
  expect(await checkPwnedPassword(input, { fetchImpl }), "clear");
  expect(calls, 1);
});

Deno.test("lookup blocks known matches, validates the entire bounded response, and fails closed", async () => {
  const run = (body: BodyInit | null, init?: ResponseInit) =>
    checkPwnedPassword(input, { fetchImpl: async () => new Response(body, init) });
  expect(await run(suffix + ":3"), "compromised");
  expect(await run(other + ":1"), "clear");
  for (const body of ["", suffix + ":3\nmalformed", suffix + ":2\n" + suffix + ":0",
    suffix + ":00", suffix + ":-1", suffix + ":9007199254740992", "X".repeat(530000)]) {
    expect(await run(body), "unavailable");
  }
  expect(await run(other + ":1", { status: 429 }), "unavailable");
  expect(await run(other + ":1", { headers: { "content-type": "text/html" } }), "unavailable");
});

Deno.test("lookup deadline aborts an unresponsive provider", async () => {
  let requestSignal: AbortSignal | null | undefined;
  const result = await checkPwnedPassword(input, { timeoutMs: 100, fetchImpl: async (_url, init) => {
    requestSignal = init?.signal;
    return new Promise<Response>(() => {});
  } });
  expect(result, "unavailable");
  expect(requestSignal?.aborted, true);
});

Deno.test("password screening honours incoming cancellation and discards late provider bodies",async()=>{
 const early=new AbortController();early.abort();let calls=0;
 expect(await checkPwnedPassword(input,{signal:early.signal,fetchImpl:async()=>{calls++;return new Response(other+":1");}}),"unavailable");
 expect(calls,0);
 const abort=new AbortController();let started!:()=>void,late!:(value:Response)=>void;
 const ready=new Promise<void>(resolve=>{started=resolve;});
 const pending=checkPwnedPassword(input,{signal:abort.signal,fetchImpl:()=>{started();return new Promise<Response>(resolve=>{late=resolve;});}});
 await ready;abort.abort();expect(await pending,"unavailable");
 let cancelled=0;
 late(new Response(new ReadableStream<Uint8Array>({cancel(){cancelled++;}}),{headers:{"content-type":"text/plain"}}));
 await new Promise(resolve=>setTimeout(resolve,0));expect(cancelled,1);
});
