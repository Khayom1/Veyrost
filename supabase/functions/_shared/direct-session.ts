import { readBoundedRequestBody } from "./request-body.ts";

type Claims = Record<string, unknown>;
type AuthFetch = (url: string, init?: RequestInit) => Promise<Response>;
type Verdict = "allowed" | "denied" | "mfa_required" | "limited" | "unavailable";
type Options = {
  origin: string | undefined;
  key: string;
  now: () => number;
  fetchImpl?: AuthFetch;
  timeoutMs?: number;
};
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const nil = "00000000-0000-0000-0000-000000000000";
function discard(response: Response) {
  try { void response.body?.cancel().catch(() => {}); } catch { /* best effort */ }
}

/** A gateway-valid JWT is not evidence that its session still exists. */
export function createDirectSessionVerifier(options: Options) {
  let base = "";
  try {
    const url = new URL(options.origin || "");
    const local = options.fetchImpl && ["http://127.0.0.1:54321", "http://localhost:54321"].includes(url.origin);
    if ((url.protocol === "https:" && !url.port || local) && !url.username && !url.password &&
        !url.search && !url.hash && url.pathname === "/" && options.origin?.replace(/\/$/, "") === url.origin) base = url.origin;
  } catch { /* misconfiguration fails closed, never derive a URL from JWT claims */ }
  const issuer = base + "/auth/v1";
  const fetchImpl = options.fetchImpl || fetch;
  const timeout = Number.isSafeInteger(options.timeoutMs) && (options.timeoutMs ?? 0) > 0
    ? Math.min(options.timeoutMs!, 8000) : 8000;
  function current(claims: Claims) {
    const now = options.now() / 1000;
    return Number.isFinite(now) && Number.isSafeInteger(claims.exp) && (claims.exp as number) > now &&
      (!Object.hasOwn(claims, "nbf") || Number.isSafeInteger(claims.nbf) && (claims.nbf as number) <= now);
  }
  return async (token: string, claims: Claims, signal: AbortSignal): Promise<Verdict> => {
    if (!base || !options.key) return "unavailable";
    if (token.length > 16384 || token.split(".").length !== 3 || Array.isArray(claims) ||
        claims.iss !== issuer || claims.aud !== "authenticated" || claims.role !== "authenticated" ||
        claims.is_anonymous === true || Object.hasOwn(claims, "client_id") ||
        typeof claims.sub !== "string" || !uuid.test(claims.sub) || claims.sub === nil ||
        typeof claims.session_id !== "string" || !uuid.test(claims.session_id) || claims.session_id === nil ||
        !["aal1", "aal2"].includes(String(claims.aal)) || !current(claims)) return "denied";

    const controller = new AbortController();
    const expires = performance.now() + timeout;
    const stopped = () => controller.signal.aborted || performance.now() >= expires;
    const abort = () => controller.abort();
    const timer = setTimeout(abort, timeout);
    signal.addEventListener("abort", abort, { once: true });
    let onAbort: () => void = () => {};
    try {
      if (signal.aborted) return "unavailable";
      const interrupted = new Promise<Verdict>(resolve => {
        onAbort = () => resolve("unavailable");
        controller.signal.addEventListener("abort", onAbort, { once: true });
      });
      const verify = async (): Promise<Verdict> => {
        const response = await fetchImpl(issuer + "/user", {
          method: "GET", headers: { apikey: options.key, authorization: "Bearer " + token, accept: "application/json" },
          redirect: "manual", credentials: "omit", cache: "no-store", signal: controller.signal,
        });
        if (stopped()) { discard(response); return "unavailable"; }
        if (response.status !== 200) {
          discard(response);
          return response.status === 401 || response.status === 403 ? "denied"
            : response.status === 429 ? "limited" : "unavailable";
        }
        // Bound decoded bytes and the whole handshake/body deadline. Never expose
        // Auth metadata or provider-controlled error text to the proxy caller.
        const body = await readBoundedRequestBody({ body: response.body, headers: new Headers(), signal: controller.signal },
          262144, Math.max(1, Math.floor(expires - performance.now())));
        if (!body.ok || stopped()) return "unavailable";
        const user = JSON.parse(body.text);
        if (!user || typeof user !== "object" || Array.isArray(user) || user.id !== claims.sub ||
            user.role !== "authenticated" || user.is_anonymous === true ||
            typeof user.email_confirmed_at !== "string" || !Number.isFinite(Date.parse(user.email_confirmed_at))) return "denied";
        if (user.factors !== undefined && (!Array.isArray(user.factors) || user.factors.some((factor: unknown) =>
          !factor || typeof factor !== "object" || Array.isArray(factor) ||
          !["verified", "unverified"].includes((factor as Record<string, unknown>).status as string)))) return "unavailable";
        if ((user.factors || []).some((factor: { status: string }) => factor.status === "verified") && claims.aal !== "aal2") return "mfa_required";
        return current(claims) ? "allowed" : "denied";
      };
      return await Promise.race([verify(), interrupted]);
    } catch {
      return "unavailable";
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      controller.signal.removeEventListener("abort", onAbort);
      abort();
    }
  };
}
