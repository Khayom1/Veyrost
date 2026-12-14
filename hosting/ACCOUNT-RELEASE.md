# Account isolated release candidate

Production is blocked. The production Auth origin stays denied. No DNS, public route, database write, product integration or real account is part of this bundle.

## Build and verify

From a full clone with the PR history, run the following on the branch.

```sh
git fetch --no-tags origin refs/pull/173/head
node --test tests/account*.test.mjs
node scripts/account-pilot-browser-smoke.mjs
node scripts/account-candidate-bundle.mjs ../account-build "$(git rev-parse HEAD)"
```

Each version contains a private Worker source directory, five public files and a SHA-256 manifest. Serve only the public directory through the Worker. Keep both outer switches off by default. Use a fresh test namespace per release to prevent old cookies or pending grants crossing a rollback. Exclude callback query strings, cookies, bodies, secrets and authorization headers from logs and traces.

## Required checks and independent reproduction

Run the PR workflow **Account isolated Auth integration** on the exact head SHA. Its job is `local-auth`. The workflow has no path filter. A repository administrator can require that status check and the existing site validation check in the main branch ruleset. Merge enforcement is a repository setting outside this bundle.

The workflow checks out full history, pins Supabase CLI 3.6.0 by SHA-256, generates a disposable ES256 key and configures the local stack. It registers two disposable public clients at the loopback admin API with the local CLI service role. Credentials are confined to the temporary stack. Never supply a hosted status file, project or key. Google and GitHub use simulated exchanges. Local OAuth Server, token exchange, JWKS signature verification, password recovery and TOTP use actual Supabase Auth. The Auth integration uses in-memory storage. A separate workerd test executes both bundled Worker variants with SQLite Durable Objects and intercepted Auth calls.

To reproduce, use the workflow's initialization steps on an isolated machine with Node 22 and Docker. Build the bundle as above. Run `node scripts/account-local-auth-smoke.mjs "$ACCOUNT_LOCAL_DIR/status.json" ../account-build`. Both arguments are mandatory. Absence of client registration, a failed protocol assertion, a different rollback module or missing PASS evidence fails the job. Check the job log for OAuth, signed OIDC, TOTP, recovery and rollback. The job summary records the commit and compressed archive SHA-256. To recreate the archive from inside the build directory, use GNU tar and gzip.

```sh
tar --sort=name --mtime=@0 --owner=0 --group=0 --numeric-owner --mode='u+rwX,go+rX,go-w' --format=gnu -cf - ACCOUNT-RELEASE.md candidate foundation rollback rollback-workerd | gzip -n > ../account-release.tar.gz
sha256sum ../account-release.tar.gz
```

## Configuration for an isolated tenant

Use a dedicated test project. Replace `<ref>` with its 20-character lowercase project reference. The Worker accepts the canonical origin `https://account.veyrost.com` only. Use intercepted browser traffic or an isolated test harness. Do not bind a live route, change DNS or send any traffic to the production site. All enabled values below refer to isolated tests only.

### Google Cloud

- Create a Web application OAuth client in a test project, consent screen in Testing, restricted to dedicated synthetic test identities. Set the authorized redirect URI to `https://<ref>.supabase.co/auth/v1/callback`. The server flow needs no browser JavaScript origin.
- Request only `openid email profile`. Save the web client ID and client secret in the Supabase Google provider. Keep nonce verification enabled. No provider secret goes into the Worker or static assets.

### GitHub

- Register a dedicated OAuth App with homepage `https://account.veyrost.com/account` and authorization callback URL `https://<ref>.supabase.co/auth/v1/callback`. Store the OAuth App client ID and secret in the Supabase GitHub provider.
- Request only `user:email`. No repository, organization, workflow or write permissions. Review actual granted scopes with a clean test authorization. Both providers must return a verified address matching the confirmed Auth user and a linked identity belonging to the same user ID.

### Supabase Auth

