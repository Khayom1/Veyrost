(function () {
  "use strict";
  const BASE = "https://ausqyjwouxfkbnzbyogf.supabase.co/functions/v1";
  const AUTH_URL = BASE + "/veyrost-auth";
  const PROXY_URL = BASE + "/veyrost-proxy";
  let session = null;
  let sessionEpoch = 0;
  let refreshInFlight = null;
  let signOutFlight = null;
  const closing = epoch => signOutFlight?.epoch === epoch;
  // Supabase publishable keys are intentionally public; provider credentials stay server-side.
  let publishableKey = "sb_publishable_ALKlho-Snz1qsAADSyiB_Q_bTUQFGsL";

  function setPublishableKey(value) {
    const candidate = String(value || "").trim();
    if (!candidate || candidate.length > 512) return false;
    publishableKey = candidate;
    return true;
  }

  async function authRequest(payload, expectedEpoch = null) {
    if (!publishableKey) throw Object.assign(new Error("Supabase publishable key is required."), { code: "publishable_key_required" });
    const response = await fetch(AUTH_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", "apikey": publishableKey },
      body: JSON.stringify(payload),
      cache: "no-store"
    });
    let data = {};
    try { data = await response.json(); } catch (_) {}
    if (!response.ok) throw Object.assign(new Error(data.error || "Supabase authentication failed"), { code: "auth_" + response.status, status: response.status });
    if (data.publishable_key) publishableKey = data.publishable_key;
    if (expectedEpoch !== null && expectedEpoch !== sessionEpoch) {
      if (typeof data.access_token === "string" && data.access_token) {
        try {
          await authRequest({ action: "sign_out", access_token: data.access_token, scope: "local" });
        } catch (_) {
          throw Object.assign(new Error("A superseded authentication session could not be revoked."), { code: "auth_stale_session_cleanup_failed" });
        }
      }
      throw Object.assign(new Error("Authentication request was superseded."), { code: "auth_session_superseded" });
    }
    if (data.access_token && expectedEpoch !== null) {
      session = {
        accessToken: data.access_token,
        refreshToken: data.refresh_token || "",
        expiresAt: Date.now() + (Number.isSafeInteger(data.expires_in) && data.expires_in > 0 ? Math.min(data.expires_in, 86_400) : 0) * 1000
      };
    }
    return data;
  }

  async function signIn(email, password) {
    const epoch = ++sessionEpoch;
    session = null;
    refreshInFlight = null;
    return authRequest({ action: "sign_in", email, password }, epoch);
  }
  async function signUp(email, password) {
    const epoch = ++sessionEpoch;
    session = null;
    refreshInFlight = null;
    return authRequest({ action: "sign_up", email, password }, epoch);
  }
  function signOut() {
    const epoch = sessionEpoch;
    if (closing(epoch)) return signOutFlight.promise;
    const entry = { epoch, promise: null };
    signOutFlight = entry;
    entry.promise = revokeSession(epoch).finally(() => {
      if (signOutFlight === entry) signOutFlight = null;
    });
    return entry.promise;
  }
  async function revokeSession(epoch) {
    const originalSession = session;
    const pending = refreshInFlight && refreshInFlight.epoch === epoch
      ? refreshInFlight.promise
      : null;
    if (pending) {
      try { await pending; } catch (_) {}
    }
    if (sessionEpoch !== epoch) {
      // A failed refresh or account switch may advance the epoch while sign-out waits.
      // Revoke the session that initiated this sign-out without touching any newer session.
      if (originalSession) {
        await authRequest({ action: "sign_out", access_token: originalSession.accessToken });
      }
      return;
    }
    const current = session || originalSession;
    sessionEpoch += 1;
    session = null;
    refreshInFlight = null;
    if (current) {
      // The local session was already invalidated before the network request.
      // Do not clear again after awaiting: a newer sign-in may have completed meanwhile.
      await authRequest({ action: "sign_out", access_token: current.accessToken });
    }
  }
  function isAuthenticated() {
    return !closing(sessionEpoch) && !!(session && session.accessToken && (session.expiresAt > Date.now() || session.refreshToken));
  }
  function accessToken() {
    return !closing(sessionEpoch) && session && session.accessToken && session.expiresAt > Date.now() ? session.accessToken : "";
  }
  function authError() {
    return Object.assign(new Error("Аввал бо ҳисоби Supabase ворид шавед."), { code: "not_configured", retryable: false });
  }
  async function ensureSession() {
    const epoch = sessionEpoch;
    if (closing(epoch) || !session || !session.accessToken) throw authError();
    if (session.expiresAt > Date.now() + 60_000) return session.accessToken;
    if (!session.refreshToken) {
      if (sessionEpoch === epoch) {
        session = null;
        sessionEpoch += 1;
      }
      throw authError();
    }

    if (!refreshInFlight || refreshInFlight.epoch !== epoch) {
      const entry = { epoch, promise: null };
      const pending = authRequest({ action: "refresh", refresh_token: session.refreshToken }, epoch);
      entry.promise = pending.finally(() => {
        if (refreshInFlight === entry) refreshInFlight = null;
      });
      refreshInFlight = entry;
    }

    const refreshPromise = refreshInFlight.promise;
    let refreshed;
    try {
      refreshed = await refreshPromise;
    } catch (error) {
      if (sessionEpoch === epoch) {
        session = null;
        sessionEpoch += 1;
      }
      throw error;
    }

    // Keep the rotated credentials only for the pending remote revocation.
    if (closing(epoch)) throw authError();
    if (
      sessionEpoch !== epoch ||
      !session ||
      !session.accessToken ||
      !refreshed ||
      typeof refreshed.access_token !== "string" ||
      !refreshed.access_token ||
      typeof refreshed.refresh_token !== "string" ||
      !refreshed.refresh_token
    ) {
      if (sessionEpoch === epoch) {
        session = null;
        sessionEpoch += 1;
      }
      throw authError();
    }
    return session.accessToken;
  }

  async function proxyRequest(payload, signal) {
    const epoch = sessionEpoch;
    const token = await ensureSession();
    if (epoch !== sessionEpoch || closing(epoch) || !publishableKey) throw authError();
    return fetch(PROXY_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": "Bearer " + token,
        "apikey": publishableKey
      },
      body: JSON.stringify(payload),
      signal,
      cache: "no-store"
    });
  }
  async function fetchThroughProxy(target, options, signal) {
    const opts = options || {};
    const headers = {};
    const source = new Headers(opts.headers || {});
    for (const name of ["accept", "content-type", "x-github-api-version"]) {
      const value = source.get(name);
      if (value) headers[name] = value;
    }
    return proxyRequest({
      target: String(target),
      method: String(opts.method || "GET").toUpperCase(),
      headers,
      body: typeof opts.body === "string" ? opts.body : undefined
    }, signal || opts.signal);
  }
  async function health() {
    const response = await proxyRequest({ action: "health" });
    let data = {};
    try { data = await response.json(); } catch (_) {}
    return { ok: response.ok && data.ok === true, status: response.status, data };
  }

  window.VeyrostBackend = Object.freeze({
    signIn, signUp, signOut, isAuthenticated, accessToken,
    fetch: fetchThroughProxy, health,
    authUrl: AUTH_URL, proxyUrl: PROXY_URL
  });
})();