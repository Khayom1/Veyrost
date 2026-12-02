# VEYROST Defect Register

Repository: https://github.com/Khayom1/Veyrost  
Production site: https://veyrost.is-a.dev/  
Branch under test: `main`  
Initial audit baseline: `5df7f79b8ba461e43e5f7bb83d07110befb8b3ce`  
Created by: VEYROST Bug Hunter — run 1  
Created (UTC): 2026-12-02T09:15:02.915Z

## Purpose and evidence rules

This is the single shared handoff ledger for confirmed and suspected defects. Source code, reproducible runtime behavior, network traces, browser output and executable regression tests are authoritative; this file is not proof that a defect exists or is fixed. Read the full current `aiagent_Veyrost.md` before touching repository files and respect active ownership. Do not record hypotheses as confirmed defects. Do not close an entry until the underlying code fix and regression evidence are linked.

## Status definitions

- `CONFIRMED` — reproduced with exact steps and observed evidence; not yet fixed.
- `FIXED` — source correction committed; regression proof is pending.
- `REGRESSION-TESTED` — source correction and focused regression verification both passed.
- `SUSPECTED` — plausible risk not yet reproduced; includes a concrete verification plan.
- `BLOCKED` — reproduction or correction depends on an external system, unavailable environment or another owner.
- `WONT-FIX` — deliberately not corrected, with explicit technical reason and decision evidence.

## Active defect entries

### AUTH-001 — CONFIRMED — sign-out hides failed server-side session revocation

- **Affected route/component/file:** `POST /functions/v1/veyrost-auth`, action `sign_out`; `supabase/functions/veyrost-auth/auth-core.ts`.
- **Environment:** Supabase Edge Function (Deno), with `SUPABASE_URL`, a valid publishable/anon key and a non-empty access token. Browser/device layout is not involved.
- **Exact reproduction:** configure the auth handler with a Supabase URL and key; send a valid `sign_out` request containing `access_token`; make the Supabase logout endpoint return HTTP 503 (or make `fetchImpl` throw). The current handler ignores the upstream Response status and catches network errors without recording failure, then returns `{ok:true}` with HTTP 200.
- **Expected:** when an access token is supplied, report successful sign-out only if Supabase confirms revocation; return a safe 502 error for upstream HTTP or network failure. Local browser session invalidation remains the client responsibility.
- **Actual:** upstream logout failure is silently discarded and the caller receives a false-success 200 response.
- **Severity:** medium security/session-integrity defect; the caller cannot distinguish successful server-side revocation from an unrevoked refresh-token session.
- **Root cause:** `sign_out` awaits `fetchImpl` without checking `upstream.ok`, catches every exception with an empty catch, and unconditionally returns success.
- **Evidence:** source at main HEAD `2e6944c4de87401929adfeca078c8cde8f8ec58c`; exact branch in `auth-core.ts`. Regression test pending.
- **Fix commit/test:** pending.
- **Next action:** check the upstream logout status, return a generic failure without leaking provider details, and add Deno tests for 204 success, HTTP failure and network failure.

## Resolved defect entries

### PROXY-001 — REGRESSION-TESTED — non-default HTTPS port bypasses upstream host allowlist

