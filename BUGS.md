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

Run 8 fixed PHYS-001 through PHYS-005 in the unclaimed Spatial Lab depth solver and TEST-001 in the i18n regression contract. Matter Engine passed 76/76 on source HEAD f07735ab; Site Validation passed 505/505 on 1145c0dd; AURA Engine, deployment smoke and GitHub Pages deployment also passed. Global Growth and Deep Builder resolved I18N-003/004/005/006 and SMOKE-001/002; Deep Builder Run 21 resolved HELP-001 and HELP-003. HELP-002 is WONT-FIX because the deployed Contact page links to the localized Request Help routes. The only open tracked finding is SEO-002: the three deployed Request Help locale pages are not yet listed in sitemap or deployment smoke, pending Growth handoff. DEPLOY-003 is WONT-FIX: the downloaded GitHub Pages artifact contains the Contact CTA and Company section that the web-reader snapshot omitted. PR #11 remains draft, diverged and unreviewed. Physical-device/browser acceptance and Supabase production auth/proxy remain unverified.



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

### SEO-002 — REGRESSION-TESTED — public Request Help locale routes are missing from sitemap and deployment smoke

- **Status:** REGRESSION-TESTED
- **Affected route/component/file:** `request-help.html`, `request-help-ru.html`, `request-help-tg.html`, `sitemap.xml`, `scripts/deployment-smoke.mjs`, `tests/deployment-smoke.test.mjs`.
- **Environment:** production site routes EN/RU/TJ; source main HEAD 1145c0dd; sitemap and smoke inventories.
- **Exact reproduction:** inspect the three public Request Help pages, then search the current sitemap and smoke route list for `request-help`.
- **Expected:** every published public canonical route is listed in the sitemap and included in HTTP deployment smoke.
- **Actual:** all three pages have canonical/hreflang and a Contact entry point, but none appears in the 27 sitemap locations or the 16-route smoke inventory.
- **Severity:** low-to-medium — search discovery and deployment verification gap; the pages are still linked from Contact.
- **Root cause:** route publication completed in Deep Builder Run 21, while the Growth-owned sitemap/smoke follow-up remained pending.
- **Fix commit/test:** no fix yet. The existing Contact route regression passes in the 505/505 Site Validation run; deployment smoke 46903070804 passes its current 16 routes but does not cover these pages.
- **Next action:** Global Growth should add EN/RU/TJ Request Help URLs to sitemap, route inventory and smoke tests, then verify HTTP 200 after Pages deployment.

- **Pages artifact revalidation:** Inspection of the deployed `github-pages` artifact (ID `15618070638`) confirms the three route files are published, but its `sitemap.xml` still has 27 locations and no Request Help entries, and the deployment smoke list still omits all three. This is a discoverability/verification gap, not a missing deployed file.
- **Run 9 exact-main closure evidence:** Growth implementation commits [4c97dda83d7f97780613294f9ad9e264bd0047b8](https://github.com/Khayom1/Veyrost/commit/4c97dda83d7f97780613294f9ad9e264bd0047b8) and [903d0d32498da50a4688a137352f580e95b39d54](https://github.com/Khayom1/Veyrost/commit/903d0d32498da50a4688a137352f580e95b39d54) add the EN/RU/TJ URLs to sitemap, SEO contract and smoke inventory. [Smoke 46912192190](https://github.com/Khayom1/Veyrost/actions/runs/46912192190) and [Smoke 46914588337](https://github.com/Khayom1/Veyrost/actions/runs/46914588337) each verify 19 public routes, 30 canonical sitemap locations and 28 published HTML pages; each Request Help locale returns HTTP 200 and passes 24 assertions. The web reader still cannot open these pages directly, so browser acceptance remains unverified.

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

### I18N-007 — BLOCKED — homepage Principles teaser lacks Russian and Tajik translations

- **Status:** BLOCKED
- **Severity:** Medium; the homepage falls back to English for part of the Principles section when RU or TJ is selected.
- **Affected route/component/file:** /; index.html section 04; assets/veyrost-i18n.js; tests/i18n.test.cjs.
- **Environment:** GitHub Actions Ubuntu / Node.js 22.23.5; RU and TJ dictionaries. Live homepage source is published, but no interactive language-switch browser test was available.
- **Exact reproduction:** Run node --test tests/i18n.test.cjs or Site Validation. Test 96 fails first with index.html: missing ru translation for "04 / PRINCIPLES". Source/dictionary inspection also confirms missing RU/TJ keys for "Short operating principles that guide product decisions across the VEYROST ecosystem." and "VIEW ALL ENGINEERING PRINCIPLES ↗". The card headings and descriptions already have RU/TJ values.
- **Expected:** Every visible static string in the Principles teaser changes to the selected RU/TJ locale.
- **Actual:** Those three strings remain English; the test aborts on the first missing RU key.
- **Root cause:** The homepage teaser uses shorter/different copy keys than the translated Company Engineering Principles section and those keys were not added to either locale dictionary.
- **Fix commit/test:** Not fixed. [Site Validation 46914253533](https://github.com/Khayom1/Veyrost/actions/runs/46914253533) and [46914588703](https://github.com/Khayom1/Veyrost/actions/runs/46914588703) each report 507/508 tests passing and the same test-96 failure. The failure is a real localization defect, not a test parser error.
- **Next action / ownership blocker:** The latest Growth handoff identifies the homepage change as an unregistered Site Expander change; Deep Builder Run 20 owns assets/veyrost-i18n.js. Do not overwrite either agent's work. Site Expander must register its ownership or Deep Builder must take an explicit non-overlapping handoff, add the RU/TJ values and rerun the i18n test plus full Site Validation.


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
