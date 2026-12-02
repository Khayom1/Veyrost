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

Current confirmed outstanding findings on main (source state last validated at 968214126bb4722408bf224b1c63b48c9ff65268; subsequent commits are documentation-only):

- **I18N-009 — BLOCKED / critical:** `assets/veyrost-i18n.js` was replaced with a 55-byte placeholder comment, removing the named `dictionaries` export and all EN/RU/TJ locale data. Site Validation and AURA regressions cascade across the repository. Deep Builder Run 20 actively owns this file.
- **I18N-008 — BLOCKED:** the homepage Open-Source Help section (05) still has no RU/TJ dictionary entries. The recent test-only change added expected keys but did not add translations; after I18N-009 is restored, revalidate this separately.
- **I18N-007 — BLOCKED / regressed:** the prior Principles translations from commit `397f889` were present in the last known-good dictionary, but the later placeholder overwrite removed the entire dictionary.
- **SMOKE-003 — BLOCKED:** the 3D deployment verifier requires transcript markup, but the existing `/3d/` mock-route fixture omits it. The actual `3d/index.html` contains the required panel; this is a test-fixture mismatch owned by Deep Builder Run 22.

Regression-tested/closed in Run 10: PHYS-007 (extreme-mass depth collision), FEED-001 (valid Atom UTC timestamps), DOC-001 (PROJECT-STATUS placeholder overwrite restored) and SEO-002 (Request Help locale routes in sitemap/smoke).

External acceptance still unverified: Supabase production Edge Function deployment, real-browser interaction, responsive viewport matrix and physical Android/iOS camera/gesture acceptance.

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



## Run 7 — 2026-12-02

### I18N-003 — REGRESSION-TESTED — Company Engineering Principles RU/TJ dictionary values added

- **Status:** BLOCKED (confirmed source defect; owner conflict).
- **Severity:** Medium; users switching to Russian or Tajik receive English-only section copy.
- **Affected route/component/file:** `/company.html`, section 04; `assets/veyrost-i18n.js`.
- **Environment:** Main source at `17c304f1672e486ab07308159ccf03058dea2466`; EN/RU/TJ static site. No browser language-switch interaction was executed.
- **Exact reproduction:** Open `company.html`, inspect `04 / ENGINEERING PRINCIPLES`, and compare its 15 visible text strings against `dictionaries.ru` and `dictionaries.tj`. None has a RU or TJ value.
- **Expected:** The kicker, heading, introductory paragraph, six card headings and six card descriptions change to the selected locale.
- **Actual:** All 15 section strings remain English because no RU/TJ values or translated markup are present.
- **Root cause:** Static section markup was added without shared dictionary entries or localization bindings.
- **Fix commit/test:** Not fixed. The shared i18n test is currently syntax-invalid (I18N-004), preventing automated detection. No fix commit exists.
- **Next action:** Deep Builder run 20 (dictionary owner) and the unregistered Site Expander (recent `company.html` owner) must coordinate the translations and add a regression assertion. The Project Comparison module's three `compareCopy` labels were inspected separately and are present in both RU/TJ in `assets/veyrost-site.js`; they are not included in this 15-string count.