- Set Site URL to `https://account.veyrost.com`. Allow only `https://account.veyrost.com/account` and `https://account.veyrost.com/api/session/oauth/callback` for this candidate. Confirm the broker preserves the callback query `?state=<64 lowercase hex characters>` and adds exactly one code. Some Auth versions match the full URL. If required, register a narrowly scoped query pattern for that path and state only. No wildcard hosts or arbitrary return paths. Verify the Worker rejects missing, duplicate, mismatched and reused parameters. Provider-to-broker state is managed by Supabase. Worker-to-broker PKCE uses S256.
- Enable email confirmation, eight-digit OTP templates with `{{ .Token }}` for signup and recovery, TOTP enrollment and verification, refresh token rotation, rate limits and Turnstile with the test widget secret. Disable anonymous users, manual linking and unverified emails. Keep the original identity store. Never reconcile accounts by matching email alone.
- Require at least 12 characters at Auth and enforce the 72-byte UTF-8 ceiling, rejected password patterns and email comparisons on every password creation or reset path. The Worker does not control direct Auth API calls. Confirm equivalent enforcement upstream or keep release blocked. Existing passwords are checked by Auth on login. Never log credentials.
- Enable OAuth Server with authorization path `/account`, dynamic registration off and ES256 signing. Register each approved public client with token endpoint authentication `none`, response type `code`, grant `authorization_code`, S256 and one exact HTTPS redirect without query or fragment. The CI-only redirect is `https://client.example.invalid/cb`. Do not use it as a product URL.
- Issuer is `https://<ref>.supabase.co/auth/v1`. Relative endpoints are `/oauth/authorize`, `/oauth/token`, `/.well-known/openid-configuration` and `/.well-known/jwks.json`. Clients must validate state, nonce, issuer, audience, signature and expiry. Default scope is `openid`. Email requires explicit opt-in and consent. Profile, phone, offline access and product permissions are excluded.
- Consent is not a product authorization policy. Restrict approved clients and scopes at Auth too, including existing grants. Revoke previous grants before narrowing access. Deny product-issued tokens with a client_id at database, storage and API boundaries unless separately authorized by a reviewed policy. Do not use ID tokens as resource API bearer tokens or infer product roles from email. No product policies are changed by this package.

### Cloudflare Workers

Use the included Wrangler example with `workers_dev=false`, `preview_urls=false`, no routes, the SQLite Durable Object `AccountPilotSession` bound as `ACCOUNT_SESSIONS`, and `ASSETS` pointing only to the matching public folder with Worker-first routing. Never expose the source directory. Separate candidate and rollback storage. Use an isolated Turnstile widget restricted to the account hostname. Store the widget secret in Supabase for password flows and in the isolated Worker secret ACCOUNT_TEST_TURNSTILE_SECRET for server-side OAuth verification. The Worker checks success and the exact hostname. Never put this value in Wrangler vars.

| Variable | Required value or behavior |
| --- | --- |
| ACCOUNT_TEST_AUTH_ORIGIN | `https://<ref>.supabase.co` without a trailing slash. Production is explicitly denied. |
| ACCOUNT_TEST_PUBLISHABLE_KEY | Test project `sb_publishable_` key. Never use an admin or service role key. |
| ACCOUNT_TEST_TURNSTILE_SITE_KEY | Public key of the matching test widget. |
| ACCOUNT_ISOLATED_TEST, ACCOUNT_SERVER_PILOT | Both default to `false`. Both must equal the string `true` for isolated Worker requests. |
| ACCOUNT_TEST_EMAIL_OPS, ACCOUNT_TEST_REFRESH, ACCOUNT_TEST_MFA | Separate opt-ins for email operations, rotation and factor management. Email operations also require ACCOUNT_TEST_BREACH_SCREEN=true at the Worker boundary. Existing MFA remains mandatory even with management disabled. |
| ACCOUNT_TEST_OAUTH | Enable only after both provider configurations and callbacks have been verified. |
| ACCOUNT_TEST_SSO | Enable only for a registered, approved test client. |
| ACCOUNT_TEST_CLIENT_ID, ACCOUNT_TEST_CLIENT_CALLBACK | Exact public client UUID and registered HTTPS callback, e.g. `https://client.example.invalid/cb` in the test. |
| ACCOUNT_TEST_CLIENT_EMAIL | Defaults to `false`. Set `true` only for the pinned client if approved to request email. |

Use a recent sign-in (five minutes) for consent, device revocation and factor changes. Both current-browser logout and a targeted device disconnect serialize upstream revocation with refresh rotation. If the upstream call fails, local access and refresh are blocked immediately, the refresh token is removed, and the device entry remains marked pending for retry during its remaining session lifetime. The failed request reports HTTP 503 rather than successful upstream logout; a later logout using the same cookie or a targeted disconnect from another authenticated session can retry it. Previously issued access JWTs can remain valid until expiry; product APIs still need separately reviewed authorization and revocation policies. Removing a verified factor requires a fresh authenticator code. Session lifetime is ten minutes with an eight-hour absolute limit when rotation is enabled. Redact request queries, headers, secrets and bodies. Verify alarms, storage consistency and actual token revocation in a dedicated test environment.

