# VEYROST company status

Decision record and evidence as of 13 December 2026. Recheck deployment and PR state before acting. Independent product releases using Account remain blocked.

## Approved architecture

- VEYROST is the company. https://veyrost.com is its corporate website.
- https://account.veyrost.com is the designated identity service for registration, sign-in, security, recovery and personal data. Preserve corporate account access and order history until migration is verified.
- Each product runs on a separate subdomain with its own release and data boundary. New custom orders remain paused. Keep this repository public and use free resources only.

## First-client admission review on 13 December 2026

- [PR #180](https://github.com/Khayom1/Veyrost/pull/180) merged at `90fe03990c4d09a02f4f127ff2025a1c261f3811`. [Site validation](https://github.com/Khayom1/Veyrost/actions/runs/49143640262) and [public smoke](https://github.com/Khayom1/Veyrost/actions/runs/49143640356) passed on main.
- The independent Account route and Studio backend remain inactive. Keep the corporate redirect and paused intake. Require verified encrypted recovery, deployed proxy parity, the [first-client procedure](docs/ACCOUNT-SSO-ACTIVATION.md), separate restricted backend logins and private bindings before live SSO. No production data or routing change is part of this source review.

## Studio and Account verification on 13 December 2026

- [PR #178](https://github.com/Khayom1/Veyrost/pull/178) merged at `0cbac59c803150822e5408f01c32191a9927cad8` after five successful workflows. The dedicated development database has 16 forced-RLS tables. Its separate enrollment role has no login or direct table access. Identity fixtures rolled back.
- [PR #179](https://github.com/Khayom1/Veyrost/pull/179) merged at `f92c0da464269020d27705555c2c077cf78f9a6e` after five successful workflows. [Isolated Auth and Studio acceptance](https://github.com/Khayom1/Veyrost/actions/runs/49139916064) on `9a431a1fb15ce39786a14fb45c6ac0d88c805cf2` covered two disposable users with email confirmation and MFA, signed OIDC, one-use callbacks, restricted PostgreSQL access, cross-owner denial, commits, read-only Git over TLS, selective revocation and Account rollback.
- Source integration leaves production unchanged. Keep the redirect and existing identities intact until private backup and recovery, the database and deployed proxy guards, provider configuration, private service bindings, restricted connections, quotas and independent hosting are verified. The encrypted operator procedure in docs/ACCOUNT-RETENTION-PROPOSAL.md was exercised only on disposable records. No live recovery evidence is claimed.

## Account and Studio integration checkpoint — 13 December 2026

- [PR #177](https://github.com/Khayom1/Veyrost/pull/177) was squash-merged at `027285de6e64538a2e44dffc8ff08df76f716caa` after all six exact-head checks passed on `704e2646c26d8d328bbd1e97eebc4fae77ba4664`. This is a source-only SSO admission prerequisite; the isolated catalog gate verifies the hook, restrictive policies, two-owner separation and nine rejected drift cases. No live schema or OAuth settings were changed.
- [PR #176](https://github.com/Khayom1/Veyrost/pull/176) at `f9d88ee992628f1123e05c3dd7d97c00fd21f565` passed all seven exact-head workflows. Reconciliation with the merged Account prerequisite preserves the two byte-identical shared files and imports the seven new Account paths. Re-run all applicable workflows on the integrated head before source merge.
- The current Account hostname is a transitional entry to the existing corporate account, not an independent identity deployment. The production Auth origin remains denied by the isolated Account candidate. Keep public SSO, new Studio repository hosting, customer domains and Pages activation disabled pending separate runtime, data, provider quota, backup, security and owner release gates.
- The corporate Workers Builds configuration validates and uploads inactive versions only; source merge is not traffic promotion. Preserve current account access, product isolation, paused order intake and the zero-new-spend constraint.

## Verified evidence

- Corporate Worker v88 served all traffic and its deployment metadata identified 28fa32a. The homepage displayed the order pause. The rejection trigger was enabled. All nine public tables inspected had RLS and policies. No Account Worker domain or exact DNS record was observed.
- [PR #167](https://github.com/Khayom1/Veyrost/pull/167) merged as f07f8e6. The status and ownership rules replaced the old activity logs. The release checks covered 900 viewport combinations, 1,309 local references and 45 sitemap entries.
- [PR #168](https://github.com/Khayom1/Veyrost/pull/168) merged as 07992e1. CI passed the historical credential audit and restored synthetic PostgreSQL records with separate owner access, unrelated user denial and paused intake. This does not verify live backups. The overlapping [PR #163](https://github.com/Khayom1/Veyrost/pull/163) conflicted with the baseline. Preserve its remaining changes for selective review.
- [Account PR #166](https://github.com/Khayom1/Veyrost/pull/166) at 2d02923 passed [isolated Auth integration](https://github.com/Khayom1/Veyrost/actions/runs/49000444247) including TOTP, recovery, restricted profile export, independent grants for two clients, signed OIDC and same-host fallback. Account remains isolated. The full merged-tree rehearsal with 07992e1 passed 856 Node and 58 Deno tests locally.

## Account reconciliation candidate — 13 December 2026

- Reviewed main b5e2e202c0c052eb489e5363dcc505fbc6e4368d and source candidates [PR #166](https://github.com/Khayom1/Veyrost/pull/166) at dcda26682c65c14d4551248dc46fd37122a65d99 and [PR #170](https://github.com/Khayom1/Veyrost/pull/170) at ad8fad816d14ebaa39d5e7e75374922a66efde9f. All five and all seven PR workflows respectively passed at those source heads.
- Independent integration commit c07380c843302693b19afbdd0118ca15fefdc345 retains both PR histories and current main. The overlapping legacy Auth core preserves CAPTCHA, neutral errors and password validation from #166, with the opt-in supplementary signup HIBP check from #170. The proxy's delegated-client rejection is preserved. No source PR, main or production changes are authorized.
- [Native Auth proof](https://github.com/Khayom1/Veyrost/actions/runs/49082031147), [integrated account lifecycle](https://github.com/Khayom1/Veyrost/actions/runs/49084018378), [real disposable Storage](https://github.com/Khayom1/Veyrost/actions/runs/49086526168) and [privacy candidate](https://github.com/Khayom1/Veyrost/actions/runs/49086859724) are source-head evidence, not unified-head results.
- The unified candidate adds a narrowly scoped Brevo contact/delivery metadata adapter, synthetic API contract tests, and a [retention/backup/restore proposal](docs/ACCOUNT-RETENTION-PROPOSAL.md). Provider permissions, actual retention, historical aliases, external stores, protected backup destination and legal holds require owner verification. The adapter does not certify full export or global erasure.
- Hosted Supabase Free native HIBP remains unavailable; the isolated self-hosted proof does not resolve hosting/operations approval or authorize migration. Edge v4 production drift remains a reviewed source candidate only. No real personal data was deleted, no paid service was provisioned. Unified CI must be checked at its exact head before any review or release.

## Unified verification and recovery follow-up

- At ef56b312360e6d0f1714398fbd1e9c5cf6164aa9, all eight PR #173 workflows passed, including [privacy candidate](https://github.com/Khayom1/Veyrost/actions/runs/49087692961) (27 Node, 51 Deno, PostgreSQL), [Account integration](https://github.com/Khayom1/Veyrost/actions/runs/49087692909), [native Auth](https://github.com/Khayom1/Veyrost/actions/runs/49087692894) and [real disposable Storage](https://github.com/Khayom1/Veyrost/actions/runs/49087692862).
- Added offline restore acceptance gate and encrypted synthetic PostgreSQL dump/restore drill. The gate requires authenticated backup integrity, a complete current suppression inventory, isolation, per-case verified receipts, and preservation of other owners. It cannot authorize production. The drill uses an ephemeral key and networkless disposable database only; it tests row and synthetic grant suppression, not live gateways or production backup coverage. At 1925f70a7899110e6e3ea5984307f788c8e1022b the [privacy workflow](https://github.com/Khayom1/Veyrost/actions/runs/49088483737) passed 31 Node and 51 Deno tests, PostgreSQL, encrypted dump/restore, tamper rejection and suppression of synthetic deleted rows. This is not production backup verification.
- Provider actions remain gated by owner-approved retention, complete inventory, independent verification and a private backup destination. No live Brevo deletion, production backup creation, Auth migration, deployment or spending was authorized.

- Provider read-only inventory checked settings for four VEYROST-named Cloudflare Workers; no KV/D1/R2/Durable Object binding types were returned in these responses. Missing observability fields are unknown, not proof of disabled logs. Account-level stores, other scripts, sinks and expiry remain to be verified privately; no bindings, log values or credentials published.
- Brevo adapter now binds approval to the full projected inventory digest and rechecks events immediately before log deletion. A non-confirming deletion response fails closed. No live provider deletion was attempted.

## Draft #173 reconciliation and Codex handoff — 13 December 2026

- Corporate PR [#172](https://github.com/Khayom1/Veyrost/pull/172) was merged into main at `f74344183d246221995919eef8d1e380908ee81a`. All three main push workflows passed: [site validation](https://github.com/Khayom1/Veyrost/actions/runs/49092211904), [AURA](https://github.com/Khayom1/Veyrost/actions/runs/49092211888), [public smoke](https://github.com/Khayom1/Veyrost/actions/runs/49092211897).
- Before reconciliation, draft [#173](https://github.com/Khayom1/Veyrost/pull/173) was at `09540d7308f3eec01f2292293d3edd5c5636c210`, one commit behind main. Its eight PR workflows completed successfully, including [site validation](https://github.com/Khayom1/Veyrost/actions/runs/49088794412), [historical credential audit](https://github.com/Khayom1/Veyrost/actions/runs/49088794423), [isolated Auth](https://github.com/Khayom1/Veyrost/actions/runs/49088794441), [native Auth](https://github.com/Khayom1/Veyrost/actions/runs/49088794444), [privacy](https://github.com/Khayom1/Veyrost/actions/runs/49088794456), [Storage](https://github.com/Khayom1/Veyrost/actions/runs/49088794468), [AURA](https://github.com/Khayom1/Veyrost/actions/runs/49088794475) and [Matter](https://github.com/Khayom1/Veyrost/actions/runs/49088794495). These results apply only to that earlier head.
- Full, non-truncated Git tree comparison found 12 corporate paths changed by #172, none concurrently modified in #173 relative to the common base. Preserve those blobs exactly, including the corporate regression test, and retain all other unified candidate paths except this status record. Both #166 dcda26682c65c14d4551248dc46fd37122a65d99 and #170 ad8fad816d14ebaa39d5e7e75374922a66efde9f are ancestors of the prior unified head (zero commits behind either); do not replay them or assume ancestry alone proves behavioral equivalence. Check new exact-head CI before review; keep #173 draft.
- #163 at e59043548c3e19814497a9eca73ec9c0eead9a7a is divergent (350 changed paths, including older corporate and Studio work). Do not merge it wholesale or restore retired architecture. The selective ports below preserve the unified CAPTCHA and optional screening behavior. Studio and MCP changes remain separate.

## Foundation acceptance — 13 December 2026

Development can start in isolation with synthetic identities. Live onboarding and release remain blocked. Work stays on draft [#173](https://github.com/Khayom1/Veyrost/pull/173), based on main f74344183d246221995919eef8d1e380908ee81a. Baseline e6cf4d2 and engineering head 972b88a each passed 8/8, including [site validation](https://github.com/Khayom1/Veyrost/actions/runs/49107084615) at the latter head. No #174 path or corporate #171/#172 result was replaced. No deploy, remote schema change, migration or order reopening.

| Area | Status | Evidence and limits |
| --- | --- | --- |
| Edge Auth, proxy, body and upstream deadlines | Implemented and verified | 90b0f73 selectively ports #163. All 93 Deno tests passed with mock transports, including cancellation, byte limits, quotas, lease lifecycle, signup, CAPTCHA, opt-in HIBP and delegated token denial. Isolate limits require trusted ingress and separate provider quotas. |
| Corporate account, orders and recovery | Implemented and verified | cee9edd, 738ddea and 972b88a. Owner and generation checks, private page deadlines, MFA, profile and export guards, exact order reconciliation and cancelled transport. Chromium passed mock account interactions, three customer journeys and 900 viewport checks during development. Networkless Docker PostgreSQL restored history, preserved A/B isolation and denied unrelated access and new orders. |
| Independent clients | Implemented and verified | 29b9199 and 738ddea. Two independent SQLite stores, signed ES256, separate scopes, owner isolation, quota, logout, grant removal, outage isolation. [Disposable Auth](https://github.com/Khayom1/Veyrost/actions/runs/49107084607) passed both OIDC clients, private revocation callbacks, portal SQL, TOTP enrollment and removal, recovery, session rotation, two-owner profile isolation and operator deletion. See [product guide](docs/PRODUCT-FOUNDATION.md). No live product was created. |
| Release tooling | Implemented and verified | 972b88afcbc2c4406581cf2798f378c0013eb00e passed 914 Node tests, 133 isolated release checks, workerd candidate, fallback and rollback compatibility. Two Account builds compared identical. Matching local and GitHub Actions archive SHA-256 ef20d976327d652dbaf7da2a58a10b5104b840c1c70005c7850a212a0bb26277 applies only to that commit. |
| Historical credentials and corporate baseline | Already verified | [History audit](https://github.com/Khayom1/Veyrost/actions/runs/49107084592) passed on 972b88a. No claim about secrets outside Git. Public repository contents cannot be confidential. Moving proprietary logic to a private build or repository needs a separate owner decision. |
| Storage, structured export, erasure and restore | Implemented but not fully verified | [Disposable Storage](https://github.com/Khayom1/Veyrost/actions/runs/49107084684) and [privacy, SQL and encrypted restore](https://github.com/Khayom1/Veyrost/actions/runs/49107084594) passed on 972b88a. Local Docker SQL passed. Encrypted backup and real Storage fixtures require GitHub Actions. Full local Supabase startup exhausted disk. Brevo contract tests cover projected fields only. Global deletion is blocked until every processor, alias, retention obligation and suppression receipt is accounted for. |
| Provider settings, live backup and routing | Blocked by external access | Prior Worker and Edge observations above are historical. No current live deployment, DNS, backup destination, OAuth provider or actual mail delivery attestation. |
| Password enforcement, retention and release | Requires owner or legal approval | Hosted Supabase Free lacks native breached-password protection. Supplementary signup screening cannot prevent direct Auth API use. No paid plan or self-host migration approved. Retention, legal holds, privacy notices and live release need explicit decisions. |

Reproduce with `node --test tests/*.test.cjs tests/*.test.mjs`, `deno test --no-prompt supabase/functions` and the PR workflows under `.github/workflows/` (site-validation, account-local-auth, account-native-hibp, account-storage-local, account-privacy-candidate). Native HIBP transport failed locally. [Native Auth CI](https://github.com/Khayom1/Veyrost/actions/runs/49107084656) passed on 972b88a. Use the isolated CI result, never hosted customer data. Rebuild and check all eight jobs for the actual review SHA.

## Work handoff before any release

1. In a separate free test environment follow [Account release](hosting/ACCOUNT-RELEASE.md) and [Wrangler example](hosting/account-center-wrangler.example.jsonc). Confirm Edge source drift, gateway JWT, allowed origins, OAuth providers, Turnstile, Brevo OTP, MFA, provider limits and log redaction. Keep the public route off.
2. Follow [registration](hosting/WORKERS-BUILDS.md) and [product integration](docs/PRODUCT-FOUNDATION.md). Verify exact callbacks, dedicated credentials, isolated RLS and private buckets, private revocation bindings and external grant synchronization. Reject stale cookies after independent rollback. Require A/B denial and export and erasure evidence per store.
3. Complete [data inventory](docs/ACCOUNT-DATA-LIFECYCLE.md), [retention review](docs/ACCOUNT-RETENTION-PROPOSAL.md) and [protected restore](docs/ROLLBACK.md). Verify encrypted destination, separate keys, tamper rejection, suppression and retained owners before review.
4. Obtain owner decisions above. Reconcile exact build digest and running versions, rehearse rollback, then separately authorize DNS, TLS, routing and release. Preserve current access and paused intake.

## Legacy source test evidence

The following inventory is retained for regression checks only. Its retired automation entries confer no assignments or release requirements. Its totals do not measure company readiness.

Implemented source criteria: 121 / 127

| Evidence group | Implemented | Total | Pending | Failed |
|---|---:|---:|---:|---:|
| 3D Service Simulation | 16 | 16 | 0 | 0 |
| Spatial Lab same-scene service integration | 11 | 11 | 0 | 0 |
| Same-scene Spatial Lab Service Crew | 7 | 8 | 1 | 0 |
| Dialogue and spatial audio | 5 | 5 | 0 | 0 |

The simulation still needs physical Android, tablet and desktop acceptance.

The 3D Service Simulation includes HRTF spatial audio and the localized English, Russian and Tajik (tg) dialogue timeline. The Spatial Lab same-scene integration mounts the existing service scene directly into the Spatial Lab's current Three.js scene graph and WebGL renderer. The optional versioned same-origin message bridge remains available for other hosts. The bridge is not rendered through an iframe.

## Studio isolated integration — 13 December 2026

[Draft #176](https://github.com/Khayom1/Veyrost/pull/176) combines selected Studio sources with the verified Account squash ancestry fix. [Acceptance and release gates](studio/ACCEPTANCE.md) track PostgreSQL repositories, read-only Git transport, static Pages, resource reservations and isolated recovery. Studio browser sessions are synthetic in acceptance. No managed service, customer data migration, public site or corporate subdomain was activated. Require current-head CI, independent review, live product identity and verified zero-cost isolation before release.
