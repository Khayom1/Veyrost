// Supplemental screening for password creation, not an Auth API enforcement hook.
export async function screenNewPassword(password: string, fetchImpl: typeof fetch = fetch, signal?: AbortSignal): Promise<"clear" | "compromised" | "unavailable"> {
  if (typeof password !== "string" || !password || new TextEncoder().encode(password).length > 72) return "unavailable";
  const controller = new AbortController();
  const cancel = () => controller.abort();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const lookup = async (): Promise<"clear" | "compromised" | "unavailable"> => {
    try {
      const bytes = new Uint8Array(await crypto.subtle.digest("SHA-1", new TextEncoder().encode(password)));
      const hash = Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("").toUpperCase();
      if (controller.signal.aborted) return "unavailable";
      const response = await fetchImpl("https://api.pwnedpasswords.com/range/" + hash.slice(0, 5), {
        method: "GET", headers: { "Add-Padding": "true", Accept: "text/plain" },
        redirect: "error", credentials: "omit", cache: "no-store", signal: controller.signal
      });
      if (response.status !== 200 || !/^text\/plain(?:\s*;|$)/i.test(response.headers.get("content-type") || "") || !response.body) return "unavailable";
      const reader = response.body.getReader();
      const decoder = new TextDecoder("utf-8", {fatal:true});
      let size = 0, content = "";
      try {
        while (true) {
          const {done,value} = await reader.read();
          if (done) break;
          size += value.byteLength;
          if (size > 512 * 1024) { void reader.cancel().catch(()=>{}); return "unavailable"; }
          content += decoder.decode(value, {stream:true});
        }
        content += decoder.decode();
      } finally { reader.releaseLock(); }
      const seen = new Set<string>();
      let matched = false;
      for (const line of content.replace(/\r?\n$/, "").split(/\r?\n/)) {
        const m = /^([A-F0-9]{35}):(0|[1-9]\d{0,15})$/.exec(line);
        if (!m || seen.has(m[1]) || !Number.isSafeInteger(Number(m[2]))) return "unavailable";
        seen.add(m[1]);
        if (m[1] === hash.slice(5) && Number(m[2]) > 0) matched = true;
      }
      return matched ? "compromised" : "clear";
    } catch { return "unavailable"; }
  };
  try {
    if (signal?.aborted) return "unavailable";
    return await Promise.race([lookup(), new Promise<"unavailable">(resolve => {
      signal?.addEventListener("abort", cancel, {once:true});
      controller.signal.addEventListener("abort", () => resolve("unavailable"), {once:true});
      timer = setTimeout(() => { controller.abort(); resolve("unavailable"); }, 3000);
    })]);
  } finally { signal?.removeEventListener("abort", cancel); clearTimeout(timer); controller.abort(); }
}
