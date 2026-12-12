# VEYROST company status

Decision record and evidence as of 12 December 2026. Recheck deployment and PR state before acting. Independent product releases using Account remain blocked.

## Approved architecture

- VEYROST is the company. https://veyrost.com is its corporate website.
- https://account.veyrost.com is the designated identity service for registration, sign-in, security, recovery and personal data. Preserve corporate account access and order history until migration is verified.
- Each product runs on a separate subdomain with its own release and data boundary. New custom orders remain paused. Keep this repository public and use free resources only.

## Verified evidence

- Baseline main 28fa32a. The public homepage displayed the order pause. The orders rejection trigger was enabled. All nine public application tables inspected had RLS and policies. Policy presence alone cannot prove isolation.
- [Account PR #166](https://github.com/Khayom1/Veyrost/pull/166) at cd14f93 aligns the isolated candidate with the approved host. Its source tree passed 845 local Node tests, intercepted browser checks and SQLite Worker session and predecessor checks. The predecessor used a different origin.
- [PR #163](https://github.com/Khayom1/Veyrost/pull/163) at e590435 conflicted with this baseline. Review independent changes separately. Its aggregate credential scanner checked 13,507 reachable objects in the local main and three-PR checkout with zero findings. Unfetched and unreachable objects remain outside scope.

## Required before release

1. Reconcile current PR and deployment SHAs. Keep existing access available. Verify a dedicated isolated Auth environment, both OAuth providers, confirmed mail through Brevo, Turnstile, rate limits, recovery, password screening, MFA, session revocation, profile, export and deletion with synthetic accounts. Do not connect the pilot to production identities.
2. Verify separate client registrations, least privilege and two-user isolation across every product API and data store. Test revocation, denied requests and failure recovery. Require an independent build, scoped deployment and same-host rollback per environment.
3. Rehearse protected backup and restore, same-host rollback and incident monitoring using [the recovery procedure](docs/ROLLBACK.md). Resolve any credential exposure with the owner. Obtain owner review of legal notices and release risks.
4. Verify Account DNS, TLS, routing and approved production behavior after authorization. No Account Worker domain or exact DNS record was observed at baseline. Keep releases blocked until evidence is recorded.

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
