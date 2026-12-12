# VEYROST company status

Decision record and evidence as of 12 December 2026. Recheck deployment and PR state before acting. Independent product releases using Account remain blocked.

## Approved architecture

- VEYROST is the company. https://veyrost.com is its corporate website.
- https://account.veyrost.com is the designated identity service for registration, sign-in, security, recovery and personal data. Preserve corporate account access and order history until migration is verified.
- Each product runs on a separate subdomain with its own release and data boundary. New custom orders remain paused. Keep this repository public and use free resources only.

## Verified evidence

- Corporate Worker v88 served all traffic and its deployment metadata identified 28fa32a. The homepage displayed the order pause. The rejection trigger was enabled. All nine public tables inspected had RLS and policies. No Account Worker domain or exact DNS record was observed.
- [PR #167](https://github.com/Khayom1/Veyrost/pull/167) merged as f07f8e6. The status and ownership rules replaced the old activity logs. The release checks covered 900 viewport combinations, 1,309 local references and 45 sitemap entries.
- [PR #168](https://github.com/Khayom1/Veyrost/pull/168) merged as 07992e1. CI passed the historical credential audit and restored synthetic PostgreSQL records with separate owner access, unrelated user denial and paused intake. This does not verify live backups. The overlapping [PR #163](https://github.com/Khayom1/Veyrost/pull/163) conflicted with the baseline. Preserve its remaining changes for selective review.
- [Account PR #166](https://github.com/Khayom1/Veyrost/pull/166) at 2d02923 passed [isolated Auth integration](https://github.com/Khayom1/Veyrost/actions/runs/49000444247) including TOTP, recovery, restricted profile export, independent grants for two clients, signed OIDC and same-host fallback. Account remains isolated. The full merged-tree rehearsal with 07992e1 passed 856 Node and 58 Deno tests locally.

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
