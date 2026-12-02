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

No confirmed source defect remains in the audited Supabase auth/proxy/browser-backend-client scope at Run 3 completion. Remote Supabase deployment is still unverified because the protected production environment and access token have not been verified; this is an external deployment blocker, not a confirmed source-code defect.

## Resolved defect entries

### AUTH-001 — REGRESSION-TESTED — sign-out hid failed server-side session revocation

- **Affected route/component/file:** `POST /functions/v1/veyrost-auth`, action `sign_out`; `supabase/functions/veyrost-auth/auth-core.ts`; browser client `assets/veyrost-backend.js`.
- **Environment:** Supabase Edge Function (Deno) and browser backend client. No physical device required for the server response path.
- **Exact reproduction before fix:** send a valid `sign_out` request with an access token while the Supabase logout endpoint returns HTTP 503 or the upstream fetch rejects.
- **Expected:** report server-side revocation failure with a safe generic 502 while keeping the local browser session cleared.
- **Actual before fix:** the handler ignored the upstream HTTP status, swallowed network exceptions and returned `{ok:true}`.
- **Severity:** medium session-integrity defect; callers could not distinguish remote revocation failure from success.
- **Root cause:** upstream response status was not checked and network exceptions were silently swallowed.
- **Fix commit/test:** [adadd88723e736d667164f171751c992f655d114](https://github.com/Khayom1/Veyrost/commit/adadd88723e736d667164f171751c992f655d114) checks HTTP and network failures. [a24f9a07e1e973c4fc0ad7c786ff5ec2f72cccdf](https://github.com/Khayom1/Veyrost/commit/a24f9a07e1e973c4fc0ad7c786ff5ec2f72cccdf) adds the browser regression proving local state remains cleared. [Matter Engine 46852672502](https://github.com/Khayom1/Veyrost/actions/runs/46852672502) and [site validation 46857063836](https://github.com/Khayom1/Veyrost/actions/runs/46857063836) passed.
- **Next action:** verify after protected production deployment; remote behavior remains unverified.

### AUTH-002 — REGRESSION-TESTED — already-invalid Supabase sessions were reported as failed logout

- **Affected route/component/file:** `POST /functions/v1/veyrost-auth`, action `sign_out`; `supabase/functions/veyrost-auth/auth-core.ts`.
- **Environment:** Supabase Auth global sign-out endpoint; invalid, expired or already-revoked access token.
- **Exact reproduction before fix:** the upstream logout endpoint returns HTTP 401, 403 or 404 for a token that is already invalid/revoked.
- **Expected:** treat these statuses as an already-completed global sign-out, consistent with the Supabase JavaScript sign-out contract; only unexpected failures should be surfaced. Do not follow unexpected 3xx redirects.
- **Actual before fix:** every non-2xx response became `auth_sign_out_failed` 502; default fetch redirect behavior could follow an unexpected redirect and obscure the original status.
- **Severity:** low-to-medium auth reliability defect; users could see a logout error despite there being no remaining valid server session.
- **Root cause:** status handling did not implement the documented idempotent global sign-out behavior and did not use manual redirect handling.
- **Fix commit/test:** [41cb9b7c4eaa5e90d7940b8ba286328e79167945](https://github.com/Khayom1/Veyrost/commit/41cb9b7c4eaa5e90d7940b8ba286328e79167945) treats 401/403/404 as successful and sets `redirect:"manual"`. [d200b97277b7ac36a3d19c6bbabca7c4d0be59c8](https://github.com/Khayom1/Veyrost/commit/d200b97277b7ac36a3d19c6bbabca7c4d0be59c8) tests all three statuses and rejects an unexpected 302. [Matter Engine 46857063788](https://github.com/Khayom1/Veyrost/actions/runs/46857063788) passed 49 Deno tests. Supabase documents the 401/403/404 global sign-out behavior in its [JavaScript signOut reference](https://supabase.com/docs/reference/javascript/auth-signout).
- **Next action:** verify with the deployed Supabase Auth endpoint after the protected release.

### AUTH-003 — REGRESSION-TESTED — sign-out skipped remote revocation when a concurrent refresh failed

- **Affected route/component/file:** browser session state machine in `assets/veyrost-backend.js`; `tests/veyrost-backend-client.test.cjs`.
- **Environment:** browser backend client when an access token is near expiry and a refresh request is in flight.
- **Exact reproduction before fix:** sign in; advance the test clock until refresh is required; hold the refresh promise; call `signOut()`; make refresh fail or start a newer sign-in before releasing the promise.
- **Expected:** attempt to revoke the original session that initiated sign-out, report any remote revocation failure, and never clear a newer account session.
- **Actual before fix:** `ensureSession()` cleared the local session and incremented `sessionEpoch`; `signOut()` then returned early on the epoch mismatch without attempting server-side revocation, allowing the UI to report success while the old refresh-token session might remain valid.
- **Severity:** medium session-integrity/race defect.
- **Root cause:** `signOut()` did not retain the original session snapshot across its wait for the refresh promise.
- **Fix commit/test:** [04522579223b2d4c4a62aaab556c8898092364dd](https://github.com/Khayom1/Veyrost/commit/04522579223b2d4c4a62aaab556c8898092364dd) retains and revokes the initiating session without mutating a newer one. [fe645d6d3367c978f7545d62e1a726bc0d23a18d](https://github.com/Khayom1/Veyrost/commit/fe645d6d3367c978f7545d62e1a726bc0d23a18d) covers failed-refresh and account-switch races. [7591a25120b7bd93da34f390c27e6c10949660e3](https://github.com/Khayom1/Veyrost/commit/7591a25120b7bd93da34f390c27e6c10949660e3) adds the remote-failure propagation regression. [Site validation 46857063836](https://github.com/Khayom1/Veyrost/actions/runs/46857063836) passed 437/437 Node tests.
- **Next action:** no source action outstanding; verify against the deployed auth function.

### AUTH-004 — REGRESSION-TESTED — incomplete successful refresh response reused an expired access token

- **Affected route/component/file:** `POST /functions/v1/veyrost-auth`, actions `sign_in` and `refresh`; `supabase/functions/veyrost-auth/auth-core.ts`; `assets/veyrost-backend.js`.
- **Environment:** Deno auth handler and browser client when the upstream Auth endpoint returns HTTP 200 with a malformed/incomplete JSON session.
- **Exact reproduction before fix:** establish an expired browser session with an access and refresh token; make the upstream refresh endpoint return HTTP 200 with a JSON object but no access token or refresh token; request a proxied resource.
- **Expected:** only sign-up may report `needs_email_confirmation`; sign-in and refresh must return a safe error when a complete token pair is absent. The client must clear the stale session and must not send the old expired token to the proxy.
- **Actual before fix:** the auth handler labelled every action without an access token as email-confirmation success; the browser refresh path accepted the response, kept the old session and returned its expired access token.
- **Severity:** medium auth correctness/session-state defect.
- **Root cause:** `needs_email_confirmation` was derived solely from missing `access_token` without checking the action; the client did not validate the resolved refresh payload.
- **Fix commit/test:** [7fb6bb46a61dada495728663149c0503624dd9e6](https://github.com/Khayom1/Veyrost/commit/7fb6bb46a61dada495728663149c0503624dd9e6) requires a complete token pair for sign-in/refresh and limits email-confirmation responses to sign-up. [7591a25120b7bd93da34f390c27e6c10949660e3](https://github.com/Khayom1/Veyrost/commit/7591a25120b7bd93da34f390c27e6c10949660e3) makes the client fail closed and adds a no-proxy-call regression. [b8e3228a169c5a22effaa71200b819221e8d7c06](https://github.com/Khayom1/Veyrost/commit/b8e3228a169c5a22effaa71200b819221e8d7c06) corrects six successful Deno fixtures to include the required refresh token. [Matter Engine 46857063788](https://github.com/Khayom1/Veyrost/actions/runs/46857063788) passed 70 Node and 49 Deno tests; [site validation 46857063836](https://github.com/Khayom1/Veyrost/actions/runs/46857063836) passed 437/437 Node tests.
- **Next action:** verify with the deployed Supabase auth function.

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

- **Status:** completed and superseded by Run 3.
- **Mode:** BUG FIXES only.
- **Run/session ID:** unknown; start time 2026-12-02T09:25:18.636Z.
- **Starting main HEAD:** `fc7ca357ddabcf1d877d9ff8821aa4fd7abd4f9f`.
- **Final implementation state:** `adadd88723e736d667164f171751c992f655d114` plus browser integration regression `a24f9a07e1e973c4fc0ad7c786ff5ec2f72cccdf`; later current main is `b8e3228a169c5a22effaa71200b819221e8d7c06`.
- **Completed defects:** PROXY-001, CORS-001 and AUTH-001. Details and regression evidence are recorded above.
- **Implementation/test commits:** `ec9a3eb68caa3e917bddb190845884fa35c23d13`, `8808ac3dfdac41712dae9e85f02dcc61f4d1867c`, `525e904ca17e3c7f9ac28e285b16c34ab27376e5`, `2e6944c4de87401929adfeca078c8cde8f8ec58c`, `adadd88723e736d667164f171751c992f655d114`, `a24f9a07e1e973c4fc0ad7c786ff5ec2f72cccdf`.
- **Validation:** Matter Engine [46852672502](https://github.com/Khayom1/Veyrost/actions/runs/46852672502) passed 70 Node and 46 Deno tests. Site validation [46855057130](https://github.com/Khayom1/Veyrost/actions/runs/46855057130) passed 433/433 Node tests. Deployment smoke [46855057237](https://github.com/Khayom1/Veyrost/actions/runs/46855057237) passed 26/26; Pages [46855055173](https://github.com/Khayom1/Veyrost/actions/runs/46855055173) succeeded.
- **PR audit:** PR #11 remains open as useful-but-blocked/stale; no merge.
- **External blocker:** Supabase Edge Functions were not remotely deployed because production environment reviewer configuration and `SUPABASE_ACCESS_TOKEN` availability were not verified.
- **Next action:** Run 3 continued the auth/proxy audit and found/fixed AUTH-002, AUTH-003 and AUTH-004.


### Run 3 — VEYROST Bug Hunter

- **Status:** completed.
- **Mode:** BUG FIXES only.
- **Run/session ID:** unknown.
- **Start time (UTC):** 2026-12-02T09:54:44Z.
- **Starting main HEAD:** `3f0f66a5427c7d8a007fa2a7b6b6d9f03b91f8fc`.
- **Implementation HEAD before final handoff documents:** `b8e3228a169c5a22effaa71200b819221e8d7c06`.
- **Completed defects:** AUTH-002, AUTH-003 and AUTH-004. AUTH-001, PROXY-001 and CORS-001 were revalidated from the preceding run. All four AUTH entries are now REGRESSION-TESTED.
- **Project implementation/test commits:** `41cb9b7c4eaa5e90d7940b8ba286328e79167945`, `d200b97277b7ac36a3d19c6bbabca7c4d0be59c8`, `1552aa9109ed7d98ec727c4117f8fa0d98d08e2d`, `04522579223b2d4c4a62aaab556c8898092364dd`, `fe645d6d3367c978f7545d62e1a726bc0d23a18d`, `7fb6bb46a61dada495728663149c0503624dd9e6`, `7591a25120b7bd93da34f390c27e6c10949660e3`, `b8e3228a169c5a22effaa71200b819221e8d7c06`.
- **Coordination commits:** `2b5ce8ca62693355373c821255529fc349726884`, `660b53e5829b71bcf0ef77ecb9a93a9a07a6d2e5`, `683017aa6a24d4c2e3cd01d0482989ce7d527dd4`.
- **Validation:** Matter Engine [46857063788](https://github.com/Khayom1/Veyrost/actions/runs/46857063788) passed 70 Node and 49 Deno tests. Site validation [46857063836](https://github.com/Khayom1/Veyrost/actions/runs/46857063836) passed 437/437 Node tests, 174 local references, 19 sitemap pages, 10 localized pages and 8/8 BlogPosting entries. Deployment smoke [46857063994](https://github.com/Khayom1/Veyrost/actions/runs/46857063994) passed 26/26 and verified 12 public routes, 23 public and 1 private inventory records, 19 sitemap locations and 17 published HTML pages. Pages deployment [46857063027](https://github.com/Khayom1/Veyrost/actions/runs/46857063027) succeeded.
- **Failed run and correction:** Matter Engine [46856898720](https://github.com/Khayom1/Veyrost/actions/runs/46856898720) initially failed 3 auth rate-limit tests because six successful mock sign-in responses omitted the refresh token now required for a valid session. The fixtures were corrected in `b8e3228a169c5a22effaa71200b819221e8d7c06`; final Matter Engine run passed 49/49 Deno tests. No production-code rollback was required.
- **PR audit:** PR #11 remains open, draft, 67 commits ahead / 986 behind, 21 files, diverged, no reviews or review threads, no current head status checks, mergeable=false. It overlaps Spatial Lab/Matter/service-crew ownership and remains useful-but-blocked/stale; not merged or closed.
- **Live verification:** homepage and `/spatial.html` opened successfully after the Pages deployment. Deployment smoke verified 12 public routes. The web page reader could not inspect the advanced workspace page or JavaScript asset source directly; no interactive browser session or physical device test was performed.
- **External deployment blocker:** Supabase Edge Functions remain source-tested but not remotely deployed; protected production environment reviewers and `SUPABASE_ACCESS_TOKEN` are unverified.
- **Remaining confirmed defects in audited scope:** none. **Unverified:** remote Supabase production runtime, interactive browser behavior, and physical Android/iOS device acceptance.
- **Next action:** perform the protected Supabase deployment and post-deployment sign-in, refresh, sign-out and proxy smoke tests once production environment access is configured; continue independent defect discovery in non-owned subsystems.


## Run 4 — 2026-12-02

### AUTH-005 — overlong email is silently truncated before authentication

- **Status:** REGRESSION-TESTED
- **Severity:** Medium
- **Affected route/component/file:** `veyrost-auth`; `supabase/functions/veyrost-auth/auth-core.ts`.
- **Environment:** Deno 2 Edge Function regression test; POST `sign_in` with a 256-character email value.
- **Reproduction:** Submit `email = "a@" + "b".repeat(250) + ".com"` with a valid-length password. Before the fix, the handler trimmed and sliced the input to 254 characters before validation, producing a different address that still passed its permissive email regex and was forwarded upstream.
- **Expected:** Reject an address longer than 254 characters with `400 invalid_email`; do not call Supabase and do not mutate user input.
- **Actual before fix:** The input was silently truncated and the changed address could be sent to Supabase.
- **Root cause:** `email.trim().slice(0,254)` changed the submitted identity before validation.
- **Fix:** `08de29c59a543d8c612955e7801e3473920773fe` removes truncation and checks the trimmed address length before upstream access.
- **Regression proof:** `Deno.test("rejects an overlong email instead of silently truncating it before upstream auth")`; final Matter Engine run [46860669435](https://github.com/Khayom1/Veyrost/actions/runs/46860669435) passed the complete Deno suite.
- **Next action:** None; retain the regression test.

### AUTH-006 — superseded authentication responses leak stale success/session state

- **Status:** REGRESSION-TESTED
- **Severity:** High
- **Affected route/component/file:** Browser auth client `assets/veyrost-backend.js`; auth gateway `supabase/functions/veyrost-auth/auth-core.ts`.
- **Environment:** Node 22 browser-client harness with delayed sign-in and refresh responses; Deno 2 auth gateway tests.
- **Reproduction:** Start sign-in A and hold its response; complete sign-in B; then release A. Before the fix, the epoch check prevented A from replacing the in-memory session but `authRequest` still returned A's successful token payload to its caller. The same stale-response path existed for refresh.
- **Expected:** A response whose request epoch has been superseded must reject instead of returning stale success. If it contains a newly issued session, revoke only that local session and preserve the currently active account.
- **Actual before fix:** Stale sign-in/refresh data could be returned even though it was not adopted by the active client session; the server-issued session was not cleaned up.
- **Root cause:** The epoch comparison guarded only assignment to `session`, not the return value or server-side session lifecycle.
- **Fix:** `95e6a73cf4c10c357397c03b19f81de428ff1f16` rejects stale epoch responses, performs local-scope cleanup for any returned access token, and validates the supported `global`/`local` sign-out scope in the auth gateway. The default sign-out scope remains global.
- **Regression proof:** Node tests cover delayed sign-in and delayed refresh, assert local revocation and preservation of the newer session; Deno tests cover local-scope URL construction and rejection of unsupported scopes. Final Matter Engine run [46860669435](https://github.com/Khayom1/Veyrost/actions/runs/46860669435) passed 14/14 browser-client tests and 54/54 Deno tests.
- **Next action:** None for the reproduced paths; verify remote Supabase behavior after the external production deployment is authorized.

### PROXY-002 — upstream timeout ends when response headers arrive, not when streaming ends

- **Status:** REGRESSION-TESTED
- **Severity:** Medium
- **Affected route/component/file:** `veyrost-proxy`; `supabase/functions/veyrost-proxy/proxy-core.ts`.
- **Environment:** Deno 2 Edge Function test with a fake DeepSeek SSE upstream that returns headers immediately and leaves its body stream pending.
- **Reproduction:** Send an allowed DeepSeek POST whose upstream responds with `text/event-stream` headers but does not finish its body. Before the fix, the handler returned the upstream `Response` and its `finally` block immediately cleared the 60-second abort timer, allowing a stalled stream to remain open indefinitely.
- **Expected:** Keep the request deadline active through the streamed body; clear it only on EOF, stream error or downstream cancellation. Downstream cancellation must abort/cancel the upstream.
- **Actual before fix:** Only connection/header wait was bounded; the streamed body had no effective timeout or explicit cancellation propagation.
- **Root cause:** `finally { clearTimeout(timer) }` ran as soon as `fetchImpl` returned headers, before the response body was consumed.
- **Fix:** `7a0d2a0142d7040a0231c678d7f6831bc6c4ef8b` wraps the upstream body with a backpressure-preserving reader stream, retains the timer until stream completion, and aborts/cancels upstream when the client disconnects.
- **Regression proof:** Tests cover a pending SSE body being aborted at a short injected timeout and downstream cancellation propagating upstream. Final Matter Engine run [46860669435](https://github.com/Khayom1/Veyrost/actions/runs/46860669435) passed 54/54 Deno tests.
- **Next action:** None for the tested stream lifecycle; monitor production provider behavior after remote Edge Function deployment.

### SEO-001 — fourteen required localized pages are absent from the sitemap

- **Status:** BLOCKED (confirmed; active owner is VEYROST Global Growth)
- **Severity:** High
- **Affected route/component/file:** `sitemap.xml`, `scripts/seo-integrity.mjs`, `/person.html`, `/person-ru.html`, and localized Lab Note routes.
- **Environment:** GitHub Actions Ubuntu / Node 22; `main`; site-validation workflow.
- **Reproduction:** Run `node scripts/seo-integrity.mjs` or inspect site-validation runs [46860026713](https://github.com/Khayom1/Veyrost/actions/runs/46860026713), [46860305170](https://github.com/Khayom1/Veyrost/actions/runs/46860305170), and [46860669678](https://github.com/Khayom1/Veyrost/actions/runs/46860669678).
- **Expected:** Every required published locale page is represented in the sitemap and its alternate-language set agrees with the page's HTML hreflang set.
- **Actual:** The validator reports 14 `required_locale_page_missing` errors across 23 sitemap pages:
  - `/person.html`
  - `/person-ru.html`
  - `/posts/cepochka-protivorechiy-prompt-tehnika-ru.html`
  - `/posts/chain-of-contradiction-prompt-technique-en.html`
  - `/posts/chain-of-contradiction-prompt-technique-tg.html`
  - `/posts/counterfactual-adversarial-self-critique-prompt-en.html`
  - `/posts/counterfactual-adversarial-self-critique-prompt-tg.html`
  - `/posts/devils-advocate-prompt-ai-self-critique-en.html`
  - `/posts/devils-advocate-prompt-ai-self-critique-tg.html`
  - `/posts/kontrfakticheskaya-sostyazatelnaya-samokritika-pro-ru.html`
  - `/posts/prompt-advokat-dyavola-samokritika-ii-ru.html`
  - `/posts/three-phase-verification-prompt-en.html`
  - `/posts/three-phase-verification-prompt-tg.html`
  - `/posts/trehfaznaya-verifikaciya-prompt-ru.html`
- **Root cause:** The current sitemap omits localized routes that the active SEO integrity contract still requires. The precise decision—add the published routes or revise the requirement only if those pages are intentionally excluded—belongs to the active SEO owner.
- **Ownership/blocker:** VEYROST Global Growth run 3 is still recorded `in_progress` and owns `sitemap.xml`, `scripts/seo-integrity.mjs`, and the Lab Note localization group. Bug Hunter did not edit those owned files.
- **Next action:** Global Growth must reconcile the required locale-page inventory with sitemap locations and reciprocal hreflang sets; Bug Hunter must rerun the exact validator and close this entry only after the site-validation workflow passes.


### DEPLOY-001 — live Research page may be serving stale content after Pages deployment

- **Status:** SUSPECTED
- **Severity:** Medium
- **Affected route/component/file:** `/research.html`; source `research.html`; GitHub Pages/CDN propagation.
- **Environment:** Public web reader at `https://veyrost.is-a.dev/research.html` after Pages deployment [46860923915](https://github.com/Khayom1/Veyrost/actions/runs/46860923915) for main `0e3406786c402991eeb289a8949f72f89d0cb6dd`.
- **Reproduction/evidence:** The current main source `research.html` states that each Lab Note is available in English, Russian and Tajik and includes a `READ TAJIK` link for all four notes. The live page reader still returned the older English/Russian-only copy and links. The homepage and Spatial Lab returned current content; deployment smoke returned HTTP 200 for `/research.html`.
- **Expected:** The live Research page body matches the committed main source and exposes the three locale links.
- **Actual:** The web reader showed older two-language content despite a successful Pages deployment and a successful HTTP 200 smoke check.
- **Root cause:** Unknown. A stale crawler/CDN response is possible; the available web reader is not a raw HTTP client and this is not yet confirmed as a user-visible deployment defect.
- **Next action:** Verify the raw uncached HTTP response and cache headers from an external runner/browser after deployment; compare the served body with the main blob. Do not change cache/version strings until stale propagation is confirmed. Revalidate after VEYROST Global Growth finishes its active Research/localization work.
