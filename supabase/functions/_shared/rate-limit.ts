export type WindowLimitDecision = "allowed" | "limited" | "capacity";

type Bucket = { startedAt: number; count: number };
type LimiterOptions = {
  windowMs?: number;
  maxEntries?: number;
  cleanupIntervalMs?: number;
};

/**
 * A bounded, per-isolate fixed-window limiter.
 * Expired keys are swept periodically; new keys fail closed when the cap is full.
 */
export function createWindowLimiter(options: LimiterOptions = {}) {
  const windowMs = Number.isSafeInteger(options.windowMs) && (options.windowMs ?? 0) > 0
    ? options.windowMs!
    : 60_000;
  const maxEntries = Number.isSafeInteger(options.maxEntries) && (options.maxEntries ?? 0) > 0
    ? options.maxEntries!
    : 10_000;
  const cleanupIntervalMs = Number.isSafeInteger(options.cleanupIntervalMs) && (options.cleanupIntervalMs ?? 0) > 0
    ? options.cleanupIntervalMs!
    : windowMs;
  const buckets = new Map<string, Bucket>();
  let nextCleanupAt = Number.NEGATIVE_INFINITY;
  let lastObservedTime = Number.NEGATIVE_INFINITY;

  function consume(key: string, timestamp: number, maximum: number): WindowLimitDecision {
    const normalizedKey = typeof key === "string" ? key.trim() : "";
    if (!normalizedKey || normalizedKey.length>512 || !Number.isFinite(timestamp) || !Number.isSafeInteger(maximum) || maximum<1) return "capacity";

    const observedTime = timestamp;
    // Wall-clock rollback must never erase active quotas or admit a fresh window.
    const now = Math.max(observedTime, lastObservedTime);
    lastObservedTime = now;

    if (now >= nextCleanupAt) {
      for (const [candidate, bucket] of buckets) {
        if (now - bucket.startedAt >= windowMs) buckets.delete(candidate);
      }
      nextCleanupAt = now + cleanupIntervalMs;
    }

    const limit = maximum;
    let bucket = buckets.get(normalizedKey);
    if (bucket && now - bucket.startedAt >= windowMs) {
      bucket = undefined;
      buckets.delete(normalizedKey);
    }

    if (!bucket) {
      if (buckets.size >= maxEntries) return "capacity";
      buckets.set(normalizedKey, { startedAt: now, count: 1 });
      return "allowed";
    }

    if (bucket.count >= limit) return "limited";
    bucket.count += 1;
    return "allowed";
  }

  return Object.freeze({
    consume,
    size: () => buckets.size,
  });
}

type ConcurrentDecision = {decision:"allowed";release:()=>void}|{decision:"limited"|"capacity"};
/** Bounded, per-isolate admission. A lease covers the whole logical request,
 * including streamed output. Release is idempotent; no identity is retained
 * after its last lease. This is not a distributed provider quota.
 */
export function createConcurrencyLimiter({perKey=4,total=32}={}){
 if(!Number.isSafeInteger(perKey)||!Number.isSafeInteger(total)||perKey<1||total<perKey||total>128)throw Error("Invalid concurrency limits");
 const active=new Map<string,number>();
 let count=0;
 function acquire(key:string):ConcurrentDecision{
  if(typeof key!=="string"||!key.trim()||key.length>512)return {decision:"capacity"};
  key=key.trim();
  const previous=active.get(key)??0;
  if(previous>=perKey)return {decision:"limited"};
  if(count>=total)return {decision:"capacity"};
  active.set(key,previous+1);count++;
  let released=false;
  return {decision:"allowed",release(){
   if(released)return;
   released=true;
   const remaining=(active.get(key)??1)-1;
   if(remaining===0)active.delete(key);else active.set(key,remaining);
   count--;
  }};
 }
 return Object.freeze({acquire,size:()=>count,identities:()=>active.size});
}
