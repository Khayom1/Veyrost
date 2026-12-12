import { readBoundedRequestBody } from "./request-body.ts";

type PasswordVerdict = "clear" | "compromised" | "unavailable";
type Options = { fetchImpl?: (url: string, init?: RequestInit) => Promise<Response>; timeoutMs?: number; signal?: AbortSignal };
const rangeOrigin = "https://api.pwnedpasswords.com/range/";
const maxRangeBytes = 512 * 1024;

/** Pwned Passwords uses SHA-1 only as the range lookup key, not to store passwords. */
export async function checkPwnedPassword(password: string, options: Options = {}): Promise<PasswordVerdict> {
  const timeoutMs=options.timeoutMs??3000;
  if(!Number.isInteger(timeoutMs)||timeoutMs<1||timeoutMs>10000||typeof password!=="string"||!password||options.signal?.aborted)return "unavailable";
  const expires=performance.now()+timeoutMs;
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let onAbort: (()=>void) | undefined;
  const unavailable = "unavailable" as const;
  const lookup = async (): Promise<PasswordVerdict> => {
    try {
      const digest = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(password));
      const hash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("").toUpperCase();
      const suffix = hash.slice(5);
      if (controller.signal.aborted || performance.now()>=expires) return unavailable;
      // Do not forward request headers, identity, credentials or the full digest.
      const response = await (options.fetchImpl ?? fetch)(rangeOrigin + hash.slice(0, 5), {
        method: "GET",
        headers: { "Add-Padding": "true", "Accept": "text/plain" },
        credentials: "omit",
        cache: "no-store",
        redirect: "error",
        signal: controller.signal,
      });
      if(controller.signal.aborted || performance.now()>=expires){
        try{void response.body?.cancel().catch(()=>{});}catch{}
        return unavailable;
      }
      if (response.status !== 200 || !/^text\/plain(?:\s*;|\s*$)/i.test(response.headers.get("content-type") ?? "")) {
        void response.body?.cancel().catch(() => {});
        return unavailable;
      }
      // Fetch may decode a compressed response; count the decoded bytes, not the wire length.
      const body = await readBoundedRequestBody({body:response.body,headers:new Headers(),signal:controller.signal}, maxRangeBytes, options.timeoutMs ?? 3000);
      if (!body.ok || !body.text) return unavailable;
      const entries = body.text.replace(/\r?\n$/, "").split(/\r?\n/);
      const seen = new Set<string>();
      let compromised = false;
      // Validate the entire response, even if the matching suffix appeared earlier.
      for (const entry of entries) {
        const match = /^([A-F0-9]{35}):(0|[1-9]\d{0,15})$/.exec(entry);
        if (!match || seen.has(match[1]) || !Number.isSafeInteger(Number(match[2]))) return unavailable;
        seen.add(match[1]);
        // Count zero is provider padding, even when the suffix matches.
        if (match[1] === suffix && match[2] !== "0") compromised = true;
      }
      return controller.signal.aborted || performance.now() >= expires ? unavailable : compromised ? "compromised" : "clear";
    } catch {
      // Never log the request path, provider body, password, or hash.
      return unavailable;
    }
  };
  const timeout = new Promise<PasswordVerdict>((resolve) => {
    timer = setTimeout(() => {
      controller.abort();
      resolve(unavailable);
    }, options.timeoutMs ?? 3_000);
  });
  const cancelled = new Promise<PasswordVerdict>(resolve=>{
    if(!options.signal)return;
    onAbort=()=>{controller.abort();resolve(unavailable);};
    options.signal.addEventListener("abort",onAbort,{once:true});
    if(options.signal.aborted)onAbort();
  });
  try {
    return await Promise.race([lookup(), timeout, cancelled]);
  } finally {
    clearTimeout(timer);
    if(onAbort)options.signal?.removeEventListener("abort",onAbort);
    controller.abort();
  }
}
