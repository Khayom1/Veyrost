# VEYROST company status

Decision record as of 13 December 2026, reviewed against main `a0773fd98a8823098936afc2ff73c5a737c27b53`. Recheck the current head, PR state, exact-head checks and live evidence before acting. Source integration and isolated verification do not authorize production.

## Approved architecture

- VEYROST is the company. https://veyrost.com is its corporate website.
- https://account.veyrost.com is the designated identity service for registration, sign-in, security, recovery and personal data. The hostname was last recorded as a transitional entry to the existing corporate account, not an independently activated identity service. Preserve existing access and order history.
- Each product runs on a separate subdomain with its own release and data boundary. New custom orders remain paused. Keep this repository public and use free resources only.

## Current source milestones

| PR | Merged commit | Scope |
| --- | --- | --- |
| [#173](https://github.com/Khayom1/Veyrost/pull/173) | `1cdd46869cec8e87e088ae720808f3ea4dea5fa0` | Account and Edge reconciliation, privacy lifecycle |
| [#174](https://github.com/Khayom1/Veyrost/pull/174) | `7fda543449786dc696b1a6ebfa7f34e11e446fae` | Corporate governance, draft legal documents, rights review |
| [#176](https://github.com/Khayom1/Veyrost/pull/176) | `f338aed105f55dfccaca2887bddfe70062006f0b` | Studio private repository, HTTPS Git read, static Pages and CI |
| [#177](https://github.com/Khayom1/Veyrost/pull/177) | `027285de6e64538a2e44dffc8ff08df76f716caa` | First-client SSO catalog prerequisite |
| [#178](https://github.com/Khayom1/Veyrost/pull/178) | `0cbac59c803150822e5408f01c32191a9927cad8` | Standalone Studio PostgreSQL development foundation |
| [#179](https://github.com/Khayom1/Veyrost/pull/179) | `f92c0da464269020d27705555c2c077cf78f9a6e` | Account/Studio consent and MFA |
| [#180](https://github.com/Khayom1/Veyrost/pull/180) | `90fe03990c4d09a02f4f127ff2025a1c261f3811` | Encrypted PostgreSQL backup and isolated recovery procedure |
| [#181](https://github.com/Khayom1/Veyrost/pull/181) | `e0a3b3033d371eac0c34b9327f77f140d03a5012` | First SSO installation gate and signed Storage isolation |
| [#182](https://github.com/Khayom1/Veyrost/pull/182) | `b0824b12471cc71502841cb48d010b46b77397ba` | Restored row-content verification |
| [#183](https://github.com/Khayom1/Veyrost/pull/183) | `d68e2579dcaf77c40696c9e340dda77fe6ec5817` | Private Android backup with temporary reader |
| [#184](https://github.com/Khayom1/Veyrost/pull/184) | `a0773fd98a8823098936afc2ff73c5a737c27b53` | Credential-free Termux preflight and native age key compatibility |

GitHub reported all listed PRs merged at the reviewed baseline. These are source milestones, not production attestations. Do not continue work in the merged drafts or replay their predecessor branches wholesale.

## Verified scope and remaining gates

- Historical isolated Account and Studio acceptance covered synthetic email confirmation, MFA, OIDC, one-use callbacks, separate product grants, restricted PostgreSQL, two-owner denial, repository commits, read-only Git and rollback. See [prior evidence](https://github.com/Khayom1/Veyrost/blob/a0773fd98a8823098936afc2ff73c5a737c27b53/PROJECT-STATUS.md) and [Studio acceptance](studio/ACCEPTANCE.md). No independent live Account or Studio backend activation is established here.
- Encrypted backup and restore procedures have disposable-fixture evidence, not verified production backup/recovery. Before independent activation require protected recovery evidence, complete suppression inventory, applicable Storage coverage, and retained-owner verification. See [retention and recovery proposal](docs/ACCOUNT-RETENTION-PROPOSAL.md) and [rollback](docs/ROLLBACK.md). Never disclose credentials, keys, backup bytes or customer records.
- Hosted Supabase Free native breached-password protection remains a documented limitation. Supplementary screening is not direct Auth API enforcement. Do not claim otherwise or migrate Auth without explicit approval. See [data lifecycle](docs/ACCOUNT-DATA-LIFECYCLE.md).
- Require deployed Edge source parity, gateway JWT behavior, verified provider settings, isolated product backends, private bindings, restricted logins, actual quota headroom, and [first-client SSO procedure](docs/ACCOUNT-SSO-ACTIVATION.md). Existing identity access, corporate redirect and paused intake remain protected.
- Privacy, retention, deletion, licensing and release proposals require applicable owner/legal review. Do not treat draft policy or an isolated processor adapter as a live commitment or proof of global erasure.
- Production release, DNS, TLS routing, provider writes, spending and destructive changes require separate authorization. Follow [Account release](hosting/ACCOUNT-RELEASE.md), [product integration](docs/PRODUCT-FOUNDATION.md), [portal release](hosting/PORTAL-MIGRATION.md) and [Workers Builds](hosting/WORKERS-BUILDS.md).
- For any source change, use a separate reviewed PR, exact-head CI, applicable isolated tests and independently verified rollback. Do not reopen order intake. Current deployment settings and runtime were not independently rechecked during this documentation review.

## Documentation authority and historical evidence

Read [repository instructions](AGENTS.md), [corporate reference](docs/CORPORATE-REFERENCE.md) and applicable runbooks. The [complete prior status record](https://github.com/Khayom1/Veyrost/blob/a0773fd98a8823098936afc2ff73c5a737c27b53/PROJECT-STATUS.md) retains exact historical checks, counts, source comparisons and former work handoffs. Historical metrics are not company readiness or new work assignments. Old agent reports and retired architecture must not be restored. [PR triage](docs/CORPORATE-PR-REVIEW.md) is a fixed historical matrix; independently reconcile outstanding code and tests before closure. Studio comparison trackers are historical engineering fixtures, not current roadmap authority.

The AURA, Matter and 3D simulation documentation describes experimental source behavior. Physical-device, cross-browser and performance acceptance remain separate from source tests.

## Historical source evidence for regression tests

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
