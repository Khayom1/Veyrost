import { createWindowLimiter, createConcurrencyLimiter } from "./rate-limit.ts";

Deno.test("window limiter permits the configured count and rejects the next request", () => {
  const limiter = createWindowLimiter({ windowMs: 60_000, maxEntries: 10 });
  for (let i = 0; i < 3; i++) {
    if (limiter.consume("user-1", 1_000, 3) !== "allowed") throw new Error("request within limit was rejected");
  }
  if (limiter.consume("user-1", 1_000, 3) !== "limited") throw new Error("request above limit was accepted");
  if (limiter.size() !== 1) throw new Error("rejected requests expanded limiter state");
});

Deno.test("window limiter resets an existing key after the window expires", () => {
  const limiter = createWindowLimiter({ windowMs: 1_000, maxEntries: 10 });
  if (limiter.consume("user-1", 100, 1) !== "allowed") throw new Error("first request was rejected");
  if (limiter.consume("user-1", 1_099, 1) !== "limited") throw new Error("active window was not enforced");
  if (limiter.consume("user-1", 1_100, 1) !== "allowed") throw new Error("expired window was not reset");
});

Deno.test("window limiter reclaims expired keys before admitting new identities", () => {
  const limiter = createWindowLimiter({ windowMs: 100, cleanupIntervalMs: 100, maxEntries: 2 });
  if (limiter.consume("a", 0, 5) !== "allowed") throw new Error("first identity was rejected");
  if (limiter.consume("b", 0, 5) !== "allowed") throw new Error("second identity was rejected");
  if (limiter.consume("c", 100, 5) !== "allowed") throw new Error("expired identities were not reclaimed");
  if (limiter.size() !== 1) throw new Error("expired identities remain in the map");
});

Deno.test("window limiter fails closed at capacity and never grows beyond its cap", () => {
  const limiter = createWindowLimiter({ windowMs: 60_000, maxEntries: 2 });
  if (limiter.consume("a", 1, 5) !== "allowed") throw new Error("first identity was rejected");
  if (limiter.consume("b", 1, 5) !== "allowed") throw new Error("second identity was rejected");
  if (limiter.consume("c", 1, 5) !== "capacity") throw new Error("new identity bypassed the capacity cap");
  if (limiter.size() !== 2) throw new Error("limiter exceeded its configured capacity");
});

Deno.test("window limiter preserves active quotas when the wall clock moves backwards", () => {
  const limiter = createWindowLimiter({ windowMs: 1_000, maxEntries: 2 });
  if (limiter.consume("a", 2_000, 1) !== "allowed") throw new Error("initial request was rejected");
  if (limiter.consume("a", 2_000, 1) !== "limited") throw new Error("active quota was not enforced");
  if (limiter.consume("a", 1_000, 1) !== "limited") throw new Error("clock rollback reset the active quota");
  if (limiter.size() !== 1) throw new Error("clock rollback discarded the active identity bucket");
  if (limiter.consume("b", 1_000, 1) !== "allowed") throw new Error("another identity could not use remaining capacity");
  if (limiter.consume("a", 2_999, 1) !== "limited") throw new Error("quota expired before a full monotonic window elapsed");
  if (limiter.consume("a", 3_000, 1) !== "allowed") throw new Error("quota did not reset after the monotonic window elapsed");
});

Deno.test("window limiter rejects empty identity keys", () => {
  const limiter = createWindowLimiter();
  if (limiter.consume(" ", 1, 1) !== "capacity") throw new Error("empty key was accepted");
  if (limiter.size() !== 0) throw new Error("empty key consumed state");
});

Deno.test("exhausted quota does not block another legitimate identity", () => {
  const limiter = createWindowLimiter();
  if (limiter.consume("test-a", 0, 1) !== "allowed") throw new Error("first request rejected");
  if (limiter.consume("test-a", 0, 1) !== "limited") throw new Error("quota not enforced");
  if (limiter.consume("test-b", 0, 1) !== "allowed") throw new Error("independent user blocked");
});

Deno.test("whitespace-normalized identities share the same quota", () => {
  const limiter = createWindowLimiter();
  if (limiter.consume(" test-a ", 0, 1) !== "allowed") throw new Error("first request rejected");
  if (limiter.consume("test-a", 0, 1) !== "limited") throw new Error("normalized quota not enforced");
  if (limiter.size() !== 1) throw new Error("duplicate bucket created");
});

Deno.test("invalid clocks, identity sizes and limits cannot create or reset quota buckets",()=>{
 const limiter=createWindowLimiter({windowMs:100});
 if(limiter.consume("a",1000,1)!=="allowed")throw Error("initial quota");
 for(const now of [NaN,Infinity,-Infinity])if(limiter.consume("a",now,1)!=="capacity")throw Error("invalid time accepted");
 for(const count of [0,-1,Infinity,1.1])if(limiter.consume("b",1000,count)!=="capacity")throw Error("invalid quota accepted");
 if(limiter.consume("x".repeat(513),1000,1)!=="capacity"||limiter.size()!==1)throw Error("unbounded state");
 if(limiter.consume("a",1000,1)!=="limited")throw Error("invalid input reset quota");
});

Deno.test("concurrency admission bounds each identity and the whole isolate and releases exactly once",()=>{
 const gate=createConcurrencyLimiter({perKey:2,total:3});
 const a=gate.acquire("a"),b=gate.acquire(" a "),c=gate.acquire("b");
 if(a.decision!=="allowed"||b.decision!=="allowed"||c.decision!=="allowed")throw Error("admission failed");
 if(gate.acquire("a").decision!=="limited"||gate.acquire("c").decision!=="capacity"||gate.size()!==3||gate.identities()!==2)throw Error("cap failed");
 a.release();a.release();
 if(gate.size()!==2)throw Error("double release changed capacity");
 const d=gate.acquire("c");if(d.decision!=="allowed")throw Error("released capacity unavailable");
 b.release();c.release();d.release();
 if(gate.size()!==0||gate.identities()!==0)throw Error("lease identity retained");
 for(const key of [""," ","x".repeat(513)])if(gate.acquire(key).decision!=="capacity")throw Error("invalid identity admitted");
});
