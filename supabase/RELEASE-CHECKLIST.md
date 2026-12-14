# Supabase production release checklist

Use this checklist for the two Edge Functions. The corporate website is served at https://veyrost.com. Keep the repository public. See [current release gates](../PROJECT-STATUS.md).

## Customer order portal

- [ ] Reconcile the customer-order migration by name and schema, not filename alone: the tracked file is `20261204230000_create_customer_order_portal.sql`, while the live migration history reports `20261204183130 create_customer_order_portal`. Verify the actual schema and migration history before any migration push; do not automatically replay, rename or repair applied migrations.
- [ ] Confirm RLS is enabled on public.orders, public.order_events and public.order_staff.
- [ ] Confirm customers can read only their own orders and event history.
- [ ] Confirm only order_staff users can read all orders or update order status.
- [ ] Before publishing the order-pause website, apply the reviewed `ORDER-INTAKE-PAUSE.sql` to an isolated database and verify the insert guard for anonymous, authenticated and privileged roles, with existing reads, updates, replies and records preserved. Production application requires separate approval; confirm the guard is active before declaring order intake closed.
- [ ] Verify email signup/confirmation and Google OAuth after provider credentials are configured.

## Before deployment

- [ ] Confirm the exact intended commit is on `main` and required checks passed for that commit. A green PR for another SHA does not qualify.
- [ ] Review the source diff for `supabase/functions/veyrost-auth/`, `supabase/functions/veyrost-proxy/`, shared helpers, and `supabase/config.toml`.
- [ ] Confirm `veyrost-auth` has `verify_jwt = false` and `veyrost-proxy` has `verify_jwt = true`.
- [ ] Confirm the proxy contains no shared GitHub token or app private key and that public-read-only GitHub behavior remains covered by Deno tests.
- [ ] Restore the Supabase project in the Dashboard if it is paused.
- [ ] Confirm the GitHub `production` environment restricts deployments to `main` and has required reviewers configured.
- [ ] Confirm the environment contains `SUPABASE_ACCESS_TOKEN`. Never print or copy its value into workflow logs.
- [ ] Confirm provider secrets are configured in Supabase Edge Function Secrets: `DEEPSEEK_API_KEY`, `SILICONFLOW_API_KEY`, `GOOGLE_API_KEY`, and `GOOGLE_CX` as required by the enabled providers.
- [ ] Confirm the proxy's fixed `SUPABASE_URL` and publishable key resolve to the same reviewed Auth issuer. Verify a nonzero `session_id`, issuer, audience, current Auth identity and current MFA enrollment before proxy admission. Keep `VEYROST_PROXY_DISABLED=true` during an approved proxy quarantine; removing this hold requires the release gates again.

## Deploy

1. Open Actions → **Supabase Edge Functions production deploy**.
2. Select `main`.
3. Select `DEPLOY` (default `NO`). Enter the full reviewed main SHA and enable the evidence attestation only after the backup restore, rollback rehearsal and security review are recorded. A differing dispatch or checkout SHA aborts without deploying.
4. Approve the `production` environment deployment when GitHub requests reviewer approval.
5. Confirm the preflight passes before the CLI deployment steps run.
6. Confirm both deploy steps and the final function-list verification pass.

The workflow pins Supabase CLI `3.5.0`. It deploys `veyrost-auth` with `--no-verify-jwt` and deploys `veyrost-proxy` with gateway JWT verification enabled by `supabase/config.toml`. Do not add `--no-verify-jwt` to the proxy command.

## After deployment

- [ ] Confirm `veyrost-auth` and `veyrost-proxy` both appear in the Supabase function list.
- [ ] Test sign-up and sign-in with a non-production test account.
- [ ] Test refresh and sign-out; confirm no password is returned to the browser.
- [ ] After sign-out, retry the still-unexpired access JWT and its refresh token. Both must be refused. Verify a revoked/deleted user and an AAL1 token after MFA enrollment cannot invoke a provider. Keep these checks within dedicated test identities.
- [ ] Test proxy health with a valid authenticated session.
- [ ] Test each configured provider route without exposing provider keys in browser requests or logs.
- [ ] Confirm public GitHub repository GET requests work without an Authorization header being forwarded.
- [ ] Confirm `/user/repos`, private-account access, GitHub mutations and sensitive repository routes are denied.
- [ ] Confirm disallowed origins, unsupported methods, oversized request bodies and rate-limit responses fail closed.
- [ ] Only after the new proxy deployment succeeds, remove any legacy Supabase `GITHUB_TOKEN` secret. The current source does not read it; do not replace it with a shared personal token.
- [ ] Record the workflow URL, deployed main SHA, reviewer approval and smoke-test outcome in the release record.

## Partial deployment or failure

Supabase deploys the two functions separately; the workflow is not an atomic transaction. If auth deploys but proxy deployment or function listing fails:

