# VEYROST company status

Decision record and evidence as of 13 December 2026. Recheck deployment and PR state before acting. Independent product releases using Account remain blocked.

## Approved architecture

- VEYROST is the company. https://veyrost.com is its corporate website.
- https://account.veyrost.com is the designated identity service for registration, sign-in, security, recovery and personal data. Preserve corporate account access and order history until migration is verified.
- Each product runs on a separate subdomain with its own release and data boundary. New custom orders remain paused. Keep this repository public and use free resources only.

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

## Required before release

1. Reconcile current PR and deployment SHAs. Both active Edge v4 core modules differed from main. Verify runtime origin restrictions and deploy reviewed source only after isolated checks and approval. Keep existing access available. Verify a dedicated isolated Auth environment, both OAuth providers, confirmed mail through Brevo, Turnstile, rate limits, recovery, password screening, MFA, session revocation, profile, export and deletion with synthetic accounts. Do not connect the pilot to production identities.
2. Use the [registration procedure](hosting/WORKERS-BUILDS.md) to verify separate client registrations, least privilege and two-user isolation across every product API and data store. Test revocation, denied requests and failure recovery. Require an independent build, scoped deployment and same-host rollback per environment.
3. Rehearse protected backup and restore, same-host rollback and incident monitoring using [the recovery procedure](docs/ROLLBACK.md). Resolve any credential exposure with the owner. Obtain owner review of legal notices and release risks.
4. Verify Account DNS, TLS, routing and approved production behavior after authorization. Keep releases blocked until evidence is recorded.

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
