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

### PROXY-001 — FIXED — non-default HTTPS port bypasses upstream host allowlist

- **Affected route/component/file:** `POST /functions/v1/veyrost-proxy`; `supabase/functions/veyrost-proxy/proxy-core.ts`, `validHttps()` and subsequent upstream host dispatch.
- **Environment:** Supabase Edge Function (Deno); authenticated request with valid project publishable key; any client. Physical-device/browser execution is not required for this server-side path and has not been performed.
- **Exact reproduction:** send a valid authenticated proxy payload with `target: "https://api.deepseek.com:8443/chat/completions"`, `method: "POST"`, and a configured `DEEPSEEK_API_KEY`. The current validator accepts the URL because it checks HTTPS, credentials and hostname but not `URL.port`; host dispatch then accepts the hostname/path and invokes the upstream fetch on port 8443. The same gap affects the other allowlisted upstream hosts.
- **Expected:** only the default HTTPS service port (443) is reachable through the fixed upstream allowlist; non-default ports must be rejected before any upstream request.
- **Actual:** non-default HTTPS ports on an allowlisted hostname pass validation and are forwarded.
- **Severity:** medium security-boundary bypass; broadens outbound access beyond the intended service origin.
- **Root cause:** `validHttps()` does not reject a non-empty `URL.port`, while later allowlist checks compare only `URL.hostname` and `pathname`.
- **Evidence:** current source at starting HEAD `7af31e3e14867836334febe0b903cdf71b3829d3`; deterministic source-path trace above. Regression test and runtime CI are pending.
- **Fix commit/test:** [ec9a3eb68caa3e917bddb190845884fa35c23d13](https://github.com/Khayom1/Veyrost/commit/ec9a3eb68caa3e917bddb190845884fa35c23d13); Deno regression tests added for all six upstream hosts, nested Jina URLs, and explicit default port 443. CI is pending.
- **Next action:** confirm the Matter Engine workflow passes before marking REGRESSION-TESTED; deploy the Supabase proxy separately after the production release gate is satisfied.


## Run 1 — initial baseline

- **Status:** in_progress
- **Mode:** BUG FIXES only
- **Starting main HEAD:** `5df7f79b8ba461e43e5f7bb83d07110befb8b3ce`
- **Open PRs discovered:** PR #11 (draft, base main); full diff/review/check audit pending.
- **Known unverified areas:** physical Android/iOS hardware; browser engines not available in this GitHub-only inspection; production Supabase Edge Function runtime may differ from source until deployment is verified.
- **Next action:** inspect PR #11 and current source; record only reproducible defects with route/component/file, environment, reproduction, expected/actual behavior, severity, root cause, test and next action.

### CORS-001 — CONFIRMED — malformed explicit origin allowlist becomes wildcard

- **Affected route/component/file:** `POST /functions/v1/veyrost-auth` in `supabase/functions/veyrost-auth/auth-core.ts`; `POST /functions/v1/veyrost-proxy` in `supabase/functions/veyrost-proxy/proxy-core.ts`.
- **Environment:** Supabase Edge Functions (Deno) when `VEYROST_ALLOWED_ORIGINS` is set to a non-empty delimiter-only value such as `,` or ` , `.
- **Exact reproduction:** configure `VEYROST_ALLOWED_ORIGINS=,`; send either endpoint a request with `Origin: https://evil.example` and otherwise valid request credentials/body. Both allowlist parsers filter the entries to an empty array and then return `*` instead of rejecting the origin.
- **Expected:** a malformed explicit allowlist must fail closed; an origin not present in a non-empty allowlist must receive 403 and no upstream/auth call.
- **Actual:** an empty parsed list is treated as wildcard CORS, so the origin check accepts any origin.
- **Severity:** medium security-configuration bypass; CORS is not authentication, but this defeats the configured browser-origin boundary.
- **Root cause:** both CORS helpers use `!list.length ? "*" : ...` after parsing, conflating an invalid configured list with an intentional wildcard policy.
- **Evidence:** current source at main HEAD `ec9a3eb68caa3e917bddb190845884fa35c23d13`; exact parser and branch path in both Edge Function files. Regression tests pending.
- **Fix commit/test:** pending.
- **Next action:** preserve defaults only when the environment value is unset/blank; treat non-empty malformed values as an empty deny-all list; add auth and proxy regression tests proving 403 and zero upstream calls.

## Run 2 — Bug Hunter

- **Status:** in_progress
- **Mode:** BUG FIXES only
- **Start time (UTC):** 2026-12-02T09:25:44.236Z
- **Starting main HEAD:** `7af31e3e14867836334febe0b903cdf71b3829d3`
- **Open PRs:** none found at start.
- **Ownership boundary:** proxy-core and proxy Deno tests only; Global Growth's active SEO/content files and Mobile Interface Repair's completed mobile/Spatial Lab files are excluded.
- **Confirmed findings:** PROXY-001; source correction and regression validation pending.
- **Next action:** fix the validator, add regression tests, run relevant CI, then update this entry with exact commit and checks.
