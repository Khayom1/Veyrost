# Account isolated release candidate

Production is blocked. The production Auth origin stays denied. No DNS, public route, database write, product integration or real account is part of this bundle.

## Build and verify

From a full clone with the PR history, run the following on the branch.

```sh
node --test tests/account*.test.mjs
node scripts/account-pilot-browser-smoke.mjs
node scripts/account-candidate-bundle.mjs ../account-build "$(git rev-parse HEAD)"
```

Each version contains a private Worker source directory, five public files and a SHA-256 manifest. Serve only the public directory through the Worker. Keep both outer switches off by default. Use a fresh test namespace per release to prevent old cookies or pending grants crossing a rollback. Exclude callback query strings, cookies, bodies, secrets and authorization headers from logs and traces.

## Isolated rehearsal

Use disposable Auth with confirmed email, eight-digit OTP templates, TOTP, refresh rotation, rate limits and an isolated Turnstile configuration. Use unique synthetic recipients. Keep signup and recovery off until email and CAPTCHA validation work. Configure password checks at Auth as well as the Worker. Direct public Auth endpoints are outside the Worker policy. Validate equivalent provider password and MFA policies before release.

- Set ACCOUNT_TEST_AUTH_ORIGIN and ACCOUNT_TEST_PUBLISHABLE_KEY for the test project and ACCOUNT_TEST_TURNSTILE_SITE_KEY for the candidate. Enable ACCOUNT_SERVER_PILOT and ACCOUNT_ISOLATED_TEST only inside the isolated test. ACCOUNT_TEST_EMAIL_OPS, ACCOUNT_TEST_REFRESH and ACCOUNT_TEST_MFA are independent opt-ins.
- For ACCOUNT_TEST_OAUTH register Google and GitHub only with the test Auth broker. Provider secrets remain at Auth. Allow the broker callback on each provider, and the exact Account callback path /api/session/oauth/callback on the account origin with its state query at Auth. Require S256. Verify the redirect preserves state and carries a single code. Reject unexpected linking and unverified emails. The Worker never merges by email.
- For ACCOUNT_TEST_SSO enable Supabase OAuth Server with ES256 and consent path /account. Disable dynamic registration. Pin ACCOUNT_TEST_CLIENT_ID and ACCOUNT_TEST_CLIENT_CALLBACK to one test public client and an exact HTTPS URL without query or fragment. Require code flow with S256, random state and nonce. Client must validate issuer, signature via pinned issuer JWKS, audience, nonce, expiry and state. Limit registration and grants at Auth, including pre-consented grants. Revoke grants at Auth when disabling the client.
- The disposable Auth workflow exercises email, recovery and TOTP. For the OIDC extension supply FIXTURE_CLIENT_ID in the local status JSON for a public test registration with redirect https://client.example.invalid/cb and local issuer http://127.0.0.1:54321/auth/v1. Run `node scripts/account-local-auth-smoke.mjs /path/to/status.json ../account-build` with that file and the trusted local bundle to exercise rollback. Keep it private and delete the disposable stack after testing.

## Identity continuity and rollback

Keep the authoritative Auth project and user UUID unchanged across account UI versions. Start a new login after cutover. Never transfer password hashes, browser tokens or MFA seeds. On synthetic identities compare the original signup UUID against confirmed login, reset, second factor, OIDC sub and rollback login. For a separate Auth project or conflicting provider identities, stop. A reviewed identity migration and reconciliation plan would be required.

Disable both outer gates, stop new grants, revoke test grants and sessions at Auth, detach the candidate namespace and restore the rollback Worker and its matching assets together with a clean namespace. Verify the disabled origin returns 404 and the previous login still yields the original UUID. Do not roll back passwords or MFA changes. Keep previous cookies invalid. Destroy the disposable resources after verification.

## Outstanding release gates

Require independent review of Auth configuration, provider callback and linked-identity tests with isolated test tenants, live CAPTCHA and email delivery checks, actual Worker storage concurrency and alarms, credential redaction, MFA recovery policy, production migration and rollback approval. A local rehearsal cannot authorize production.
