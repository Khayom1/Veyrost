# Lost authenticator request intake

Status: **isolated candidate, disabled by default**. This is a private request ledger and a connected TG/RU/EN interface. It does not recover an authenticator, remove MFA, change a password, issue an Account or product session, approve a support action, send operator notifications, or establish an effective retention policy. A pending case means that a request is recorded; a support/recovery service has not been activated.

## Proof and boundaries

The existing password recovery route already requires the enrolled authenticator before a password change; verified-factor removal also requires fresh TOTP. Those rules remain unchanged. A person unable to provide that factor can use the separate **Lost authenticator** flow to record a request for private review.

1. Request a recovery email code through the existing CAPTCHA-gated first-party Auth flow. The acknowledgement remains generic.
2. Choose create, latest status or cancellation. Each operation requires its own fresh email code and CAPTCHA. Creation requires the exact phrase `REQUEST REVIEW`; cancellation requires `CANCEL REQUEST`.
3. The Worker verifies the single-use Turnstile token server-side with the trusted client IP and exact Account hostname. It consumes the email OTP via first-party Auth `/verify`, then verifies that same issued token with `/user`.
4. Admission requires the confirmed matching email, nonanonymous/nondeleted Account identity, a currently verified TOTP factor, strict first-party issuer/audience, UUID session ID, no OAuth client claim, and bounded fresh issue/expiry timestamps.
5. The temporary Auth session must receive a successful local logout before the ledger is contacted. Failed or ambiguous logout refuses intake; the consumed code cannot be reused. No provisional access/refresh token, email address, CAPTCHA token or OTP is retained in the ledger or sent to the browser.

**The assurance is registered-email control only.** This is deliberately not proof of the account owner's full identity or authorization to remove MFA. Mailbox compromise may allow an attacker to file or cancel a pending review request. It cannot authorize Account access or an actual recovery action. No automatic recovery or manual operator completion API is implemented.

Auth's documented implementation places CAPTCHA middleware on recovery issuance and password grants, while `/verify` has its own verification rate limit. Therefore this new route performs its own Turnstile verification; accepting an unverified `captchaToken` string would be insufficient. Primary references: https://github.com/supabase/auth/blob/master/internal/api/api.go , https://supabase.com/docs/guides/auth/auth-captcha , https://developers.cloudflare.com/turnstile/get-started/server-side-validation/ . The production provider configuration remains a release gate, not evidence inferred from those documents.

## Storage and API

Private class `AccountRecoveryLedger`, binding `ACCOUNT_RECOVERY`, migration `account-recovery-v1`. It is separate from the short-lived Account session objects and the MFA-protected privacy-request ledger. No public DO route is mapped. The Worker chooses the object from the provider-verified subject; browser identity, role, namespace and execution arguments are rejected.

`POST /api/session/recovery-request`, exact JSON shape:

- `email`, `otp` (eight digits), `captchaToken`, `request`.
- Create request: `operation`, UUID `idempotencyKey`, exact `confirmation`.
- Latest status request: only `operation: "status"`.
- Cancel request: `operation`, UUID `id`, integer `revision`, exact `confirmation`.

All calls require exact same origin, JSON, the existing bounded body reader, trusted client IP and a dedicated 12/minute IP budget. They accept no query parameters and never set an Account session cookie. Signed-in accounts must sign out first; this endpoint does not replace or orphan their session.

Three strict SQLite tables retain the immutable subject binding, cases and append-only audit. A serialized object and real SQL transaction enforce a single pending case, per-owner idempotency, one-winner revision-checked cancellation and immutable created/cancelled evidence. A cancelled create retry returns the retained cancelled case, never a new pending request.

The internal capability expires after at most 10 seconds and is rechecked inside the SQL transaction after hashing. It contains only subject, email-proof time and deadline. Delayed work cannot write after expiry. A caller timeout can still coincide with a completed write; request a fresh email code and retry the same idempotency key, or query the latest status. There is no claim that transport cancellation stops a Durable Object invocation.

The response exposes only the latest case ID, status, revision and timestamps, with `scope: "registered_email_request_only"` and `execution: "private_review_required"`. It excludes Account UUID, email, security events, factors, device data, other cases and product data. Case states are only `pending_review` and `cancelled`; cancellation retains the record.

## Resource and retention controls

- Two new cases per rolling 24 hours and at most 20 retained cases per owner.
- One pending case and at most two immutable audit events per case.
- Status, idempotent retry and cancellation do not consume creation capacity.
- The latest case only is returned; responses are capped at 4 KiB.
- Public input is capped at 8 KiB; the private envelope is capped at 4 KiB.
- Provider calls, CAPTCHA and the private write lease have explicit deadlines.
- No free text, uploads, identity documents, passwords, backup keys or recovery secrets are accepted by this feature.
- There is no automatic purge or claim of statutory retention compliance. Capacity exhaustion requires a private, approved retention decision.
- No scheduled job, notification transport, provider subscription or production storage has been enabled.

The UI stores receipt state only in memory. Email changes clear case binding. Navigating away clears receipt/code state and increments an epoch so held responses cannot restore private data after pagehide or BFCache restoration. A new code is required for every further status/cancel operation.

## Validation and rollback

Required checks for a candidate include Node tests against actual SQLite, workerd with persisted SQLite and three synthetic identities, real Chromium form submission and lifecycle checks, and the disposable Supabase Auth check.

The actual Auth check consumes a new code from the local mail catcher, verifies the same identity/factor, confirms the temporary session row was removed, records a pending request in actual SQLite, rejects OTP replay and proves password-only login still fails for the enrolled authenticator. It invokes the same proof helper with the disposable Auth's real issuer; the production Worker keeps its fixed configured-project guard. Full public routing/CAPTCHA behavior is exercised by workerd with intercepted synthetic providers, not claimed as a live Turnstile or production acceptance test.

Enable only in the isolated candidate with existing Account/Email gates, `ACCOUNT_TEST_RECOVERY_REQUESTS=true`, the private binding and a configured test Turnstile secret. All example flags remain false. No real customer data belongs in CI, this environment or a public artifact.

Rollback first sets the new flag false; the route becomes unavailable and records remain. The candidate bundle also includes `recovery-rollback`, pinned to reviewed predecessor `70aad0155ef739036074991e84093da465d73e0a`, with its original five Worker modules. Existing historical `fallback` and `rollback` graphs keep their original four modules; the new candidate has six. Manifest tests verify the exact allowlist and every pinned Git blob. The workerd acceptance switches to the five-module predecessor and back without deleting retained storage.

Do not delete the ledger namespace, reverse its migration, or run a purge as rollback. A production release additionally needs private database restore evidence, provider/SSO/RLS/source-parity gates, an executable recovery procedure, independent review, an owner-approved support/retention policy and explicit release approval. This implementation satisfies none of those production approvals by itself.