- **Run 8 revalidation:** Deep Builder commit [1145c0dd](https://github.com/Khayom1/Veyrost/commit/1145c0dd5e3df023c69656befab75f4068133cc2) adds the missing Company strings to the shared RU/TJ dictionary. The page still contains the Engineering Principles section, and the full i18n/site suite passed in [Site Validation 46903071106](https://github.com/Khayom1/Veyrost/actions/runs/46903071106).

### I18N-004 — REGRESSION-TESTED — shared i18n test parser repaired

- **Status:** BLOCKED (confirmed CI/test defect).
- **Severity:** High for localization validation reliability.
- **Affected route/component/file:** `tests/i18n.test.cjs:94`.
- **Environment:** GitHub Actions Ubuntu / Node.js 22.23.5.
- **Exact reproduction:** Run the Node test suite. Node fails to parse the regex literal `/assets\\/veyrost-site\\.js/` and reports `SyntaxError: Invalid regular expression flags`.
- **Expected:** The test module loads and checks the shared locale runtime, page controls and persistence.
- **Actual:** The test process exits before any assertion in this file runs.
- **Root cause:** The slash delimiter and dot were double-escaped in a regex literal; the escaped backslash causes the slash to terminate the regex.
- **Fix commit/test:** Not fixed. Confirmed in [Site Validation 46895501139](https://github.com/Khayom1/Veyrost/actions/runs/46895501139) and [AURA checks 46894172171](https://github.com/Khayom1/Veyrost/actions/runs/46894172171).
- **Next action:** Global Growth run 6, which last modified this shared i18n test during Research work, must replace the regex with correct escaping or a string/includes assertion and rerun the suite.

- **Run 8 revalidation:** Growth commit [a539fe59](https://github.com/Khayom1/Veyrost/commit/a539fe59c55fd983b9ee597b94acf332438d777a) repairs the syntax-invalid regex. The test file now loads and the full 505-test Site Validation suite passed on 1145c0dd.

### I18N-005 — REGRESSION-TESTED — Research localization test key corrected

- **Status:** BLOCKED (confirmed test-contract defect; translated page copy itself is present).
- **Severity:** Low-to-medium CI reliability defect.
- **Affected route/component/file:** `research-ru.html`, `research-tg.html`, `assets/veyrost-i18n.js`, `tests/research-localization.test.mjs:56,72`.
- **Environment:** GitHub Actions Ubuntu / Node 22; RU/TJ Research routes.
- **Exact reproduction:** Run Site Validation. The test requests the dictionary key `Research at VEYROST is tied to concrete repositories and experiments.`, while the actual dictionary key includes the following sentence as part of the same full string. The lookup returns undefined.
- **Expected:** The test key exactly matches the maintained source string or the source is deliberately split into matching entries; RU/TJ pages remain translated.
- **Actual:** The test reports a missing RU dictionary value although the localized HTML contains translated copy.
- **Root cause:** The test's English source key is truncated relative to the dictionary.
- **Fix commit/test:** Not fixed. Reproduced in [Site Validation 46895501139](https://github.com/Khayom1/Veyrost/actions/runs/46895501139), test 159.
- **Next action:** Global Growth run 6 must align the exact source key and rerun Research localization tests.

- **Run 8 revalidation:** Growth commit [200b9298](https://github.com/Khayom1/Veyrost/commit/200b9298ef6f43032d7444048e5dfef86aa8d806) aligns the Research test with the actual localized key. The current 505/505 Site Validation run includes the Research localization test.

### SMOKE-001 — REGRESSION-TESTED — projects stylesheet cache contract synchronized

- **Status:** REGRESSION-TESTED
- **Severity:** Medium; smoke validator cannot accept the current projects stylesheet reference.
- **Affected route/component/file:** `/projects.html`; `projects.html`; `scripts/deployment-smoke.mjs:40,80`; `tests/site-data.test.mjs:281`.
- **Environment:** GitHub Actions Ubuntu; source main and deployed public route.
- **Exact reproduction:** Current `projects.html` references `assets/veyrost-corporate.css?v=20261202-project-compare1`; the validator expects `?v=20261202-mobilefix1`. Run [deployment smoke 46894626388](https://github.com/Khayom1/Veyrost/actions/runs/46894626388); after 20 attempts it fails on the missing `mobilefix1` marker.
- **Expected:** The smoke/test contract checks the current route-specific asset key.
- **Actual:** The current projects page cannot satisfy the stale hard-coded marker; the smoke job fails.
- **Root cause:** The project page's stylesheet cache key changed for the comparison work but the smoke and site-data assertions were not synchronized.
- **Fix commit/test:** Not fixed. The failure is confirmed in [Smoke 46894626388](https://github.com/Khayom1/Veyrost/actions/runs/46894626388) and [Site Validation 46895501139](https://github.com/Khayom1/Veyrost/actions/runs/46895501139), test 198.
- **Next action:** Global Growth run 6 and Deep Builder run 20 must align the page and verifier; do not revert cache strings without checking deployment.

- **Run 8 revalidation:** Growth commits [200b9298](https://github.com/Khayom1/Veyrost/commit/200b9298ef6f43032d7444048e5dfef86aa8d806), [16cd17ee](https://github.com/Khayom1/Veyrost/commit/16cd17eeeeb1f0a25c453f2e2ce5b90f57eaddf7) and [c90c1640](https://github.com/Khayom1/Veyrost/commit/c90c164064c590c6ba9d49a55e6ae6f883c4c228) align deployment-smoke cache expectations; Deep Builder commit [1145c0dd](https://github.com/Khayom1/Veyrost/commit/1145c0dd5e3df023c69656befab75f4068133cc2) updates the remaining site-data fixture. Current deployment smoke and 505/505 Site Validation both pass.
- **Run 9 exact-main revalidation:** [Site Validation 46914588703](https://github.com/Khayom1/Veyrost/actions/runs/46914588703) confirms this route/cache contract; assertions 217 (stylesheet) and 218 (shared script) both pass. The complete workflow has one unrelated failure, I18N-007. [Deployment smoke 46914588337](https://github.com/Khayom1/Veyrost/actions/runs/46914588337) passes the projects route with HTTP 200 and 20 assertions, plus all 19 public routes.

### SMOKE-002 — REGRESSION-TESTED — projects shared-script cache contract synchronized

- **Status:** REGRESSION-TESTED
- **Severity:** Medium.
- **Affected route/component/file:** `/projects.html`; `projects.html`; `scripts/deployment-smoke.mjs:41,83`; `tests/site-data.test.mjs:290`.
- **Environment:** GitHub Actions Ubuntu / Node 22.
- **Exact reproduction:** Current `projects.html` references `assets/veyrost-site.js?v=20261202-project-compare1`; the test still expects `?v=20261202-status-i18n1`. Run Site Validation; test 199 fails.
- **Expected:** The test verifies the actual current shared-script reference.
- **Actual:** The stale `status-i18n1` assertion does not match the page's `project-compare1` query.
- **Root cause:** Cache key changed in the projects page without updating the site-data test contract.
- **Fix commit/test:** Not fixed. [Site Validation 46895501139](https://github.com/Khayom1/Veyrost/actions/runs/46895501139), test 199.
- **Next action:** Deep Builder run 20 and Global Growth run 6 should reconcile the route and verifier together.

- **Run 8 revalidation:** The route-specific shared-script cache contract is now synchronized by Deep Builder commit [1145c0dd](https://github.com/Khayom1/Veyrost/commit/1145c0dd5e3df023c69656befab75f4068133cc2); [Site Validation 46903071106](https://github.com/Khayom1/Veyrost/actions/runs/46903071106) passes 505/505 and [deployment smoke 46903070804](https://github.com/Khayom1/Veyrost/actions/runs/46903070804) passes.
- **Run 9 exact-main revalidation:** [Site Validation 46914588703](https://github.com/Khayom1/Veyrost/actions/runs/46914588703) confirms this route/cache contract; assertions 217 (stylesheet) and 218 (shared script) both pass. The complete workflow has one unrelated failure, I18N-007. [Deployment smoke 46914588337](https://github.com/Khayom1/Veyrost/actions/runs/46914588337) passes the projects route with HTTP 200 and 20 assertions, plus all 19 public routes.

### HELP-001 — REGRESSION-TESTED — public Request Help routes localized in EN/RU/TJ

- **Status:** REGRESSION-TESTED
- **Severity:** Medium.
- **Affected route/component/file:** `/request-help.html`; root `request-help.html`.
- **Environment:** Public static route in an EN/RU/TJ site. Web reader could not open the route; no interactive browser acceptance.
- **Exact reproduction:** Inspect the page source: it declares `<html lang="en">`, contains English-only copy and has no language switch or RU/TJ counterpart.
- **Expected:** The public route provides the site's supported language controls or a clear localized route strategy.
- **Actual:** The page is English-only and has no locale navigation.
- **Root cause:** The standalone page was created outside the shared localization runtime.
- **Fix commit/test:** Not fixed. Introduced in [`bb7370bc5f4ef492861735dca8ded80ff87e2b7d`](https://github.com/Khayom1/Veyrost/commit/bb7370bc5f4ef492861735dca8ded80ff87e2b7d); Community Help Agent registration/ownership payload is unavailable.
- **Next action:** Community Help Agent must re-register and localize the route before it is considered complete.

- **Run 8 revalidation:** Deep Builder commit [875f178](https://github.com/Khayom1/Veyrost/commit/875f17840a55e8a6859a717051c492b453e64cc4) adds EN/RU/TJ pages, canonical/hreflang metadata and a locale-aware Contact CTA. Commit [642dfec](https://github.com/Khayom1/Veyrost/commit/642dfec10952d6d0531618e77633ffbfce712d6c) repairs the new regression test; [Site Validation 46903071106](https://github.com/Khayom1/Veyrost/actions/runs/46903071106) passes 505/505. Direct live HTTP/browser acceptance of the three routes remains unverified.

- **Pages artifact revalidation:** The `github-pages` artifact from [Pages deployment 46903889861](https://github.com/Khayom1/Veyrost/actions/runs/46903889861), artifact ID `15618070638`, contains `request-help.html`, `request-help-ru.html` and `request-help-tg.html`. Direct URL opening in the web reader still returns an accessibility limitation, not a confirmed 404; no physical browser request was available.
- **Run 9 live HTTP revalidation:** [Deployment smoke 46914588337](https://github.com/Khayom1/Veyrost/actions/runs/46914588337) verifies /request-help.html, /request-help-ru.html and /request-help-tg.html each return HTTP 200 and pass 24 route assertions with four first-party assets. Web-reader direct opens remain unavailable; this is HTTP smoke evidence, not browser interaction acceptance.

### HELP-002 — WONT-FIX — Contact now provides a localized Request Help entry point

- **Status:** WONT-FIX
- **Severity:** Low-to-medium discoverability issue if the page is intended as a public landing page.
- **Affected route/component/file:** `/request-help.html`, `index.html`, `sitemap.xml`, deployment smoke route inventory.
- **Environment:** Main source route inventory.
- **Exact reproduction:** Search `sitemap.xml` (no `request-help.html`); inspect homepage CTA (it links directly to the GitHub issue template, not the page); inspect the primary navigation (no Request Help link). The route is absent from the 16-route smoke list. A complete inbound-link crawl across all HTML files was not completed.
- **Expected:** If public/discoverable, the route has an internal link and sitemap/smoke coverage.
- **Actual:** No homepage/nav/sitemap link or smoke route is present; full-site orphan status is not fully proven.
- **Root cause:** Unknown; may be intentionally direct-link-only.
- **Fix commit/test:** None.
- **Next action:** Community Help Agent should confirm intent; if public, add inbound navigation and coordinate sitemap/smoke inclusion with Growth run 6.

- **Run 8 revalidation:** The suspected orphan condition is disproved at source level: `contact.html` contains a locale-aware Request Help CTA and the Contact journey regression passes in the 505/505 Site Validation run. The separate sitemap/smoke omission is tracked as SEO-002.

- **Pages artifact revalidation:** The same deployed artifact contains the `PROJECT SUPPORT` section and `data-request-help-link` in `contact.html`, plus all three localized Request Help files. The route is therefore not orphaned; only sitemap/smoke inventory remains under SEO-002.

### DEPLOY-002 — WONT-FIX — canonical root and /index.html snapshots now match

- **Status:** WONT-FIX
- **Severity:** Medium if users landing on `/` receive stale homepage content.
- **Affected route/component/file:** `/`, `/index.html`; current `index.html`; GitHub Pages/CDN routing.
- **Environment:** Public web-reader snapshots after Pages deployment [46895580911](https://github.com/Khayom1/Veyrost/actions/runs/46895580911) on `bd514548bf637dea225d2a10ac3a91b49172a0a8`.
- **Exact reproduction:** Open live `/index.html`: it shows `PROJECT SUPPORT ↗` and the Help Request template target. Open live root `/`: it still shows the old footer without that CTA and differs from `/index.html`.
- **Expected:** Canonical root and `/index.html` serve the same current homepage content.
- **Actual:** The web-reader outputs differ after a successful Pages deployment; the issue form itself could not be opened by the web navigation layer.
- **Root cause:** Unknown; CDN/root alias caching or deployment propagation has not been separated from web-reader caching.
- **Fix commit/test:** None; no raw HTTP headers or independent browser response were available.
- **Next action:** Verify root and index with raw HTTP GET/HEAD, cache headers, ETag/Last-Modified and the deployed artifact before changing cache keys or redirects.

- **Run 8 revalidation:** After the latest successful Pages deployment, live web-reader snapshots for `/` and `/index.html` show the same homepage content. The earlier discrepancy did not reproduce; raw response headers were not available, so no cache mutation was made.
- **Run 9 revalidation:** [Deployment smoke 46914588337](https://github.com/Khayom1/Veyrost/actions/runs/46914588337) confirms both / and /index.html return HTTP 200 and pass the same 16 assertions. The live web-reader snapshots also match. No cache/header defect was reproduced; no cache key or redirect was changed.

### COORD-001 — REGRESSION-TESTED — shared coordination registry replaced by a placeholder

- **Status:** REGRESSION-TESTED
- **Severity:** High operational-integrity defect.
- **Affected route/component/file:** root `aiagent_Veyrost.md`; `tests/workflow-contract.test.mjs`.
- **Environment:** GitHub main and GitHub Actions Ubuntu / Node 22.23.5.
- **Exact reproduction:** Fetch the file at main after commit `bcbfd9efe1771c7acf07ebd67cd9be2a78b38caf`; it contained only `PLACEHOLDER_WILL_REPLACE` (24 bytes), removing the registry and history.
- **Expected:** Complete registry, ownership and chronological handoff history remains available to every agent.
- **Actual before fix:** The shared board was replaced by a placeholder and the workflow-contract test failed.
- **Root cause:** The registration commit wrote placeholder content; intent is unknown and no agent is blamed.
- **Fix commit/test:** Global Growth restored the full prior snapshot in [`90c1a0bb3778aa3dc5c51399495a6bab4243e2ac`](https://github.com/Khayom1/Veyrost/commit/90c1a0bb3778aa3dc5c51399495a6bab4243e2ac); Deep Builder later registered Run 21 in [`b8db9e10d9e6186f322e6400b169f3bea30ee3b4`](https://github.com/Khayom1/Veyrost/commit/b8db9e10d9e6186f322e6400b169f3bea30ee3b4). The coordination regression passed in [Site Validation 46894626466](https://github.com/Khayom1/Veyrost/actions/runs/46894626466) and is not among the failures in [46895501139](https://github.com/Khayom1/Veyrost/actions/runs/46895501139).
- **Next action:** Keep every update full-file, latest-HEAD and expected-SHA guarded.

### COMMUNITY-001 — REGRESSION-TESTED — community-request test used a syntax-invalid regular expression

- **Status:** REGRESSION-TESTED
- **Severity:** Medium CI reliability defect.
- **Affected route/component/file:** homepage Project Support CTA; `tests/community-request-discovery.test.mjs`.
- **Environment:** GitHub Actions Ubuntu / Node 22.23.5.
- **Exact reproduction before fix:** Site Validation on `dc3759ed4553cb3cee85c6db7d4f96e576e4a817` failed to parse the test with `SyntaxError: Invalid regular expression flags`.
- **Expected:** The test module parses and checks the localized issue-template CTA and its safe link attributes.
- **Actual before fix:** The over-escaped closing-anchor regex terminated early and the remaining text was treated as invalid flags.
- **Root cause:** Slash delimiter was double-escaped inside a regex literal.
- **Fix commit/test:** Global Growth replaced the fragile regex with deterministic string-boundary extraction in [`cb55c76d6c3e625f8d26045d3851657b4fa6ba53`](https://github.com/Khayom1/Veyrost/commit/cb55c76d6c3e625f8d26045d3851657b4fa6ba53). The test is no longer among the four failures in [Site Validation 46895501139](https://github.com/Khayom1/Veyrost/actions/runs/46895501139).
- **Next action:** Keep the regression and avoid ambiguous escaped delimiters in future test regexes.

## Run 8 — 2026-12-02

### PHYS-001 — REGRESSION-TESTED — non-finite solver tuning poisoned depth simulation state

- **Affected route/component/file:** Spatial Lab depth solver, `spatial-depth-physics.mjs`; `tests/spatial-depth-physics.test.mjs`.
- **Environment:** Node.js 22.23.5 in GitHub Matter Engine workflow; solver API also feeds Spatial Lab panel depth state.
- **Exact reproduction before fix:** construct `DepthPhysicsWorld({ restitution: NaN, friction: Infinity, maxSpeed: NaN })`, add a moving body and call `step(1/60)`.
- **Expected:** invalid tuning values fall back to finite defaults; all body positions and velocities remain finite.
- **Actual before fix:** `Math.min`/`Math.max` propagated `NaN`; `maxSpeed` and subsequent `velocityZ` became `NaN`, poisoning later simulation state.
- **Severity:** medium — corrupted depth state can propagate into panel positioning and collision calculations.
- **Root cause:** constructor clamped options without first rejecting non-finite values.
- **Fix commit/test:** [37c3f6e](https://github.com/Khayom1/Veyrost/commit/37c3f6e92b56b20792d17e523b875ec6e3d01c77) adds finite fallbacks and a regression test for NaN/Infinity options.
- **Next action:** none for current option set; retain regression if tuning options change.

### PHYS-002 — REGRESSION-TESTED — fast thin panels tunneled through each other between collision checks

- **Affected route/component/file:** `DepthPhysicsWorld.step()` in `spatial-depth-physics.mjs`; `tests/spatial-depth-physics.test.mjs`.
- **Environment:** Node.js 22.23.5; default max speed 4 and maximum accepted frame delta 1/20 second.
- **Exact reproduction before fix:** add two overlapping-in-X/Y bodies at z=-0.105 and z=0.105, each depth 0.18, with velocities +4 and -4; call `step(0.05)`.
- **Expected:** collision is detected and the bodies do not pass through one another.
- **Actual before fix:** the entire frame delta was integrated before collision testing; positions swapped sides and the solver reported zero collisions.
- **Severity:** medium — depth panels can cross without contact resolution when velocity or frame delta is high.
- **Root cause:** one integration step per frame allowed relative displacement to exceed the combined panel thickness.
- **Fix commit/test:** [37c3f6e](https://github.com/Khayom1/Veyrost/commit/37c3f6e92b56b20792d17e523b875ec6e3d01c77) clamps initial velocity and integrates with 1/120-second substeps before collision resolution.
- **Next action:** none for the tested speed/depth range; broader extreme-speed configurations remain unverified.

### PHYS-003 — REGRESSION-TESTED — one-pass contact solver left overlap in a three-panel group

- **Affected route/component/file:** `DepthPhysicsWorld.step()` in `spatial-depth-physics.mjs`; `tests/spatial-depth-physics.test.mjs`.
- **Environment:** Node.js 22.23.5; three bodies sharing X/Y with z positions 0, 0.1 and 0.2 and depth 0.5.
- **Exact reproduction before fix:** add the three equal-mass bodies at the positions above and call `step(1/60)`.
- **Expected:** all three pairwise Z separations reach the non-overlap tolerance.
- **Actual before fix:** the single pairwise pass resolved the first two contacts but left a later pair overlapping; the A/C separation remained about 0.275 while 0.5 was required.
- **Severity:** medium — multiple panels occupying the same projected area could remain interpenetrating after a simulation step.
- **Root cause:** contact resolution was performed only once; resolving one pair changed the geometry for later pairs.
- **Fix commit/test:** [37c3f6e](https://github.com/Khayom1/Veyrost/commit/37c3f6e92b56b20792d17e523b875ec6e3d01c77) performs six solver passes per bounded substep and counts unique body pairs once per frame.
- **Next action:** none for current tested three-body case; larger dense stacks remain unverified.

### PHYS-004 — REGRESSION-TESTED — per-body collision counters remained stale after contacts disappeared

- **Affected route/component/file:** `DepthPhysicsWorld.step()` in `spatial-depth-physics.mjs`; `tests/spatial-depth-physics.test.mjs`.
- **Environment:** Node.js 22.23.5.
- **Exact reproduction before fix:** overlap two bodies and step once; move one body outside the other in X; step again.
- **Expected:** `world.collisions` and both per-body `collisions` counters report zero for the second frame.
- **Actual before fix:** the world counter reset, but per-body counters retained the previous frame's collision count.
- **Severity:** low-to-medium — diagnostic and downstream collision state disagreed across frames.
- **Root cause:** body counters were incremented on contact but never reset at the beginning of each step.
- **Fix commit/test:** [37c3f6e](https://github.com/Khayom1/Veyrost/commit/37c3f6e92b56b20792d17e523b875ec6e3d01c77) resets per-body counts and tracks unique contact pairs.
- **Next action:** none.

### PHYS-005 — REGRESSION-TESTED — depth body ID validation rejected numeric zero and accepted whitespace-only IDs

- **Affected route/component/file:** `DepthPhysicsWorld.add/get/remove()` in `spatial-depth-physics.mjs`; `tests/spatial-depth-physics.test.mjs`.
- **Environment:** Node.js 22.23.5.
- **Exact reproduction before fix:** call `add({ id: 0, ... })` and `add({ id: '   ', ... })`; then retrieve/remove by numeric or string ID.
- **Expected:** finite numeric IDs including zero are canonicalized; blank IDs are rejected; add/get/remove use the same key.
- **Actual before fix:** numeric zero was rejected by a truthiness check while whitespace-only strings were accepted and raw Map keys were not normalized.
- **Severity:** low — inconsistent identifier validation could reject valid records or create unreachable blank-key bodies.
- **Root cause:** `!id` was used instead of a stable normalized identifier.
- **Fix commit/test:** [f07735a](https://github.com/Khayom1/Veyrost/commit/f07735abdb8096d31cc5e44919bb0f61edeb1853) normalizes trimmed strings and finite numeric IDs for add/get/remove.
- **Next action:** none.

### TEST-001 — REGRESSION-TESTED — i18n tests rejected valid route-local comparison translations and a valid renderer declaration

- **Affected route/component/file:** `tests/i18n.test.cjs`; Project Comparison renderer in `assets/veyrost-site.js`.
- **Environment:** Node.js 22.23.5, Site Validation.
- **Exact reproduction before fix:** run the static localization suite. It required the declaration to begin exactly with `const localeDictionary=...`, although the source declares it in a valid multi-variable `const`; it also required Project Comparison's `data-compare-copy` text to exist in the shared dictionary even though the page uses route-local RU/TJ dictionaries.
- **Expected:** validate that locale data is resolved inside the renderer and that every `data-compare-copy`/`data-compare-aria` key exists in both route-local RU/TJ dictionaries.
- **Actual before fix:** the test failed on valid source structure and valid local translations, creating false CI failures.
- **Severity:** medium CI reliability — false positives obscured real missing translations.
- **Root cause:** assertions were coupled to formatting and to the wrong translation source.
- **Fix commit/test:** [bcbc933](https://github.com/Khayom1/Veyrost/commit/bcbc933119d247755b0d6940b2818894532c11cf) scopes the renderer assertion semantically and verifies local comparison keys in RU/TJ dictionaries. The later [Site Validation 46903071106](https://github.com/Khayom1/Veyrost/actions/runs/46903071106) passed 505/505 while still detecting any genuinely missing page dictionary entries.
- **Next action:** none.

### I18N-006 — REGRESSION-TESTED — Founder spotlight initially lacked RU/TJ translations

- **Affected route/component/file:** homepage `index.html`; shared dictionary `assets/veyrost-i18n.js`.
- **Environment:** published homepage; RU/TJ locale dictionaries; Node.js static localization suite.
- **Exact reproduction before fix:** run the visible-static-text localization test against the Founder spotlight; it failed first on `03 / FOUNDER`, with the remaining section copy also absent from the dictionary.
- **Expected:** all visible Founder spotlight text has RU and TJ values.
- **Actual before fix:** the new section remained English when the page language changed.
- **Severity:** medium — mixed-language homepage.
- **Root cause:** the section was added without corresponding shared dictionary entries.
- **Fix commit/test:** [1145c0d](https://github.com/Khayom1/Veyrost/commit/1145c0dd5e3df023c69656befab75f4068133cc2) adds the missing translations; [Site Validation 46903071106](https://github.com/Khayom1/Veyrost/actions/runs/46903071106) passes 505/505.
- **Next action:** verify actual RU/TJ language switching in a browser; no browser interaction test was available.

### HELP-003 — REGRESSION-TESTED — Request Help page test file failed to parse

- **Affected route/component/file:** `tests/request-help-page.test.mjs`.
- **Environment:** Node.js 22.23.5 in Site Validation.
- **Exact reproduction before fix:** run the full Node suite after the Request Help route was added; the test file failed during module parsing because template-literal delimiters and `${...}` were escaped in the JavaScript source.
- **Expected:** the test module loads and executes all route, locale and Contact CTA assertions.
- **Actual before fix:** Node reported `SyntaxError: Invalid or unexpected token` at the escaped template literal; the file's nested assertions never ran.
- **Severity:** medium CI reliability — route regression coverage was not executing.
- **Root cause:** literal backslashes were written before template-literal delimiters and interpolation markers.
- **Fix commit/test:** [642dfec](https://github.com/Khayom1/Veyrost/commit/642dfec10952d6d0531618e77633ffbfce712d6c) repairs the assertions. The Request Help test is included in [Site Validation 46903071106](https://github.com/Khayom1/Veyrost/actions/runs/46903071106), which passes 505/505.
- **Next action:** verify direct live route responses; the web reader did not open the Request Help URLs.

### SEO-002 — REGRESSION-TESTED — Request Help locale routes are present in sitemap and deployment smoke

- **Status:** REGRESSION-TESTED
- **Affected route/component/file:** `request-help.html`, `request-help-ru.html`, `request-help-tg.html`, `sitemap.xml`, `scripts/deployment-smoke.mjs`, `tests/deployment-smoke.test.mjs`.
- **Environment:** production route inventory and sitemap; EN/RU/TJ locale routes; GitHub Actions Node.js 22.
- **Exact reproduction before fix:** inspect the three Request Help pages, then search the published sitemap and live-smoke route list for `request-help`.
- **Expected:** every published public canonical Request Help locale route is present in sitemap and deployment smoke.
- **Actual before fix:** the three route files existed but were absent from sitemap and smoke coverage.
- **Severity:** Low-to-medium — search discovery and deployment-verification gap; the pages themselves remained reachable from Contact.
- **Root cause:** the route publication commit did not include the Growth-owned sitemap, SEO locale-group and live-smoke follow-up.
- **Fix commit/test:** Global Growth commits [4c97dda83d7f97780613294f9ad9e264bd0047b8](https://github.com/Khayom1/Veyrost/commit/4c97dda83d7f97780613294f9ad9e264bd0047b8) and [903d0d32498da50a4688a137352f580e95b39d54](https://github.com/Khayom1/Veyrost/commit/903d0d32498da50a4688a137352f580e95b39d54) add all three URLs to sitemap, SEO contract and smoke inventory. [Deployment Smoke 46914588337](https://github.com/Khayom1/Veyrost/actions/runs/46914588337) and [46925416817](https://github.com/Khayom1/Veyrost/actions/runs/46925416817) each passed 19 public routes, 30 canonical sitemap locations and 28 published HTML pages; each Request Help locale returned HTTP 200 and passed 24 assertions.
- **Current source revalidation:** current `sitemap.xml` contains all three Request Help URLs, and current `scripts/deployment-smoke.mjs` includes all three localized route definitions. The newest smoke run is blocked earlier by SMOKE-003 before its live-route stage; that does not undo the already-verified route inventory.
- **Next action:** retain the sitemap/route regression. Re-run live HTTP coverage after the separate SMOKE-003 verifier-fixture issue is corrected.


### DEPLOY-003 — WONT-FIX — web-reader snapshots omitted sections that are present in the deployed Pages artifact

- **Status:** WONT-FIX
- **Affected route/component/file:** `/contact.html` Project Support CTA; `/company.html` Engineering Principles section; source `contact.html` and `company.html`.
- **Environment:** web-reader snapshots after successful GitHub Pages deployment 46903068734 for source HEAD 1145c0dd; browser/device not available.
- **Exact reproduction:** open live Contact and Company pages; compare extracted visible content with the corresponding current main source.
- **Expected:** Contact shows the Project Support / Request Help CTA and Company shows the Engineering Principles section present in source.
- **Actual:** the web-reader snapshots omitted those sections although source files contain them and Pages deployment succeeded.
- **Severity:** medium if the sections are genuinely absent to users; currently unconfirmed.
- **Root cause:** unknown — possible web-reader extraction or stale CDN/page response.
- **Fix commit/test:** none; do not churn cache values without raw HTTP/browser evidence.
- **Next action:** obtain raw HTTP response headers/body or test in Chromium at desktop and mobile viewports; compare deployed bytes with the 1145c0dd source.

- **Pages artifact revalidation:** The downloaded `github-pages` artifact ID `15618070638` contains the `PROJECT SUPPORT` banner in `contact.html` and the `04 / ENGINEERING PRINCIPLES` section in `company.html`. The live web-reader snapshot omitted those blocks, but the deployed artifact includes them; the evidence points to extraction behavior, not a confirmed site defect. No code/cache change is warranted.

## Run history

### Run 8 — VEYROST Bug Hunter (2026-12-02)

- **Mode:** BUG FIXES only.
- **Starting main HEAD:** `ded73c8e1e616b1255617ab6908041a80f23a099`.
- **Source validation HEAD:** `1145c0dd5e3df023c69656befab75f4068133cc2`.
- **Direct Bug Hunter source/test commits:** [37c3f6e](https://github.com/Khayom1/Veyrost/commit/37c3f6e92b56b20792d17e523b875ec6e3d01c77), [bcbc933](https://github.com/Khayom1/Veyrost/commit/bcbc933119d247755b0d6940b2818894532c11cf), [f07735a](https://github.com/Khayom1/Veyrost/commit/f07735abdb8096d31cc5e44919bb0f61edeb1853).
- **Coordination commits:** [52e89e2](https://github.com/Khayom1/Veyrost/commit/52e89e23de4e43b77da1aae6080e491e23b24487) registration; [4847b43](https://github.com/Khayom1/Veyrost/commit/4847b43a20a13351b59da4b97ea98fab75f8742d) scope extension; BUGS/aiagent handoff commits follow.
- **Tests:** Matter Engine 76/76 [46901976945](https://github.com/Khayom1/Veyrost/actions/runs/46901976945); Site Validation 505/505 [46903071106](https://github.com/Khayom1/Veyrost/actions/runs/46903071106); AURA Engine [46903071049](https://github.com/Khayom1/Veyrost/actions/runs/46903071049); deployment smoke [46903070804](https://github.com/Khayom1/Veyrost/actions/runs/46903070804); Pages deployment [46903068734](https://github.com/Khayom1/Veyrost/actions/runs/46903068734).
- **PR audit:** PR #11 remains draft and unmerged; 67 commits, 21 changed files, 67 ahead, approximately 1,122 behind, zero reviews, diverged/non-mergeable. No PR merged.
- **Changed files:** `spatial-depth-physics.mjs`, `tests/spatial-depth-physics.test.mjs`, `tests/i18n.test.cjs`, `BUGS.md`, `aiagent_Veyrost.md`.
- **Limitations:** no real Chromium/Firefox/WebKit interaction run, no 320–412px viewport matrix, no physical Android/iOS testing, no direct live Request Help HTTP check, no Supabase production deployment. Web-reader snapshots are not browser acceptance.
- **Next targets:** Growth sitemap/smoke handoff for Request Help; raw HTTP/browser verification of Contact/Company live sections; physical AURA camera and responsive acceptance.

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

### SEO-001 — REGRESSION-TESTED — fourteen required localized pages were absent from the sitemap

- **Status:** REGRESSION-TESTED
- **Severity:** High
- **Affected route/component/file:** `sitemap.xml`, `scripts/seo-integrity.mjs`, `/person.html`, `/person-ru.html`, and the localized Lab Note routes.
- **Environment:** GitHub Actions Ubuntu / Node 22 on `main`; public GitHub Pages deployment.
- **Exact reproduction before fix:** Run `node scripts/seo-integrity.mjs` against the pre-fix main revisions or inspect site-validation runs [46860026713](https://github.com/Khayom1/Veyrost/actions/runs/46860026713), [46860305170](https://github.com/Khayom1/Veyrost/actions/runs/46860305170), and [46860669678](https://github.com/Khayom1/Veyrost/actions/runs/46860669678). The validator reported 14 missing required locale pages across the profile pair and four Lab Note language groups.
- **Expected:** Every published locale page is represented by a unique same-origin sitemap location, and each localized group has reciprocal HTML/sitemap alternate sets.
- **Actual before fix:** The required profile and Lab Note locale pages were missing from the sitemap/alternate inventory.
- **Root cause:** The sitemap inventory did not include the complete published locale set and reciprocal alternate metadata.
- **Fix commit/test:** [5230cfc05ab9801c42faceaaf270d269cb9445d2](https://github.com/Khayom1/Veyrost/commit/5230cfc05ab9801c42faceaaf270d269cb9445d2) added localized founder profiles; [004ba19797bdf95b61cd19ba30f5acb0c9a2e071](https://github.com/Khayom1/Veyrost/commit/004ba19797bdf95b61cd19ba30f5acb0c9a2e071) added reciprocal localized discovery signals; [aad4c3af5a397e5b85244edc46b5d8e55ea83201](https://github.com/Khayom1/Veyrost/commit/aad4c3af5a397e5b85244edc46b5d8e55ea83201) added Tajik Lab Note sitemap alternates; [867bd916502e932b2bbb79ba4692a467f2b82502](https://github.com/Khayom1/Veyrost/commit/867bd916502e932b2bbb79ba4692a467f2b82502) tightened the route/freshness validation. Site validation [46869130923](https://github.com/Khayom1/Veyrost/actions/runs/46869130923) passed after the locale inventory was complete. On current main, the SEO step again reports 23 sitemap pages, 14 localized pages and 12/12 BlogPosting entries in [site validation 46870269889](https://github.com/Khayom1/Veyrost/actions/runs/46870269889); that overall workflow fails later on the unrelated Deep Builder CREW-04/06 evidence gate.
- **Next action:** Keep the SEO integrity check in CI; reopen only if a future locale route is missing or alternate parity regresses.

### DEPLOY-001 — WONT-FIX — Research page appeared stale to an earlier web-reader snapshot

- **Status:** WONT-FIX
- **Severity:** Low; false-positive observation, no current user-visible defect reproduced.
- **Affected route/component/file:** Public `/research.html`; source `research.html`; GitHub Pages/CDN propagation.
- **Environment:** Public web reader after Pages deployment [46870268036](https://github.com/Khayom1/Veyrost/actions/runs/46870268036) for main code SHA `21ccaa4145bb0d72fb1f29179965659772955b20`.
- **Reproduction/evidence:** An earlier reader snapshot showed only English/Russian Lab Note links after deployment. Reopening the live route after the latest Pages deployment showed the current three-locale statement, EN/RU/TJ links for all four notes, and the Evidence and limitations disclosure. Live route: [Research](https://veyrost.is-a.dev/research.html). Live localized examples: [EN](https://veyrost.is-a.dev/posts/counterfactual-adversarial-self-critique-prompt-en.html), [RU](https://veyrost.is-a.dev/posts/kontrfakticheskaya-sostyazatelnaya-samokritika-pro-ru.html), [TJ](https://veyrost.is-a.dev/posts/counterfactual-adversarial-self-critique-prompt-tg.html).
- **Expected:** The live Research body matches current main source and exposes all three locale routes.
- **Actual:** The current live page now matches the expected three-locale content; the earlier discrepancy was not reproduced.
- **Root cause:** Unknown; the earlier result was likely a stale web-reader snapshot. Raw CDN cache headers were not available, so no CDN defect is established.
- **Fix commit/test:** No code fix was warranted. Pages deployment [46870268036](https://github.com/Khayom1/Veyrost/actions/runs/46870268036) succeeded; deployment smoke [46870270229](https://github.com/Khayom1/Veyrost/actions/runs/46870270229) verified `/research.html` with HTTP 200.
- **Next action:** No code action. Reopen only if an uncached raw HTTP response or real browser reproduces stale content.

### I18N-001 — REGRESSION-TESTED — revised Lab Note descriptions lacked Russian and Tajik translations

- **Status:** REGRESSION-TESTED
- **Severity:** Medium
- **Affected route/component/file:** `/research.html`; `research.html`; `assets/veyrost-i18n.js`; `tests/i18n.test.cjs`.
- **Environment:** GitHub Actions Ubuntu / Node 22; EN/RU/TJ language dictionaries.
- **Exact reproduction before fix:** On main SHA `c8da6674ab857b59b9d57c4d6334ad1619bc17e9`, run `node --test tests/i18n.test.cjs`. Four new Lab Note descriptions added to Research had no RU/TJ dictionary values; the suite failed on the missing Russian translation for the counterfactual self-critique description.
- **Expected:** Every visible localized Research description has matching RU and TJ translations; switching language must not leave new copy in English.
- **Actual before fix:** The new English descriptions remained untranslated in RU/TJ, producing mixed-language Research content and a failing locale test.
- **Root cause:** Growth's revised Lab Note copy was committed without matching entries in the locale dictionaries.
- **Fix commit/test:** [fac3da8b2365d90f4ec4e872c008b30c98d9f597](https://github.com/Khayom1/Veyrost/commit/fac3da8b2365d90f4ec4e872c008b30c98d9f597) adds the missing translations. Site validation [46869130923](https://github.com/Khayom1/Veyrost/actions/runs/46869130923) passed after the correction; the current SEO/site validation run confirms the locale copy remains present.
- **Next action:** Keep `tests/i18n.test.cjs` in the site-validation workflow for future Research copy changes.

### AURA-001 — REGRESSION-TESTED — malformed camera landmarks could be classified as a real gesture

- **Status:** REGRESSION-TESTED
- **Severity:** Medium; false gesture and emergency-pause risk in camera interaction.
- **Affected route/component/file:** `/aura-lab.html`; `aura-engine.mjs`; `tests/aura-engine.test.cjs`.
- **Environment:** Node 22 AURA engine regression suite; real browser camera and physical-device acceptance not performed.
- **Exact reproduction before fix:** Pass a 21-element landmark array whose points have missing coordinates, or set the index-finger tip Y coordinate to `NaN`, to `classifyHand()`. The old classifier substituted missing coordinates with zero and did not reject non-finite values; degenerate/malformed input could be interpreted as `pinch` or `fist`. Feeding the non-finite sample to `AuraController._consume()` could set the emergency pause state.
- **Expected:** Reject incomplete/non-finite landmark frames as no-hand input before cursor mapping, gesture classification or activation; do not emit a gesture or pause the interface.
- **Actual before fix:** Invalid points flowed into distance/finger-extension calculations and could be classified as a valid gesture.
- **Root cause:** The classifier and controller checked only array length, while `distance2d()` defaulted missing coordinates to zero.
- **Fix commit/test:** [ba7e5df6c15e6fbcdc57f38ad45be84500f74061](https://github.com/Khayom1/Veyrost/commit/ba7e5df6c15e6fbcdc57f38ad45be84500f74061) adds full 21-point finite-coordinate validation before classification and consumption. Regression tests assert malformed/NaN frames return `none`, do not activate and do not pause. [AURA engine checks 46869602431](https://github.com/Khayom1/Veyrost/actions/runs/46869602431) passed 123/123 tests.
- **Next action:** Verify against real MediaPipe camera frames in Chromium/Firefox/WebKit and on physical Android hardware when available.

### AURA-002 — REGRESSION-TESTED — pinch stability window survived a hand-tracking dropout

- **Status:** REGRESSION-TESTED
- **Severity:** Medium; false pinch-start/activation after intermittent tracking.
- **Affected route/component/file:** `/aura-lab.html`; `aura-engine.mjs` `AuraController._consume()`; `tests/aura-engine.test.cjs`.
- **Environment:** Node 22 AURA engine regression suite; simulated hand-landmark frame sequence, not physical camera acceptance.
- **Exact reproduction before fix:** Feed one valid pinch frame (candidate frame 1), then an empty/no-hand frame, then one more pinch frame. The old no-hand branch reset `lastGesture` and position but retained `gestureCandidate` and `gestureCandidateFrames`, so the separated detections were counted as two stable frames.
- **Expected:** A hand-loss frame cancels the pending candidate; a pinch must be stable for two consecutive detected frames before `pinch-start` and activation.
- **Actual before fix:** The first pinch frame after reacquisition could immediately trigger `pinch-start` and `_activateAt()`.
- **Root cause:** The no-landmark branch did not reset the candidate gesture and frame counter.
- **Fix commit/test:** [ba7e5df6c15e6fbcdc57f38ad45be84500f74061](https://github.com/Khayom1/Veyrost/commit/ba7e5df6c15e6fbcdc57f38ad45be84500f74061) resets both candidate fields on hand loss. The regression test proves the first post-dropout pinch frame does not activate and the second consecutive frame does. [AURA engine checks 46869602431](https://github.com/Khayom1/Veyrost/actions/runs/46869602431) passed 123/123 tests.
- **Next action:** Validate the same dropout sequence with real camera tracking under low light and motion blur.

### GEN-001 — REGRESSION-TESTED — generated EN/RU article links assumed identical localized slugs

- **Status:** REGRESSION-TESTED
- **Severity:** Medium; broken language-switch journey for generated articles.
- **Affected route/component/file:** Generated `/posts/*-en.html` and `/posts/*-ru.html`; `generate.py` `make_html()`; `tests/test_generate_safety.py`.
- **Environment:** Python 3.12 generator unit tests; generated HTML route mapping. No live article was generated during this test.
- **Exact reproduction before fix:** Generate an English article with slug `counterfactual-self-critique` and a Russian article with slug `kontrafakticheskiy-samokritika`. The old English page linked to `counterfactual-self-critique-ru.html` and the old Russian page linked to `kontrafakticheskiy-samokritika-en.html`, although the actual files were written using the opposite-language slug.
- **Expected:** Each language link resolves to the exact counterpart file created for the other locale.
- **Actual before fix:** The generator derived both links from the current page's own slug, causing broken links whenever the translated slugs differed.
- **Root cause:** `make_html()` had no counterpart-slug input and reused `post["slug"]` for the opposite language.
- **Fix commit/test:** [21ccaa4145bb0d72fb1f29179965659772955b20](https://github.com/Khayom1/Veyrost/commit/21ccaa4145bb0d72fb1f29179965659772955b20) requires and sanitizes `other_slug`; `main()` passes the actual RU slug to EN and EN slug to RU. Regression test asserts both generated links with different slugs. [Matter Engine checks 46870270137](https://github.com/Khayom1/Veyrost/actions/runs/46870270137) passed all 10 Python generator tests.
- **Next action:** Keep counterpart mapping covered whenever the generator adds another locale.

### GEN-002 — REGRESSION-TESTED — generator could overwrite existing article assets and duplicate sitemap URLs

- **Status:** REGRESSION-TESTED
- **Severity:** Medium; content/data integrity and sitemap validity.
- **Affected route/component/file:** Generated `/posts/*` article/banner assets and `sitemap.xml`; `generate.py`; `tests/test_generate_safety.py`.
- **Environment:** Python 3.12 generator tests with temporary repository directories and a temporary sitemap.
- **Exact reproduction before fix:** Re-run generation with an EN/RU slug whose article or banner file already exists, or call `update_sitemap()` repeatedly with the same `(slug, language)` pair. The old main path opened existing article files in write mode and the sitemap updater appended every URL without checking existing `<loc>` values.
- **Expected:** Never silently overwrite a previously published article/banner; fail before generation if an output path already exists. Repeated sitemap updates must remain idempotent and contain one location per localized URL.
- **Actual before fix:** Existing generated files could be overwritten and repeated updates appended duplicate sitemap locations, which the SEO integrity validator rejects.
- **Root cause:** No pre-write collision check for generated article/banner paths and no existing-location set in `update_sitemap()`.
- **Fix commit/test:** [21ccaa4145bb0d72fb1f29179965659772955b20](https://github.com/Khayom1/Veyrost/commit/21ccaa4145bb0d72fb1f29179965659772955b20) adds `ensure_output_paths_available()`, refuses collisions before banner/article generation, and skips existing/repeated sitemap locations. Regression tests prove existing content remains unchanged and repeated updates produce one EN and one RU location. [Matter Engine checks 46870270137](https://github.com/Khayom1/Veyrost/actions/runs/46870270137) passed all 10 Python generator tests.
- **Next action:** Monitor the next real generator publication and run the sitemap integrity check after it.


## Run 6 — 2026-12-02

### AURA-003 — REGRESSION-TESTED — stopping AURA did not cancel an active pinch drag

- **Status:** REGRESSION-TESTED
- **Severity:** Medium; an interrupted camera session could leave a hand-controlled panel drag active.
- **Affected route/component/file:** / and /spatial.html; aura-engine.mjs AuraController.stop(); consumers in assets/veyrost-site.js and spatial-page.mjs; tests/aura-engine.test.cjs.
- **Environment:** Node 22 / in-memory AURA controller regression harness. No physical camera or browser-device acceptance was performed.
- **Exact reproduction before fix:** Start AURA, begin a pinch drag, then call stop() through the visibility-change, page-hide or controller-error cleanup path while lastGesture is pinch. The baseline source simulation observed no gesture cancellation event. The site and Spatial consumers release their active drag on pinch-cancel, pinch-end, cancel or hand-lost.
- **Expected:** Emit one pinch-cancel with the last cursor position before clearing gesture state, so every existing drag consumer releases its interaction. Repeated stop calls must not emit duplicate cancellation.
- **Actual before fix:** stop() reset lastGesture to none without emitting pinch-cancel; an active drag consumer could remain latched after the camera stopped.
- **Root cause:** The stop lifecycle cleared the controller state but did not close the gesture lifecycle.
- **Fix commit/test:** [8556d19039139f55fd940c724a259dae30a3b176](https://github.com/Khayom1/Veyrost/commit/8556d19039139f55fd940c724a259dae30a3b176) emits the cancellation before state reset. The regression test asserts the last position is delivered and a second stop does not emit another event. [AURA engine checks 46879955602](https://github.com/Khayom1/Veyrost/actions/runs/46879955602) passed 128/128 tests on the final source/test head.
- **Next action:** Verify page-visibility and camera-error cancellation in a real Chromium session and on Android hardware when available.

### AURA-004 — REGRESSION-TESTED — emergency pause still allowed pinch and drag callbacks

- **Status:** REGRESSION-TESTED
- **Severity:** High for interaction safety; the explicit emergency-pause gesture did not fully pause hand interaction.
- **Affected route/component/file:** / and /spatial.html; aura-engine.mjs AuraController._consume(); consumers assets/veyrost-site.js and spatial-page.mjs; tests/aura-engine.test.cjs.
- **Environment:** Node 22 / deterministic 21-landmark frame simulation. No physical camera acceptance was performed.
- **Exact reproduction before fix:** Set the controller to paused after the fist gesture, then feed two consecutive valid pinch frames. The baseline source simulation emitted pinch-start and invoked onCursorMove twice while paused was true; the Spatial consumer maps these callbacks to beginHandPress() and onHandMove().
- **Expected:** While paused, do not emit pinch-start, activate controls, or invoke the drag callback. Resume only on an open-palm frame; normal cursor/drag callbacks may resume on the following frame.
- **Actual before fix:** Cursor callbacks ran before the pause guard, and the stable-pinch transition was emitted before the pause check. A new drag could therefore start and move while the emergency pause state was active.
- **Root cause:** Gesture transitions and onCursorMove were processed before checking this.paused.
- **Fix commit/test:** [8556d19039139f55fd940c724a259dae30a3b176](https://github.com/Khayom1/Veyrost/commit/8556d19039139f55fd940c724a259dae30a3b176) gates gesture activation and drag callbacks while paused; open-palm resume clears the pause and cancels any residual interaction. [eda82c872ba696cdfffca8c4a168a2bdcc38daf9](https://github.com/Khayom1/Veyrost/commit/eda82c872ba696cdfffca8c4a168a2bdcc38daf9) preserves the AUR-11 source-evidence contract without changing the pause behavior. The regression test verifies no pinch-start/cursor callback during pause and correct open-palm resume. [AURA engine checks 46879955602](https://github.com/Khayom1/Veyrost/actions/runs/46879955602) passed 128/128 tests; site validation reports AURA hand controller 13/13 and main-site AURA integration 8/8.
- **Next action:** Verify the pause/resume sequence with real camera frames and the Spatial Lab interaction in a browser.

### AURA-005 — REGRESSION-TESTED — ended camera tracks left AURA active with its tracker retained

- **Status:** REGRESSION-TESTED
- **Severity:** Medium; camera/device loss could leave stale UI state, an open MediaPipe tracker and a recurring animation-frame loop.
- **Affected route/component/file:** / and /spatial.html; aura-engine.mjs AuraController.start(), stop() and MediaStream lifecycle; tests/aura-engine.test.cjs.
- **Environment:** Node 22 / in-memory MediaStreamTrack event simulation. This is not a real device-unplug or OS camera-permission test.
- **Exact reproduction before fix:** Start AURA with a stream whose video track exposes an ended event, then dispatch ended (or let the track become readyState ended). The baseline source simulation observed active true, the stream still retained, and the MediaPipe landmarker not closed; no track-ended listener existed.
- **Expected:** Stop the controller, release every stream track, close the landmarker, clear the video source and show the off/error status. Also reject a track that has already ended before playback or tracker initialization completes.
- **Actual before fix:** No track-ended handler ran; AURA remained active while the video stopped advancing and the frame loop continued to schedule work.
- **Root cause:** The controller handled visibility and explicit stop events but did not subscribe to the MediaStreamTrack ended lifecycle.
- **Fix commit/test:** [8556d19039139f55fd940c724a259dae30a3b176](https://github.com/Khayom1/Veyrost/commit/8556d19039139f55fd940c724a259dae30a3b176) subscribes to each supported track's ended event, checks already-ended tracks, and removes listeners before stopping tracks. Regression tests cover an ended active track and a track ending while MediaPipe initialization is pending; the late tracker is closed. [AURA engine checks 46879955602](https://github.com/Khayom1/Veyrost/actions/runs/46879955602) passed 128/128 tests.
- **Next action:** Exercise actual camera revocation/device removal in Chromium and Firefox, then confirm status recovery after restarting AURA.

### I18N-002 — REGRESSION-TESTED — company engineering-status link lacked a Russian translation

- **Status:** REGRESSION-TESTED
- **Severity:** Medium; the Russian company page contained an English-only navigation/action label.
- **Affected route/component/file:** /company.html; company.html; assets/veyrost-i18n.js; tests/i18n.test.cjs.
- **Environment:** GitHub Actions Ubuntu / Node 22; Russian locale. No live manual language-switch interaction was performed.
- **Exact reproduction before fix:** On main SHA df552e4852de53c6f8c9b8a635391678c2051ce7, run node --test tests/i18n.test.cjs. The locale regression failed because the ENGINEERING STATUS ↗ label had no Russian dictionary value.
- **Expected:** The company-page status link is translated in RU and TJ, with no English-only action label left in the localized page.
- **Actual before fix:** The new status link remained in English in the Russian locale and failed the i18n test.
- **Root cause:** The new company-page link was added without corresponding RU/TJ values in the shared locale dictionary.
- **Fix commit/test:** Global Growth corrected the dictionary in [65376b8d26c3fb9f69e22640f6720e0ee57cd159](https://github.com/Khayom1/Veyrost/commit/65376b8d26c3fb9f69e22640f6720e0ee57cd159). The full Node suite on [site validation 46879955270](https://github.com/Khayom1/Veyrost/actions/runs/46879955270) passed 473/473 tests, including i18n tests; the overall workflow subsequently failed only at the separate project-status evidence gate for CREW-04 and CREW-06.
- **Next action:** Keep the locale test in site validation for future company/project navigation copy changes.

### PHYS-006 — REGRESSION-TESTED — dense anchored contact chains retained visible depth overlap

- **Status:** REGRESSION-TESTED
- **Severity:** Medium; several Spatial Lab panels could remain visibly intersecting for multiple frames after a user stacked them over a protected panel.
- **Affected route/component/file:** /spatial.html; spatial-depth-physics.mjs (DepthPhysicsWorld.step()); spatial-world.mjs six-panel configuration; tests/spatial-depth-physics.test.mjs.
- **Environment:** Node.js 22.23.5, deterministic depth-solver regression. The test uses the current app's 0.22 panel depth, 2.4-mass anchored panel and 1.2-mass movable panels. No browser/device interaction was performed.
- **Exact reproduction before fix:** Add one anchored body at z=-0.22 and four movable bodies at z=-0.02, -0.03, 0.11, and -0.08; give all five bodies the same projected X/Y rectangle and depth 0.22; call step(1/60). The baseline six solver passes per substep leave a minimum pairwise Z separation of approximately 0.1906, below the 0.219 visible-separation tolerance. The same stack only converges after several additional frames.
- **Expected:** Resolve the full contact chain within the current frame while leaving the protected/anchored panel fixed.
- **Actual before fix:** Pairwise overlaps remained after one frame, so several movable panels could visibly intersect the protected panel or one another.
- **Root cause:** A fixed six-pass Gauss-Seidel contact loop did not converge for the five-body anchored chain used by the six-panel Spatial Lab.
- **Fix commit/test:** [1996b03a9a0b0d576314d3ff7a5bd4562c849aed](https://github.com/Khayom1/Veyrost/commit/1996b03a9a0b0d576314d3ff7a5bd4562c849aed) scales bounded solver passes with body count (maximum 64) and exits once no further correction is required. Regression test: "dense anchored contact chain resolves all movable panels in one frame". [Matter Engine checks 46914253244](https://github.com/Khayom1/Veyrost/actions/runs/46914253244) passed 77/77 Node tests, 54/54 Deno tests and 10/10 Python tests.
- **Next action:** Verify repeated multi-panel drag/stack interactions in Chromium at desktop and narrow mobile viewports; physical-device acceptance remains unverified.

### I18N-007 — BLOCKED — prior Principles translations regressed after the shared dictionary was overwritten

- **Status:** BLOCKED (regression of a previously fixed defect)
- **Severity:** High while the shared dictionary is absent; all locales lose their translations.
- **Affected route/component/file:** `/`; `index.html` section 04; `assets/veyrost-i18n.js`; `tests/i18n.test.cjs`.
- **Environment:** GitHub Actions Ubuntu / Node.js 22.23.5; RU/TJ dictionaries. No interactive browser acceptance.
- **Original reproduction:** before the original fix, Site Validation failed on missing RU translation for `04 / PRINCIPLES` and its teaser description/action label.
- **Original fix:** Deep Builder Run 22 added the three RU/TJ values in [397f88959e09f3c1252dc32fc0e73e53813a35ff](https://github.com/Khayom1/Veyrost/commit/397f88959e09f3c1252dc32fc0e73e53813a35ff); [Site Validation 46918916431](https://github.com/Khayom1/Veyrost/actions/runs/46918916431) passed 509/509 tests.
- **Regression:** current main later replaced the entire shared dictionary with a 55-byte placeholder (I18N-009), so the named export and all Principles translations are absent again. Current Site Validation [46926642233](https://github.com/Khayom1/Veyrost/actions/runs/46926642233) fails the shared dictionary/export tests and dependent locale tests.
- **Next action / ownership blocker:** restore the complete dictionary under I18N-009, preserve the three Principles translations, then rerun `tests/i18n.test.cjs`, AURA and full Site Validation.

### PHYS-007 — REGRESSION-TESTED — extreme finite masses overflowed depth collision weights

- **Status:** REGRESSION-TESTED
- **Severity:** Medium; accepted finite positive mass values could corrupt body position/velocity to NaN or leave an overlap unresolved.
- **Affected route/component/file:** `/spatial.html`; `spatial-depth-physics.mjs`, `DepthPhysicsWorld._resolve()`; `tests/spatial-depth-physics.test.mjs`.
- **Environment:** Node.js 22.23.5 deterministic regression through GitHub Actions. No browser/device interaction was performed.
- **Exact reproduction before fix:** create overlapping movable bodies with masses `Number.MIN_VALUE` and `1`, or two bodies each with mass `1e-308`; give them finite opposing Z velocities and call `world.step(1 / 60)`.
- **Expected:** collision resolution leaves finite positions/velocities and removes the visible overlap.
- **Actual before fix:** direct reciprocal masses overflowed (`1 / mass` became Infinity; the sum could also become Infinity). A zero positional correction multiplied by Infinity produced NaN for the smallest mass; two `1e-308` masses produced an infinite inverse-mass sum and no positional correction.
- **Root cause:** summing unnormalized inverse masses was numerically unstable for finite positive subnormal masses that `add()` accepted.
- **Fix commit/test:** [7e588cdfbc4d9acbf12a9e88a7b5ec4daf2f2a45](https://github.com/Khayom1/Veyrost/commit/7e588cdfbc4d9acbf12a9e88a7b5ec4daf2f2a45) normalizes inverse-mass weights by the smallest movable mass and applies bounded shares to position and velocity correction. A regression test covers both extreme-mass cases. [Matter Engine 46925165487](https://github.com/Khayom1/Veyrost/actions/runs/46925165487) passed all workflow steps, including 14/14 browser-auth tests, 78/78 Matter/protected Node tests and 10/10 Python generator tests; Deno Edge Function tests and type checks also passed. The follow-up source-evidence contract was aligned in [05e69b68cffd6b75936707c9df4d5bb4efdd527f](https://github.com/Khayom1/Veyrost/commit/05e69b68cffd6b75936707c9df4d5bb4efdd527f); Site Validation 46925416824 passed the DPH-03 source-evidence assertion and had only the separate I18N-008 failure.
- **Next action:** verify repeated multi-panel stacking/dragging in Chromium at desktop and narrow mobile viewports; physical-device acceptance remains unverified.

### FEED-001 — REGRESSION-TESTED — Atom verifier rejected valid UTC timestamps without milliseconds

- **Status:** REGRESSION-TESTED
- **Severity:** Medium; the new feed verification tests and deployment smoke could not proceed despite valid generated Atom feeds.
- **Affected route/component/file:** `/feed.xml`, `/feed-ru.xml`, `/feed-tg.xml`; `scripts/deployment-smoke.mjs` (`validAtomDate`); `tests/deployment-smoke.test.mjs`; feed source `scripts/generate-lab-notes-feeds.mjs`.
- **Environment:** GitHub Actions Node.js 22.23.5; generated Atom feeds use UTC timestamps with `Z` and no fractional seconds.
- **Exact reproduction before fix:** validate `2026-10-07T00:00:00Z` or `2026-12-02T00:00:00Z`. `Date.parse` accepts each value, but `new Date(timestamp).toISOString()` returns the same timestamp with `.000Z`; exact string equality therefore returned false.
- **Expected:** valid Atom UTC date-times emitted by the generator are accepted, while impossible calendar dates remain rejected.
- **Actual before fix:** every no-millisecond timestamp emitted by the feed generator was rejected as an invalid Atom date, cascading into four deployment-smoke test failures.
- **Root cause:** `validAtomDate()` compared the input against `toISOString()` including milliseconds even though the accepted input pattern omitted fractional seconds.
- **Fix commit/test:** Deep Builder Run 22 corrected the comparison in [1248e0154dd4020f3f049d55d249fb6a6df2995f](https://github.com/Khayom1/Veyrost/commit/1248e0154dd4020f3f049d55d249fb6a6df2995f) and added a regression rejecting impossible UTC dates. On current main, the Atom feed-integrity workflow step passes in [Site Validation 46926642233](https://github.com/Khayom1/Veyrost/actions/runs/46926642233); the remaining failures are the shared dictionary regression and SMOKE-003, not Atom dates.
- **Deployment limitation:** Pages deployment succeeded on current main, but live feed HTTP verification is still skipped because the deployment-smoke test suite stops at SMOKE-003 before its live-route stage.
- **Next action:** rerun the live feed endpoint smoke after SMOKE-003 is fixed.

### DOC-001 — REGRESSION-TESTED — PROJECT-STATUS.md was replaced by a placeholder

- **Status:** REGRESSION-TESTED
- **Severity:** Medium; the public engineering-status source record and its audit evidence were temporarily lost.
- **Affected route/component/file:** repository-root `PROJECT-STATUS.md`; `scripts/project-status.mjs`; `tests/veyrost-3d-status.test.cjs`.
- **Environment:** GitHub main history and Node.js 22 Site Validation.
- **Exact reproduction:** inspect `PROJECT-STATUS.md` at commits [479070eda4f39db6850328d9e07d4d5d9e9aee73](https://github.com/Khayom1/Veyrost/commit/479070eda4f39db6850328d9e07d4d5d9e9aee73) and [e4b6f7564deee1e21fcb718d2bbc3a33bff934d4](https://github.com/Khayom1/Veyrost/commit/e4b6f7564deee1e21fcb718d2bbc3a33bff934d4): the full 222-line document was replaced first with `PLACEHOLDER`, then `PLACEHOLDER-FIXED`.
- **Expected:** the complete engineering-status evidence document remains available and matches the source-evidence audit.
- **Actual before fix:** the file contained only a placeholder, causing the project-status tests to fail.
- **Root cause:** an erroneous file-content write replaced the document rather than editing the intended locale dictionary.
- **Fix commit/test:** [10b3e88c94b5f0dd95588788bec1cae3193da28d](https://github.com/Khayom1/Veyrost/commit/10b3e88c94b5f0dd95588788bec1cae3193da28d) restored the full document. On current main, Site Validation [46926642233](https://github.com/Khayom1/Veyrost/actions/runs/46926642233) reports no failures in the project-status tests (tests 504–510); the 12 remaining failures are the dictionary regression and SMOKE-003.
- **Next action:** retain the existing status-file regression tests and do not use placeholder replacement as a content-edit strategy.

### I18N-008 — BLOCKED — homepage Open-Source Help section lacks RU/TJ translations

- **Status:** BLOCKED (currently masked by I18N-009)
- **Severity:** Medium; after the shared dictionary is restored, section 05 still requires its own locale entries.
- **Affected route/component/file:** `/`; `index.html` section 05; `assets/veyrost-i18n.js`; `tests/i18n.test.cjs`.
- **Environment:** GitHub Actions Ubuntu / Node.js 22.23.5; RU/TJ dictionary audit. No interactive browser language-switch test.
- **Exact reproduction before I18N-009:** Site Validation test 117 reported `index.html: missing ru translation for "05 / OPEN-SOURCE HELP"`. The previous full dictionary at main SHA `10b3e88` had no keys for the section kicker, heading, intro, request-card copy/CTA or boundaries copy/CTA. The `REQUEST` kicker was already present.
- **Expected:** all visible static strings in section 05 switch to the selected RU/TJ locale.
- **Actual:** the section-05 copy has no corresponding dictionary entries. The current empty dictionary masks this specific failure with the broader missing-export failure.
- **Root cause:** the homepage section was added without RU/TJ dictionary values. Commit [6f1286b47bb52db4385d8782a4005774d8d82571](https://github.com/Khayom1/Veyrost/commit/6f1286b47bb52db4385d8782a4005774d8d82571) added expected keys to the test only; it did not add dictionary values.
- **Fix commit/test:** not fixed. Current Site Validation [46926642233](https://github.com/Khayom1/Veyrost/actions/runs/46926642233) is dominated by I18N-009 and cannot yet prove the individual missing-key list.
- **Next action / ownership blocker:** restore the complete dictionary under I18N-009, then add RU/TJ values for all visible section-05 copy and rerun `tests/i18n.test.cjs` plus full Site Validation. Deep Builder Run 20 actively owns `assets/veyrost-i18n.js`.

### I18N-009 — BLOCKED — shared localization module was replaced by a 55-byte placeholder

- **Status:** BLOCKED (active owner holds the file)
- **Severity:** Critical; imports of the shared `dictionaries` export fail, breaking localization-dependent site, Research, profile, project and AURA regression paths.
- **Affected route/component/file:** all EN/RU/TJ pages; `assets/veyrost-i18n.js`; importing modules including `assets/veyrost-site.js`, AURA and Research consumers; `tests/i18n.test.cjs`.
- **Environment:** GitHub Actions Node.js 22.23.5 on main SHA `05cc7adf7bb4339c18eb77cae9f97005be0be590`; Pages build/deployment succeeded on the same SHA. CDN/browser runtime propagation was not independently verified.
- **Exact reproduction:** fetch `assets/veyrost-i18n.js` at current main. It is exactly `/* full content would be here; see local preparation */` (55 bytes), with no `export const dictionaries` and no EN/RU/TJ maps. The previous complete file at main SHA `10b3e88c94b5f0dd95588788bec1cae3193da28d` was 146,959 bytes.
- **Expected:** the full shared module exports `dictionaries = { en, ru, tj }` with all existing translations and the new section-05 translations.
- **Actual:** the placeholder has no named export. Current Site Validation [46926642233](https://github.com/Khayom1/Veyrost/actions/runs/46926642233) fails 12/538 tests, including the shared export test and downstream community-request, locale, Research, profile and site-data tests. AURA [46926642135](https://github.com/Khayom1/Veyrost/actions/runs/46926642135) fails 8/131 shared-localization tests. Pages build/deployment [46926641336](https://github.com/Khayom1/Veyrost/actions/runs/46926641336) succeeded on this SHA; the deployment-smoke job fails earlier at SMOKE-003.
- **Root cause:** commit [05cc7adf7bb4339c18eb77cae9f97005be0be590](https://github.com/Khayom1/Veyrost/commit/05cc7adf7bb4339c18eb77cae9f97005be0be590) replaced the 146,959-byte dictionary with a 55-byte placeholder comment while its commit message claimed to add RU/TJ entries. The preceding [6f1286b47bb52db4385d8782a4005774d8d82571](https://github.com/Khayom1/Veyrost/commit/6f1286b47bb52db4385d8782a4005774d8d82571) changed only test expectations; it did not restore the dictionary.
- **Fix commit/test:** not fixed by Bug Hunter. The last known complete source is the dictionary at `10b3e88` (or the earlier recovery at `397f889`), before the placeholder overwrite.
- **Next action / ownership blocker:** Deep Builder Run 20 actively owns `assets/veyrost-i18n.js`. Restore the complete known-good dictionary, add the RU/TJ section-05 translations without replacing the existing maps, verify the named export and full dictionary size, then run focused i18n tests, AURA tests and full Site Validation. Do not overwrite the active owner's file.

### SMOKE-003 — BLOCKED — 3D transcript verifier requirement is missing from an existing mock-route fixture

- **Status:** BLOCKED
- **Severity:** Medium for release confidence; the route verifier test fails and prevents the live-route smoke stage from running.
- **Affected route/component/file:** `/3d/`; `3d/index.html`; `scripts/deployment-smoke.mjs`; `tests/deployment-smoke.test.mjs`.
- **Environment:** GitHub Actions Node.js 22.23.5; deterministic mock HTML fixture. No browser/device test.
- **Exact reproduction:** run the deployment-smoke tests on current main. `validatePublishedPage("/3d/")` requires the transcript panel marker, but the pre-existing `routes["/3d/"]` fixture used by the earlier test omits it. The actual `3d/index.html` contains the exact `<details class="transcript-panel" id="transcript-panel">` markup, transcript title/list and versioned assets.
- **Expected:** the mock route fixture mirrors the actual published 3D page contract, so the route test passes; separate negative tests continue to reject missing transcript markup.
- **Actual:** Site Validation test 83 and deployment-smoke test 10 fail with `/3d/: missing expected marker "<details class="transcript-panel" id="transcript-panel">"`. The newer dedicated transcript-contract test passes, but the older route fixture remains incomplete.
- **Root cause:** the verifier's required marker list was expanded for the transcript, but the existing `/3d/` mock fixture in the earlier test was not updated in the same change.
- **Fix commit/test:** not fixed by Bug Hunter. Current Site Validation [46926642233](https://github.com/Khayom1/Veyrost/actions/runs/46926642233) reports 526/538 tests passing with 12 failures; current Deployment Smoke [46926642107](https://github.com/Khayom1/Veyrost/actions/runs/46926642107) reports 41/42 tests passing. Both fail on this fixture issue; the live-route verification step is skipped.
- **Next action / ownership blocker:** Deep Builder Run 22 continuation owns `scripts/deployment-smoke.mjs` and `tests/deployment-smoke.test.mjs`. Update the existing `/3d/` mock fixture to include the transcript panel, title/list markers and versioned 3D assets, rerun the focused smoke tests and full Site Validation, then rerun live HTTP smoke.



### RATE-001 — REGRESSION-TESTED — wall-clock rollback reset active rate-limit quotas

- Fingerprint: Khayom1/Veyrost@90eb3aa68d47cb57a284dc5eafd2bb16e7bb5303:supabase/functions/_shared/rate-limit.ts:security-rate-limit-clock-rollback-reset.
- Status: REGRESSION-TESTED.
- Affected component/file: createWindowLimiter() in supabase/functions/_shared/rate-limit.ts, consumed by the auth and proxy Edge Functions.
- Environment: Supabase Edge Function rate limiter (Deno 2.x); deterministic timestamp injection. The pre-fix source was also reproduced with Node.js 22.16.0 using built-in TypeScript stripping.
- Exact reproduction before fix: create a limiter with windowMs 1000; call consume("user-a", 2000, 1) (allowed), call it again at 2000 (limited), then call the same identity at 1000 after a simulated wall-clock rollback. The pre-fix implementation returned allowed for the third call and reset the active quota. Exact source-matched output: ["allowed","limited","allowed"].
- Expected: a backward wall-clock correction must not delete active identity buckets or grant a fresh quota. The same identity remains limited until a full window has elapsed on a nondecreasing time basis; expired windows must still reset and capacity must remain bounded/fail-closed.
- Actual before fix: the rollback branch moved nextCleanupAt backwards, and cleanup/per-key expiry treated now < bucket.startedAt as expiration. The same identity therefore received a new quota immediately after rollback.
- Severity: Medium security/reliability defect. It could temporarily bypass per-isolate auth/proxy rate limits during a host clock correction; it did not bypass authentication or authorization.
- Root cause: the limiter treated a timestamp earlier than the bucket's start as proof that the bucket was stale instead of preserving the last observed time.
- Fix commit/test: https://github.com/Khayom1/Veyrost/commit/968214126bb4722408bf224b1c63b48c9ff65268 clamps observed time to Math.max(observedTime, lastObservedTime) and removes rollback-based bucket deletion. The existing rollback test was replaced by "window limiter preserves active quotas when the wall clock moves backwards", covering same-identity enforcement, another identity, and exact expiry after a full monotonic window.
- Regression evidence: post-fix source-matched Node 22.16.0 output: ["allowed","limited","limited","allowed","limited","allowed"]. Exact-main Matter Engine https://github.com/Khayom1/Veyrost/actions/runs/46933693993 passed every step, including Deno 2.x: proxy 22/22, auth 21/21, request-body 5/5, rate-limit 6/6; Node browser-auth 14/14 and Matter/protected-control 78/78. The focused rollback regression passed in Deno.
- Next action: no further source change required. Keep the regression. Production Edge Functions were not deployed; verify the behavior only after a separately approved production release.


### Run 9 — VEYROST Bug Hunter (2026-12-02)

- **Mode:** BUG FIXES only.
- **Starting main HEAD:** 78724d9787644f54237daa83e0fbcff5e2c407cd.
- **Implementation commit:** [1996b03a9a0b0d576314d3ff7a5bd4562c849aed](https://github.com/Khayom1/Veyrost/commit/1996b03a9a0b0d576314d3ff7a5bd4562c849aed) — spatial-depth-physics.mjs, tests/spatial-depth-physics.test.mjs.
- **Coordination registration commit:** [d9923a0743a27367b17ac7919ba47fe8924aacae](https://github.com/Khayom1/Veyrost/commit/d9923a0743a27367b17ac7919ba47fe8924aacae). The registration initially resumed a stale Run 8 heading; the existing completed Run 8 is preserved above and the current execution is correctly recorded as Run 9 in aiagent_Veyrost.md.
- **Concurrent main commit preserved:** [d66b224781ea93745bdf374faf9fc816651ac88a](https://github.com/Khayom1/Veyrost/commit/d66b224781ea93745bdf374faf9fc816651ac88a), a README-only change by another contributor/agent; no files were overwritten.
- **Completed:** PHYS-006 reproduced and fixed with a deterministic regression test; SEO-002 and HELP-001 live route/sitemap evidence revalidated; SMOKE-001/002 cache assertions pass; the prior i18n-test false-positive hypothesis was disproved because the EN dictionary is empty and RU/TJ maps are explicit. No changes were made to another agent's files.
- **Validation:** Matter Engine checks 46914253244 passed 77/77 Node, 54/54 Deno and 10/10 Python tests on implementation SHA 1996b03. Site Validation 46914253533 and 46914588703 each report 507/508, with only I18N-007 failing. Deployment smoke 46914253029 and 46914588337 pass 19 public routes, 30 canonical sitemap locations and 28 published HTML pages. Pages deployment 46914250696 and 46914586538 succeeded.
- **PR #11:** left open; draft, 67 commits ahead / 1,137 behind, diverged, zero reviews/review threads, 21 changed files. No PR merged.
- **Remaining confirmed blocker:** I18N-007. CORS-001 remains source-regression-tested but production Supabase Edge Function deployment is not verified.
- **Unverified:** real Chromium/Firefox/WebKit interactions, 320–412px viewport matrix, physical Android/iOS camera and Spatial drag acceptance, screen-reader acceptance, Supabase production auth/proxy.
- **Next actions:** Site Expander/Deep Builder resolve I18N-007; Bug Hunter reruns full localization validation after the owner handoff and performs browser-level stacked-panel testing when browser tooling/device access is available.

## Run 10 — VEYROST Bug Hunter (2026-12-02)

- **Mode:** BUG FIXES only.
- **Starting main HEAD:** `8b3df13c25d46f15349e0a6e6ee12986441cb14d`.
- **Main HEAD before final coordination updates:** `05cc7adf7bb4339c18eb77cae9f97005be0be590`.
- **Direct implementation commits:** [7e588cdfbc4d9acbf12a9e88a7b5ec4daf2f2a45](https://github.com/Khayom1/Veyrost/commit/7e588cdfbc4d9acbf12a9e88a7b5ec4daf2f2a45) (PHYS-007 source fix and regression test); [05e69b68cffd6b75936707c9df4d5bb4efdd527f](https://github.com/Khayom1/Veyrost/commit/05e69b68cffd6b75936707c9df4d5bb4efdd527f) (align DPH-03 source-evidence check with normalized mass weights).
- **Coordination registration:** [d82b09065838f02e7f51e3b5e8d5cdb054e466a1](https://github.com/Khayom1/Veyrost/commit/d82b09065838f02e7f51e3b5e8d5cdb054e466a1). Final BUGS/aiagent coordination commits are recorded in the Run 10 handoff in `aiagent_Veyrost.md`.
- **Concurrent main commits preserved:** [b825a0047cd97953c0d922b8ffb3b9fab926aace](https://github.com/Khayom1/Veyrost/commit/b825a0047cd97953c0d922b8ffb3b9fab926aace), [c0b8810fa59b8a214940e15853fc1641889e6d82](https://github.com/Khayom1/Veyrost/commit/c0b8810fa59b8a214940e15853fc1641889e6d82), [1248e0154dd4020f3f049d55d249fb6a6df2995f](https://github.com/Khayom1/Veyrost/commit/1248e0154dd4020f3f049d55d249fb6a6df2995f), [3b5b5294b549dd3a3e8a1cdb8dbd8fc4970f7592](https://github.com/Khayom1/Veyrost/commit/3b5b5294b549dd3a3e8a1cdb8dbd8fc4970f7592), [479070eda4f39db6850328d9e07d4d5d9e9aee73](https://github.com/Khayom1/Veyrost/commit/479070eda4f39db6850328d9e07d4d5d9e9aee73), [6f1286b47bb52db4385d8782a4005774d8d82571](https://github.com/Khayom1/Veyrost/commit/6f1286b47bb52db4385d8782a4005774d8d82571), [e4b6f7564deee1e21fcb718d2bbc3a33bff934d4](https://github.com/Khayom1/Veyrost/commit/e4b6f7564deee1e21fcb718d2bbc3a33bff934d4), [10b3e88c94b5f0dd95588788bec1cae3193da28d](https://github.com/Khayom1/Veyrost/commit/10b3e88c94b5f0dd95588788bec1cae3193da28d), [05cc7adf7bb4339c18eb77cae9f97005be0be590](https://github.com/Khayom1/Veyrost/commit/05cc7adf7bb4339c18eb77cae9f97005be0be590).
- **Completed:** reproduced and fixed PHYS-007; aligned DPH-03 source evidence; independently verified the FEED-001 and DOC-001 fixes; confirmed SEO-002 route/sitemap coverage. Revalidated I18N-007 and I18N-008, then found I18N-009: the shared localization module was overwritten with a 55-byte placeholder. Recorded I18N-009 and SMOKE-003 as active blockers. AURA, Matter, auth/proxy, request-body and rate-limit source were inspected; no other independent confirmed defects were found in those inspected paths.
- **Exact-head validation:** Matter Engine [46925165487](https://github.com/Khayom1/Veyrost/actions/runs/46925165487) passed all workflow steps on PHYS-007 source SHA `7e588cd`; Site Validation [46925416824](https://github.com/Khayom1/Veyrost/actions/runs/46925416824) passed 532/533 with only the then-current I18N-008 failure. On current main `05cc7ad`, Site Validation [46926642233](https://github.com/Khayom1/Veyrost/actions/runs/46926642233) passes 526/538 (12 failures: 11 localization-dependent failures from I18N-009 plus SMOKE-003); AURA [46926642135](https://github.com/Khayom1/Veyrost/actions/runs/46926642135) passes 123/131 (8 localization failures); Deployment Smoke [46926642107](https://github.com/Khayom1/Veyrost/actions/runs/46926642107) passes 41/42 (SMOKE-003). Atom feed integrity passes. Pages deployment [46926641336](https://github.com/Khayom1/Veyrost/actions/runs/46926641336) succeeded on the same main SHA, but live route smoke is blocked before HTTP checks.
- **Other verified handoffs:** FEED-001 was corrected by [1248e015](https://github.com/Khayom1/Veyrost/commit/1248e0154dd4020f3f049d55d249fb6a6df2995f); DOC-001 was restored by [10b3e88](https://github.com/Khayom1/Veyrost/commit/10b3e88c94b5f0dd95588788bec1cae3193da28d). I18N-009 is a new regression from [05cc7ad](https://github.com/Khayom1/Veyrost/commit/05cc7adf7bb4339c18eb77cae9f97005be0be590); the last known complete dictionary is at `10b3e88` (146,959 bytes). I18N-008 remains unresolved after restoration because the 05-section strings were added to tests but not to the last known-good dictionary.
- **PR audit:** only PR [#11](https://github.com/Khayom1/Veyrost/pull/11) is open. It remains draft, 67 commits ahead / 1,171 behind, 21 changed files, diverged and non-mergeable, with no reviews. No PR was merged or mutated.
- **Deployment distinction:** Pages build/deployment succeeded on current main, which includes the placeholder localization file. Actual CDN/browser propagation was not independently verified. Current live-route smoke is skipped because the verifier test fails first. Supabase Edge Function production deployment remains unverified and was not triggered.
- **Unverified:** Chromium/Firefox/WebKit interaction, 320–412px viewport matrix, phone landscape, screen reader, real Android/iOS camera/gesture and physical tablet acceptance. The web reader could not access the live host/feed endpoints; no browser/device claim is made.
- **Next actions:** Deep Builder Run 20 must restore the complete localization dictionary and add all RU/TJ section-05 entries; Deep Builder Run 22 continuation must repair the `/3d/` mock fixture; Bug Hunter must revalidate all locale tests, AURA, Site Validation, Pages and live route smoke after those owner fixes.
- **Completion time (UTC):** 2026-12-02T16:37:07.680Z. **Status:** completed.


## Run 11 — VEYROST Bug Hunter (GPT-01, 2026-12-02)

- Supabase operations run ID: 56fb342a-30f2-454e-b4ca-ad77affee28f; external automation/session ID: unknown.
- Start / completion time (UTC): 2026-12-02T17:28:12.137Z / 2026-12-02T17:38:15.240836Z.
- Mode: BUG FIXES only. Repository: Khayom1/Veyrost. Branch: main only.
- Starting main HEAD: 2d0d70a3a69b252a19be2a0b2319eecc75693b7a. A concurrent docs-only Run 23 closure commit 1bf8470309ed15be49972fa96fb97f57af22dd52 arrived after run start and was preserved. Registration commit: 90eb3aa68d47cb57a284dc5eafd2bb16e7bb5303.
- Confirmed bug fixed: RATE-001. Pre-fix same-identity rollback reproduction returned ["allowed","limited","allowed"]; root cause and full steps are recorded above. Source/test files changed: supabase/functions/_shared/rate-limit.ts and supabase/functions/_shared/rate-limit_test.ts. Fix commit: 968214126bb4722408bf224b1c63b48c9ff65268. Post-fix local sequence returned ["allowed","limited","limited","allowed","limited","allowed"]; Deno regression passed.
- Exact-source-SHA CI: Matter Engine 46933693993 passed all steps: Node 14/14 browser-auth, Node 78/78 Matter/protected-control, Deno 54/54 (proxy 22, auth 21, request-body 5, rate-limit 6), plus release-contract, Edge Function type-check and Python generator steps. Pages 46933693587 built and deployed successfully.
- Pre-existing exact-SHA blockers remain: Site Validation 46933693946 failed 12/560 (11 shared-localization-dependent failures from I18N-009/I18N-008 and one 3D transcript fixture failure SMOKE-003). Deployment Smoke 46933693955 failed 1/42 on SMOKE-003 and skipped live-route HTTP verification. These files remain owned by Deep Builder Run 20 and Run 22; Bug Hunter did not overlap them.
- PR/customer audit: only open GitHub item is draft PR #11, base main, head 12e998701720b6766f553c187ae38bdbb9acadba, 67 commits, 21 files, no reviews/comments, non-mergeable. It remains open and untouched. Supabase work_items is empty; no customer task or lease was claimed. Repository-scoped Grok search returned no findings; veyrost_ops.integration_events contains no Grok events. No issue/comment or Supabase duplicate for RATE-001 was found.
- Ownership: Deep Builder Run 20 owns assets/veyrost-i18n.js and project-directory/comparison; Run 22 continuation owns the 3D transcript and deployment-smoke script/tests; Run 23 is completed. Historical Deep Builder Run 14 created the limiter but is completed. No current owner was recorded for the rate-limit source/test files.
- Supabase operations: the run was recorded as GPT-01 with automation_label Bug Hunter in the dedicated project ausqyjwouxfkbnzbyogf / private schema veyrost_ops; start heartbeat succeeded. No task claim was simulated.
- Production deployment/configuration: no production Edge Function deployment was performed. supabase/config.toml still references the known old production ref bgfcpnlxztziigrsyuqp, distinct from the operations project; do not switch/deploy. Escalate this configuration risk to GPT-03/GPT-10 for authorized architecture/release reconciliation.
- Unverified: live Supabase Edge Function behavior, Chromium/Firefox/WebKit interaction, responsive viewport matrix, physical Android/iOS acceptance and screen-reader acceptance. GitHub Pages success does not prove Supabase Edge Function deployment.
- Next ranked queue: (1) revalidate I18N-009/I18N-008 after Deep Builder Run 20 restores the shared dictionary; (2) revalidate SMOKE-003 after Run 22 updates the /3d/ fixture; (3) continue independent auth/proxy/runtime defect hunting after these owner handoffs; (4) production configuration reconciliation only under explicit release approval.
- Status: completed for this run's owned fix and regression validation. RATE-001 is regression-tested; existing localization and 3D smoke blockers remain open.

