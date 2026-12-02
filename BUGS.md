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

No unresolved confirmed defects remain in the auth/proxy code paths audited in Bug Hunter run 2. This is not a claim that the entire website is bug-free; the full route × locale × viewport × browser matrix and physical-device acceptance remain unverified.

## Resolved defect entries

### PROXY-001 — REGRESSION-TESTED — non-default HTTPS port bypasses upstream host allowlist

- **Affected route/component/file:** `POST /functions/v1/veyrost-proxy`; `supabase/functions/veyrost-proxy/proxy-core.ts`, `validHttps()` and subsequent upstream host dispatch.
- **Environment:** Supabase Edge Function (Deno); authenticated request with valid project publishable key; any client. Physical-device/browser execution is not required for this server-side path and has not been performed.
- **Exact reproduction before fix:** send a valid authenticated proxy payload with `target: "https://api.deepseek.com:8443/chat/completions"`, `method: "POST"`, and a configured `DEEPSEEK_API_KEY`. The old validator accepted the URL because it checked HTTPS, credentials and hostname but not `URL.port`; host dispatch then invoked the upstream fetch on port 8443. The same gap affected all allowlisted upstream hosts.
- **Expected:** only the default HTTPS service port (443) is reachable through the fixed upstream allowlist; non-default ports must be rejected before any upstream request.
- **Actual before fix:** non-default HTTPS ports on an allowlisted hostname passed validation and were forwarded.
- **Severity:** medium security-boundary bypass; broadened outbound access beyond the intended service origin.
- **Root cause:** `validHttps()` did not reject a non-empty `URL.port`, while later allowlist checks compared only `URL.hostname` and `pathname`.
- **Fix commit/test:** [ec9a3eb68caa3e917bddb190845884fa35c23d13](https://github.com/Khayom1/Veyrost/commit/ec9a3eb68caa3e917bddb190845884fa35c23d13) rejects non-empty `URL.port`; [525e904ca17e3c7f9ac28e285b16c34ab27376e5](https://github.com/Khayom1/Veyrost/commit/525e904ca17e3c7f9ac28e285b16c34ab27376e5) corrects the nested-Jina expected error. The final [Matter Engine run 46852672502](https://github.com/Khayom1/Veyrost/actions/runs/46852672502) passed all 46 Deno tests, including 20 proxy tests for all allowlisted hosts, nested Jina URLs and explicit default port 443.
- **Next action:** deploy the updated Supabase proxy through the protected production release workflow; remote production behavior is not yet verified.

### CORS-001 — REGRESSION-TESTED — malformed explicit origin allowlist became wildcard

- **Affected route/component/file:** `POST /functions/v1/veyrost-auth` in `supabase/functions/veyrost-auth/auth-core.ts`; `POST /functions/v1/veyrost-proxy` in `supabase/functions/veyrost-proxy/proxy-core.ts`.
- **Environment:** Supabase Edge Functions (Deno) when `VEYROST_ALLOWED_ORIGINS` is set to a non-empty delimiter-only value such as `,` or ` , `.
- **Exact reproduction before fix:** configure `VEYROST_ALLOWED_ORIGINS=,`; send either endpoint a request with `Origin: https://evil.example` and otherwise valid request credentials/body. Both allowlist parsers filtered the entries to an empty array and returned `*` instead of rejecting the origin.
- **Expected:** a malformed explicit allowlist fails closed; an origin not present in the configured list receives 403 and no auth/upstream call. An unset or whitespace-only value continues to use the documented defaults.
- **Actual before fix:** an empty parsed list was treated as wildcard CORS.
- **Severity:** medium security-configuration bypass; CORS is not authentication, but the intended browser-origin boundary was defeated.
- **Root cause:** both CORS helpers used `!list.length ? "*" : ...` after parsing, conflating an invalid configured list with an intentional wildcard policy.
- **Fix commit/test:** [8808ac3dfdac41712dae9e85f02dcc61f4d1867c](https://github.com/Khayom1/Veyrost/commit/8808ac3dfdac41712dae9e85f02dcc61f4d1867c) fails closed on malformed explicit lists; [2e6944c4de87401929adfeca078c8cde8f8ec58c](https://github.com/Khayom1/Veyrost/commit/2e6944c4de87401929adfeca078c8cde8f8ec58c) adds blank-configuration fallback regressions. The final [Matter Engine run 46852672502](https://github.com/Khayom1/Veyrost/actions/runs/46852672502) passed all 46 Deno tests, including auth/proxy tests for comma-only rejection and blank-value default fallback.
- **Next action:** deploy both updated Supabase Edge Functions through the protected production release workflow; remote production behavior is not yet verified.

### AUTH-001 — REGRESSION-TESTED — sign-out hid failed server-side session revocation

- **Affected route/component/file:** `POST /functions/v1/veyrost-auth`, action `sign_out`; `supabase/functions/veyrost-auth/auth-core.ts`; client integration in `assets/veyrost-backend.js` and `tests/veyrost-backend-client.test.cjs`.
- **Environment:** Supabase Edge Function (Deno) and browser client. No physical device was required or tested.
- **Exact reproduction before fix:** send a valid `sign_out` request containing an access token; make the Supabase logout endpoint return HTTP 503 or make `fetchImpl` throw. The old handler ignored the upstream response status, swallowed network errors and returned `{ok:true}` with HTTP 200.
- **Expected:** when an access token is supplied, report successful sign-out only if Supabase confirms revocation; return a safe 502 error for upstream HTTP or network failure. The client must keep its local session cleared even when remote revocation fails.
- **Actual before fix:** upstream logout failure was silently discarded and the caller received false-success.
- **Severity:** medium security/session-integrity defect; the caller could not distinguish successful server-side revocation from a still-valid remote session.
- **Root cause:** `sign_out` awaited `fetchImpl` without checking `upstream.ok`, caught exceptions with an empty catch, then unconditionally returned success.
- **Fix commit/test:** [adadd88723e736d667164f171751c992f655d114](https://github.com/Khayom1/Veyrost/commit/adadd88723e736d667164f171751c992f655d114) now returns generic 502 errors for upstream HTTP and network failures and only reports success after an OK response. Three Deno tests cover 204 success, HTTP 503 and network failure. [a24f9a07e1e973c4fc0ad7c786ff5ec2f72cccdf](https://github.com/Khayom1/Veyrost/commit/a24f9a07e1e973c4fc0ad7c786ff5ec2f72cccdf) adds a client regression proving the in-memory session remains cleared when remote revocation fails. [Matter Engine run 46852672502](https://github.com/Khayom1/Veyrost/actions/runs/46852672502) passed 15 auth Deno tests; [Site validation run 46853342765](https://github.com/Khayom1/Veyrost/actions/runs/46853342765) passed 427/427 repository tests, including the client regression.
- **Next action:** deploy the updated auth Edge Function through the protected production release workflow and verify remote revocation behavior.

### 3D-CI-001 — REGRESSION-TESTED — cable-evidence test used a malformed newline regex

- **Affected route/component/file:** CI test `tests/veyrost-3d-status.test.cjs`, checking source evidence in `scripts/project-status.mjs` for the seven-cable sequence.
- **Environment:** Node.js GitHub Actions; no browser/device dependency.
- **Exact reproduction before fix:** run the status test or the 3D/site-validation workflows after the shared seven-cable evidence rows were introduced. The old regex literal `/CREW-06[^\\n]*WIRE_CONNECTIONS/` and its SIM counterpart excluded the letter `n` and backslash rather than matching a line boundary, so labels containing `n` prevented the evidence assertion from reaching `WIRE_CONNECTIONS`.
- **Expected:** the evidence test matches the intended source row and validates the shared timing contract.
- **Actual before fix:** the 3D workflow failed 54/55 and site validation failed 426/427 on the source-evidence assertion, despite the implementation and dedicated sequence tests passing.
- **Severity:** medium CI reliability defect; blocked the 3D and site-validation workflows.
- **Root cause:** an over-escaped character class in a JavaScript regex literal.
- **Fix commit/test:** fixed by VEYROST Deep Builder run 16, not by Bug Hunter, in [f024b4e49babc1b2b362ec8f402b2f00ab6ed9c6](https://github.com/Khayom1/Veyrost/commit/f024b4e49babc1b2b362ec8f402b2f00ab6ed9c6). Final [3D workflow 46853342869](https://github.com/Khayom1/Veyrost/actions/runs/46853342869) passed 86/86 asset/sequence/IK/quality/localization tests and 55/55 page/runtime tests; [Site validation 46853342765](https://github.com/Khayom1/Veyrost/actions/runs/46853342765) passed 427/427.
- **Next action:** no further code action in this entry; continue cross-agent regression monitoring without editing the active owner's 3D files.

## Run history

### Run 1 — initial baseline (superseded by run 2)

- **Status:** initial registration only; no completed audit or implementation was claimed.
- **Mode:** BUG FIXES only.
- **Starting main HEAD:** `5df7f79b8ba461e43e5f7bb83d07110befb8b3ce`.
- **Open PRs discovered:** PR #11 (draft, base main); full diff/review/check audit was not completed by this initial registration.
- **Known unverified areas:** physical Android/iOS hardware; browser engines were not available in that GitHub-only inspection; production Supabase Edge Function runtime may differ from source until deployment is verified.
- **Next action at registration:** inspect PR #11 and current source; record only reproducible defects with exact environment, reproduction, expected/actual behavior, severity, root cause, test and next action.

### Run 2 — VEYROST Bug Hunter

- **Status:** completed.
- **Mode:** BUG FIXES only.
- **Run/session ID:** unknown.
- **Start time (UTC):** 2026-12-02T09:25:18.636Z.
- **Starting main HEAD:** `fc7ca357ddabcf1d877d9ff8821aa4fd7abd4f9f`.
- **Ending implementation HEAD before this final handoff commit:** `e4a93fbe55f720a0d174621306db59cf3d6f8422`.
- **Confirmed defects fixed and regression-tested:** PROXY-001, CORS-001 and AUTH-001.
- **Cross-agent CI defect:** 3D-CI-001 was identified and recorded; the active VEYROST Deep Builder run 16 corrected it in `f024b4e...`. Bug Hunter did not edit the 3D owner's files.
- **Bug Hunter project commits:** `ec9a3eb68caa3e917bddb190845884fa35c23d13`, `8808ac3dfdac41712dae9e85f02dcc61f4d1867c`, `adadd88723e736d667164f171751c992f655d114`.
- **Bug Hunter regression-test commits:** `525e904ca17e3c7f9ac28e285b16c34ab27376e5`, `2e6944c4de87401929adfeca078c8cde8f8ec58c`, `a24f9a07e1e973c4fc0ad7c786ff5ec2f72cccdf`.
- **Bug Hunter coordination/ledger commits before this final handoff:** `7af31e3e14867836334febe0b903cdf71b3829d3`, `dfd8a435d6876114710702cef630aeb22e7373a0`, `e55de1bb5b55253d58614913d876e21a8443cbf2`, `f417fd4405d9edf04363ddd4e39594c4710f5c40`, `b091ca31dbacddd5771a285c1021266590ab587d`, `8017df9eabfdf08c06b80d39770f6ef1c4687848`, `51eb42c7c2a09be7f03a06e9524e9d3343a30778`, `982ad674efdd971269a973497fcc63a3bd1c54b2`.
- **Matter Engine validation:** [run 46852672502](https://github.com/Khayom1/Veyrost/actions/runs/46852672502) passed 70 Node tests and 46 Deno tests (20 proxy, 15 auth, 5 bounded-body, 6 rate-limit). The new auth client failure-state regression was included in the later full site suite.
- **Full site validation:** [run 46853342765](https://github.com/Khayom1/Veyrost/actions/runs/46853342765) passed 427/427 Node tests and the workflow's syntax, HTML/CSS, localization, SEO, link and sitemap checks.
- **3D validation:** [run 46853342869](https://github.com/Khayom1/Veyrost/actions/runs/46853342869) passed 86/86 asset/sequence/IK/quality/localization tests and 55/55 page/runtime tests. The regex failure in 3D-CI-001 was fixed by the active Deep Builder.
- **Deployment smoke:** [run 46853342898](https://github.com/Khayom1/Veyrost/actions/runs/46853342898) passed 26/26 checks; verified 12 public routes, 23 public and 1 private repository records, 19 sitemap locations and 17 published HTML pages.
- **GitHub Pages deployment:** [run 46853340874](https://github.com/Khayom1/Veyrost/actions/runs/46853340874) passed. Live homepage, `/spatial.html` and `/3d/` were opened after deployment. The web page reader does not execute JavaScript; `person.html` and `person-ru.html` could not be opened by that reader, although the deployment smoke route checks passed.
- **Earlier failed checks and corrections:** Matter Engine run [46851035825](https://github.com/Khayom1/Veyrost/actions/runs/46851035825) had 38 passed / 1 failed because the nested-Jina test expected `target_not_allowed` instead of the correct `jina_target_not_allowed`; corrected in `525e904...`. 3D run [46853192463](https://github.com/Khayom1/Veyrost/actions/runs/46853192463) and site validation [46853192479](https://github.com/Khayom1/Veyrost/actions/runs/46853192479) failed on 3D-CI-001; Deep Builder corrected the regex in `f024b4e...`, and final workflows passed.
- **Open PR audit:** PR #11, `feat(spatial): complete phases 1-5 interaction and repair`, remains open and draft. Base `main`; head `fix/aura-pause-layout-and-spatial-loop`; 67 commits ahead / 971 behind; branches diverged; mergeable=false; 21 changed files (+1,656/-237); zero reviews; head checks last completed 2026-11-12 and are stale. Classification: useful but blocked/stale and overlapping Spatial Lab/Matter/service-crew ownership. It was not updated, merged or closed. No PRs were merged.
- **Production deployment blocker:** Supabase Edge Function source fixes are committed and Deno-tested but have not been deployed remotely. The GitHub connection does not expose environment-secret APIs, so the presence of `SUPABASE_ACCESS_TOKEN` and production reviewer rules could not be verified. Do not claim remote auth/proxy runtime acceptance.
- **Coverage limits:** no physical Android/iOS test; no real interactive browser automation or exhaustive route × locale × viewport matrix in this run. Live web parsing is static and does not execute the client-side robot or language-switch interactions. The run focused on auth/proxy server paths and cross-agent CI failures; the full site remains subject to further bug-hunting runs.
- **Next actions:** configure and approve the protected production Supabase environment, deploy `veyrost-auth` and `veyrost-proxy`, verify remote sign-out and upstream allowlist behavior, then continue the full-site mobile/desktop/localization/robot runtime bug audit without overlapping active owners.