Sign out other sessions first blocks every selected local device and removes its refresh token through that device's serialized owner check, then calls Auth with the current session. A failed upstream call leaves those devices pending for retry, preserves the current device and unrelated accounts, and reports 503 or the upstream 429. A local storage failure attempts the remaining selected devices and blocks the remote operation. Retry from the still-authorized current device or another recent sign-in; a pending or expired actor cannot authorize the operation. Successful cleanup removes only the prepared device snapshot, never a concurrent new login. This is not a guarantee against new sign-ins or proof that every independently hosted product session has terminated.

## Identity continuity and rollback

Keep the authoritative Auth project and user UUID unchanged across account UI versions. Start a new login after cutover. Never transfer password hashes, browser tokens or MFA seeds. On synthetic identities compare the original signup UUID against confirmed login, reset, second factor, OIDC sub and rollback login. For a separate Auth project or conflicting provider identities, stop. A reviewed identity migration and reconciliation plan would be required.

Disable both outer gates, stop new grants, revoke test grants and sessions at Auth, detach the candidate namespace and restore the rollback Worker and its matching assets together with a clean namespace. Verify the disabled origin returns 404 and the previous login still yields the original UUID. Do not roll back passwords or MFA changes. Keep previous cookies invalid. Destroy the disposable resources after verification.

## Outstanding release gates

Require independent review of Auth configuration, provider callback and linked-identity tests with isolated test tenants, live CAPTCHA and email delivery checks, actual Worker storage concurrency and alarms, credential redaction, MFA recovery policy, production migration and rollback approval. A local rehearsal cannot authorize production.

### Product authorization regression

The disposable CI workflow now runs `scripts/account-sso-boundary-smoke.sql` in a rolled-back transaction. It tests the restrictive direct-session policy against an ordinary owner policy, preserving direct owner access while denying scoped-client reads and writes. This is a fixture, not a migration or proof that existing product APIs are protected. Before enabling production OAuth Server, separately review every exposed table, RPC, storage and Edge Function authorization path; keep SSO disabled until those actual boundaries are tested.

### Supplemental password breach check

`ACCOUNT_TEST_BREACH_SCREEN` defaults to `false`. When explicitly enabled for an isolated candidate, signup, authenticated password change and password reset check the Pwned Passwords range API with a five-character SHA-1 prefix and padded response. The full password and hash remain local to the Worker; no identity or authorization headers are forwarded. A positive match or unavailable/malformed service response blocks the password-setting operation before Auth. Tests use intercepted synthetic responses only. This supplemental check does not cover direct Supabase Auth requests. Keep the production release blocked until a reviewed upstream password policy is enforceable. Do not claim native Pro protection or enable external screening without verifying the privacy notice and runtime connectivity.

## Foundation verification and operational gates

Read foundation/PRODUCT-FOUNDATION.md in the archive. The multi-client list replaces the single-client configuration. Access to a product is granted independently. The Worker uses a 60-second sliding window of 12 authentication attempts and 60 other mutations per Cloudflare client address. Enforce upstream Auth quotas too. The edge counter does not protect direct Auth calls.

For a dedicated Brevo test sender, verify sender identity, DKIM, SPF and DMARC before sending mail. Configure Supabase custom SMTP with smtp-relay.brevo.com, port 587, STARTTLS, the Brevo SMTP login and an SMTP key held only by Auth. Set a verified From address, sender name VEYROST and test-only recipients. Do not change MX records or replace existing mailboxes. Use eight-digit OTP-only templates with {{ .Token }} for confirmation and recovery. Test expiry, one use, bounces and throttling in an authorized test tenant. CI uses local Mailpit and never sends to Brevo.

The original rollback directory contains the unmodified predecessor for provenance and the real Auth rollback rehearsal. Its fetch redirect option is unsupported by workerd. Use rollback-workerd for the runtime rehearsal. It has a separately hashed, minimal manual redirect rejection patch. Keep email, OAuth, refresh and all outer switches off during rollback. Do not deploy the predecessor to production. Never roll back restrictive data policies while product tokens or grants remain valid. The SQL ships separately and is never executed on a hosted database by this workflow.

