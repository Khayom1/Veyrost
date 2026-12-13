# Studio resource admission foundation

Candidate only; no provider is newly connected, no billing is active, and no user code is executed. Keep Studio on its independent product boundary and use the VEYROST Account integration contract. Existing resource manifests remain portable and contain reference names, never credentials.

## Product direction

Studio is intended to be an independent Git-compatible collaboration platform: repositories, reviews, profiles, community and static Pages. Provider integrations are optional and must not replace a native repository engine. Start with isolated synthetic accounts. No production data or shared corporate credentials.

- Managed free: allow only independently verified zero-cost operations within hard quotas; reject unknown cost or exhausted capacity. Provider free-tier rules and commercial-use terms must be verified before onboarding.
- Bring your own: use a customer-selected resource and minimal scope with explicit consent, verified ownership, revocation and separate billing. No arbitrary URL fetch or direct database credential exposure.
- Managed paid: disabled. Future activation requires explicit order and price, verified payment, refund/cancellation and spending controls, provider terms permitting the service, and owner approval. No automatic plan upgrade or overage.

Public marketing may describe the Studio service without publishing internal infrastructure configuration or wholesale prices. Do not misrepresent ownership, capacity, paid features, availability, or data handling. Required processor/privacy and commercial disclosures must be accurate.

## Implemented candidate

resource-admission.mjs is a pure server-side metadata-read admission policy. Its allowlist is not a list of active integrations. Inputs must be assembled from verified server-side identity, connection and budget records, never accepted as browser claims. Fresh MFA, exact owner/project/environment match, active connection, verified adapter/scope, BYO consent, verified zero cost and remaining quota are required. Even on allow, atomic reservation and revocation checks are required before dispatch. The policy does not implement those checks or call providers.

## Release gates

First reconcile overlapping Studio candidates against current main without merging divergent branches wholesale. Test the chosen repository implementation and Account lifecycle in isolation. Then implement one provider-specific metadata adapter with a fixed API host, OAuth or scoped token, private vault, revocation, bounded egress and a transactional quota store. For customer-owned servers design a separately reviewed outbound agent with resource ownership proof and constrained operations; no arbitrary SSH or SSRF proxy. Verify denial between owners and environments, replay, quota races, provider revocation, failure, deletion and backup recovery. No live routes, provider registration, paid provisioning or customer deployment from this candidate.

Run: node --test tests/studio-resource-admission.test.mjs