- Do not remove the legacy Supabase `GITHUB_TOKEN` secret yet.
- Inspect the failed workflow step and Supabase function logs.
- Correct the issue on `main`, rerun the preflight and dispatch the workflow again.
- Do not assume that a successful auth step means the proxy has been updated.

## Rollback

Rollback is a forward-only source change on `main`, followed by the same guarded deployment workflow:

1. Identify the exact main commit that introduced the faulty deployment behavior.
2. Inspect the proposed revert diff before committing it.
3. Verify the resulting source still keeps `veyrost-proxy` JWT verification enabled, authoritative session and MFA admission, the public-read-only GitHub boundary, bounded request bodies, and bounded rate limiting.
4. Never restore a shared `GITHUB_TOKEN` or any other credential shared across users. If a safe revert would reintroduce that design, do not deploy it; repair forward instead.
5. Commit the reviewed rollback to `main`, run all CI checks, and dispatch the production workflow with `DEPLOY`.
6. Repeat the post-deployment checks. Keep the legacy token removed once the secure proxy is confirmed deployed.

Record each function's pre-change version and normalized source hashes in a private release record. Keep the reviewed candidate and a separate reviewed, secure rollback tree. Rehearse that rollback tree in a disposable environment with synthetic accounts and verify ordinary sign-in, session revocation, JWT enforcement and the proxy permissions. Do not use the pre-change hosted bundle as an automatic fallback: it can be older than protected main even when gateway flags match. If only one function updates, track the two states independently and prefer a reviewed forward repair. Do not restore customer data or relax JWT, CAPTCHA, origin restrictions or throttling to recover an Edge-only release.

For this candidate the source baseline before the changes is `588f69d786c5d8d739a26a5481312c63d702a81c`; it is provenance, not blanket approval to deploy or revert that tree.

Verify the deployed source and version of both functions independently of the corporate website.

## Evidence to retain privately

- Compare deployed module hashes with the reviewed commit. Verify current origin configuration and denial of retired origins before and after deployment.
- Reconcile migration names, versions and schemas in isolation. Require an encrypted backup with an isolated restore test.
- Exercise verification, recovery, OAuth and two-account ownership checks with dedicated identities. Keep all credentials, customer data and database exports out of Git and CI artifacts.

### Machine-check the approved Edge revision

Run `node scripts/supabase-edge-parity.mjs FULL_REVIEWED_COMMIT_SHA PRIVATE_EXPORT.json` from a checkout containing the approved commit. Obtain both authenticated [Management API function body exports](https://supabase.com/docs/reference/api/v1-get-a-function-body) and their matching function metadata using read-only access. Collect the active version metadata before and after download; discard the sample if the version changed. Save a private UTF-8 JSON array with one entry per function: `slug`, `version`, `entrypoint_path`, `verify_jwt`, `import_map`, and `files` (entries with `name` and exact UTF-8 `content`). Copy `entrypoint_path` from the authenticated function metadata; do not infer it from the exported filenames. Preserve the source paths from the export, not temporary directories outside the function bundle. Do not save that JSON in the repository or upload it with CI.

The entrypoint must resolve to the reviewed function's `index.ts`. Supported metadata layouts are `file:///tmp/user_fn_…/source/index.ts`, `file:///user_fn_…/source/index.ts`, and `/tmp/user_fn_…/source/index.ts`; the function bundle prefix must match any wrapped source filenames. The verifier does not decode URLs or collapse path segments. Missing metadata, unrecognized layouts, encoded paths, dot segments, ambiguous separators or mismatched bundles fail verification even if the source hashes match.

A nonzero exit is a release blocker. Exit 1 means source, entrypoint or policy differs, including missing or extra dependencies; exit 2 means the export or Git data could not be verified. The report includes `entrypointMatches` separately from the source and JWT checks. This prints metadata and file paths, never source, tokens or provider secrets. Compare both functions separately so an inconsistent shared module cannot be masked by the other download.

The Account integration CI starts a disposable local Auth stack and switches the Auth handler on a stable loopback HTTP route to its pinned predecessor while retaining the candidate's guarded proxy. It checks real local password login, rejects both revoked access JWTs and refresh tokens, verifies ES256 tokens against that stack's JWKS, and rejects a real product OAuth token for the same subject before and after the switch. It also activates the proxy maintenance switch and requires HTTP 503. This is a selective Auth rollback plus proxy quarantine rehearsal; it is not a full historical bundle rollback. The old proxy does not verify current sessions and must not return to service.

If the new proxy itself fails after an approved release, set `VEYROST_PROXY_DISABLED=true` in its trusted Edge environment and confirm that a valid test JWT receives `503 proxy_unavailable`. Keep the guarded proxy source installed during the hold; reverting to an older proxy would also remove the switch. Repair forward or review a rollback that preserves the same session/MFA gate, then repeat the isolated and hosted checks before removing the hold. Record Auth and Proxy source SHAs separately when only one function rolls back. The fixture does not use the hosted Edge gateway or replay production accounts. Provider writes and production approval remain separate requirements.