- **Affected route/component/file:** `POST /functions/v1/veyrost-proxy`; `supabase/functions/veyrost-proxy/proxy-core.ts`, `validHttps()` and subsequent upstream host dispatch.
- **Environment:** Supabase Edge Function (Deno); authenticated request with valid project publishable key; any client. Physical-device/browser execution is not required for this server-side path and has not been performed.
- **Exact reproduction before fix:** send a valid authenticated proxy payload with `target: "https://api.deepseek.com:8443/chat/completions"`, `method: "POST"`, and a configured `DEEPSEEK_API_KEY`. The old validator accepted the URL because it checked HTTPS, credentials and hostname but not `URL.port`; host dispatch then invoked the upstream fetch on port 8443. The same gap affected all allowlisted upstream hosts.
- **Expected:** only the default HTTPS service port (443) is reachable through the fixed upstream allowlist; non-default ports must be rejected before any upstream request.
- **Actual before fix:** non-default HTTPS ports on an allowlisted hostname passed validation and were forwarded.
- **Severity:** medium security-boundary bypass; broadened outbound access beyond the intended service origin.
- **Root cause:** `validHttps()` did not reject a non-empty `URL.port`, while later allowlist checks compared only `URL.hostname` and `pathname`.
- **Evidence:** source at run-start main HEAD `fc7ca357ddabcf1d877d9ff8821aa4fd7abd4f9f`; regression tests exercise all six allowlisted hosts, nested Jina URLs and explicit default port 443.
- **Fix commit/test:** [ec9a3eb68caa3e917bddb190845884fa35c23d13](https://github.com/Khayom1/Veyrost/commit/ec9a3eb68caa3e917bddb190845884fa35c23d13) rejects non-empty `URL.port`; [525e904ca17e3c7f9ac28e285b16c34ab27376e5](https://github.com/Khayom1/Veyrost/commit/525e904ca17e3c7f9ac28e285b16c34ab27376e5) corrects the nested-Jina expected error. [Matter Engine checks 46852212077](https://github.com/Khayom1/Veyrost/actions/runs/46852212077) passed all 43 Deno tests, including the proxy regressions.
- **Next action:** deploy the updated Supabase proxy through the protected production release workflow; remote production behavior is not yet verified.

### CORS-001 — REGRESSION-TESTED — malformed explicit origin allowlist became wildcard

- **Affected route/component/file:** `POST /functions/v1/veyrost-auth` in `supabase/functions/veyrost-auth/auth-core.ts`; `POST /functions/v1/veyrost-proxy` in `supabase/functions/veyrost-proxy/proxy-core.ts`.
- **Environment:** Supabase Edge Functions (Deno) when `VEYROST_ALLOWED_ORIGINS` is set to a non-empty delimiter-only value such as `,` or ` , `.
- **Exact reproduction before fix:** configure `VEYROST_ALLOWED_ORIGINS=,`; send either endpoint a request with `Origin: https://evil.example` and otherwise valid request credentials/body. Both allowlist parsers filtered the entries to an empty array and returned `*` instead of rejecting the origin.
- **Expected:** a malformed explicit allowlist fails closed; an origin not present in the configured list receives 403 and no auth/upstream call. An unset or whitespace-only value continues to use the documented defaults.
- **Actual before fix:** an empty parsed list was treated as wildcard CORS.
- **Severity:** medium security-configuration bypass; CORS is not authentication, but the intended browser-origin boundary was defeated.
- **Root cause:** both CORS helpers used `!list.length ? "*" : ...` after parsing, conflating an invalid configured list with an intentional wildcard policy.
- **Evidence:** source at run-start main HEAD `fc7ca357ddabcf1d877d9ff8821aa4fd7abd4f9f`; Deno tests assert comma-only configuration returns 403 and blank configuration preserves the default VEYROST origin.
- **Fix commit/test:** [8808ac3dfdac41712dae9e85f02dcc61f4d1867c](https://github.com/Khayom1/Veyrost/commit/8808ac3dfdac41712dae9e85f02dcc61f4d1867c) fails closed on malformed explicit lists; [2e6944c4de87401929adfeca078c8cde8f8ec58c](https://github.com/Khayom1/Veyrost/commit/2e6944c4de87401929adfeca078c8cde8f8ec58c) adds blank-configuration fallback regressions. [Matter Engine checks 46852212077](https://github.com/Khayom1/Veyrost/actions/runs/46852212077) passed all 43 Deno tests.
- **Next action:** deploy both updated Supabase Edge Functions through the protected production release workflow; remote production behavior is not yet verified.

## Run history

### Run 1 — initial baseline (superseded by run 2)

- **Status:** initial registration only; no completed audit or implementation was claimed.
- **Mode:** BUG FIXES only.
- **Starting main HEAD:** `5df7f79b8ba461e43e5f7bb83d07110befb8b3ce`.
- **Open PRs discovered:** PR #11 (draft, base main); full diff/review/check audit was not completed by this initial registration.
- **Known unverified areas:** physical Android/iOS hardware; browser engines were not available in that GitHub-only inspection; production Supabase Edge Function runtime may differ from source until deployment is verified.
- **Next action at registration:** inspect PR #11 and current source; record only reproducible defects with exact environment, reproduction, expected/actual behavior, severity, root cause, test and next action.

### Run 2 — VEYROST Bug Hunter

- **Status:** in_progress.
- **Mode:** BUG FIXES only.
- **Run/session ID:** unknown.
- **Start time (UTC):** 2026-12-02T09:25:18.636Z.
- **Starting main HEAD:** `fc7ca357ddabcf1d877d9ff8821aa4fd7abd4f9f`.
- **Current main HEAD at this ledger update:** `2e6944c4de87401929adfeca078c8cde8f8ec58c`.
- **Open PRs:** none found at start or final audit.
- **Ownership boundary:** Supabase auth/proxy implementation and their Deno tests only; Global Growth's SEO/content files and Mobile Interface Repair's mobile/Spatial Lab files were excluded.
- **Confirmed and fixed:** PROXY-001 and CORS-001; both are regression-tested in the final Matter Engine workflow.
- **New confirmed defect:** AUTH-001; source fix and tests pending.
- **Implementation commits so far:** `ec9a3eb68caa3e917bddb190845884fa35c23d13`, `8808ac3dfdac41712dae9e85f02dcc61f4d1867c`, `525e904ca17e3c7f9ac28e285b16c34ab27376e5`, `2e6944c4de87401929adfeca078c8cde8f8ec58c`.
- **Validation:** [Matter Engine checks 46852212077](https://github.com/Khayom1/Veyrost/actions/runs/46852212077) passed 70 Node tests and 43 Deno tests (20 proxy, 12 auth, 5 bounded-body, 6 rate-limit). [Site validation 46852212155](https://github.com/Khayom1/Veyrost/actions/runs/46852212155) passed 417/417 Node tests and the workflow, syntax, link, SEO and sitemap checks. [Deployment smoke 46852212208](https://github.com/Khayom1/Veyrost/actions/runs/46852212208) passed 26/26 checks and verified 12 public routes, 23 public and 1 private inventory records, 19 sitemap locations and 17 published HTML pages. [GitHub Pages deployment 46852209581](https://github.com/Khayom1/Veyrost/actions/runs/46852209581) was queued at the time of this ledger update.
- **Earlier failed check and correction:** Matter Engine run [46851035825](https://github.com/Khayom1/Veyrost/actions/runs/46851035825) had 38 passed / 1 failed because the new nested-Jina regression expected the wrong error code. The implementation correctly returned `jina_target_not_allowed`; test expectation corrected in `525e904...`; final Matter run passed.
- **Remote deployment:** Supabase Edge Functions have not been deployed; production environment approval and `SUPABASE_ACCESS_TOKEN` were not verified. Source-level Deno CI is not production runtime acceptance.
- **Next action:** fix AUTH-001, add success/HTTP-failure/network-failure regression tests, rerun Matter Engine and site validation, then perform a protected remote Supabase deployment when credentials/approval are configured.