In addition to the fixture, CI loads the portal's customer, reply and staff migrations into a fresh local stack. The signed product access token is tested against actual REST and RPC endpoints. Storage and staff tests use synthetic roles and rolled-back fixtures. Before production, verify equivalent restrictions against an isolated copy of the complete current schema, every new table and deployed Edge code. No hosted production migration, domain, CAPTCHA configuration or email setting is changed by these checks.

## Rehearsal prerequisites

For the local browser and accessibility jobs install the same Playwright and axe-core versions as site-validation.yml. For the SQLite test install miniflare@4.20251217.0 and run `node scripts/account-worker-runtime.mjs ../account-build`. The pinned emulator uses compatibility date 2025-12-01. Hosted runtime parity requires a separate rehearsal. Run both database fixtures from the workflow before the Auth integration. The older Edge gateway now requires captchaToken for sign-in and signup. Supply it as the third parameter to the corresponding backend client methods and enable Turnstile enforcement at Auth. The Edge gateway forwards the token. It cannot verify the provider configuration on its own.

Keep ACCOUNT_TEST_CLIENTS server-side. Its JSON schema and per-client email opt-in are documented in the foundation guide. The test checkout is the branch head. Branch protection and provider accounts remain under owner control. Do not provision a third paid project or interrupt another project for these checks. The free local stack keeps development independent of hosted capacity.

## Host transition

The only candidate host is account.veyrost.com. The immutable predecessor uses a different host and is exercised solely inside the intercepted rollback harness. It is incompatible with a live route switch. Before first activation, capture a working same-host fallback, rehearse its restoration with fresh storage and verify the old cookie fails. Keep existing corporate account and order access intact until identity continuity is proven. Never forward a callback or cookie between hosts.

The separate fallback directory pins cd14f93 for a same-host drill in isolated Auth and workerd. Use fresh session storage. Reject a previously live cookie, sign in with the latest password, check the same UUID and sign out. This rehearsal does not authorize production use. Keep the earlier two rollback directories for historical compatibility tests only.

A recent sign-in is required to export the current Account ID, email and name. The profile file excludes customer history, product data and provider logs. Keep the existing corporate export available. The localized contact link opens the support channel for fuller access and deletion requests. It does not submit a request or delete data. Verify identity and linked records and obtain the required retention and deletion decisions before processing a real request.


## Private privacy-request candidate

The additive AccountPrivacyLedger SQLite class is separate from the short-lived
session namespace. Its ACCOUNT_TEST_PRIVACY flag is disabled in the example.
The [request contract](../docs/ACCOUNT-PRIVACY-REQUESTS.md) covers request-only
submission, status, cancellation, idempotency, recent TOTP and audit retention.
A receipt is request metadata, not a full product export. No real erasure or
retention policy is activated.

The Auth workflow executes the exact candidate module graph in real
workerd/SQLite, restarts the persisted namespace, rehearses a disabled-flag
rollback, and uses Chromium against the bundled UI in all three locales. These
tests use synthetic identities and intercepted Auth, in addition to the
workflow's separate disposable real Auth checks.

Preserve the ledger class and binding when rolling back its feature flag. Never
delete privacy evidence with a session namespace, expiry alarm or deleted_classes
migration. This new store needs independent private backup/recovery and approved
retention before live activation. Existing recovery and deployment gates remain.


## Lost-authenticator request candidate

The opt-in request-only intake is documented in [ACCOUNT-LOST-FACTOR-REQUESTS](../docs/ACCOUNT-LOST-FACTOR-REQUESTS.md). Keep `ACCOUNT_TEST_RECOVERY_REQUESTS=false` until the existing isolated/release gates are satisfied. A configured test Turnstile secret and separate private `ACCOUNT_RECOVERY` SQLite binding are mandatory. Request creation, latest status and cancellation require fresh registered-email proof; no operation restores MFA or creates an Account/product session.

Bundle graphs are exact: candidate six Worker modules; reviewed `recovery-rollback` at `70aad0155ef739036074991e84093da465d73e0a` five; the existing historical fallback/rollback four. Disable the route first, retain all private request/audit storage, and use the reviewed pinned predecessor only within the approved rollback procedure. Dropping a DO namespace or pretending a pending request is an approved recovery is not rollback.
