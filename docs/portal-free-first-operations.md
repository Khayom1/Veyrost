# Portal operations — free-first acceptance and incident response

Scope: VEYROST portal, not a cloud hosting service or full Google replacement. Engineering controls are not a provider spending cap, audited SLA, or production guarantee.

## Release gate

1. Require exact candidate SHA, protected branch review, green site/AURA/Matter CI and artifact identity. Never treat a draft or green CI as production.
2. Static budget: 4 MiB total release bytes, at most 200 assets; each isolated public browser sample at most 800 KiB of transfer and 24 resource entries. These internal ceilings are based on the 2026-12-10 observed baseline (2,334,648 artifact bytes; 120 files; 617,370 maximum local transferred bytes; 17 resource entries). External requests are blocked in the lab, so these are not field budgets. Review explicitly before any increase.
3. Confirm provider free-tier availability and actual current usage in dashboards. Cloudflare Worker invocations, Supabase storage/database/egress/auth and email quotas are separate. A static file ceiling is not a billing cap. Do not enable billing, automatic upgrades, paid AI, new databases or external monitoring without authorization.
4. Check exact public HTTPS routes and hashes, including status and privacy. Obtain approval and verify a rollback target before activating any version. Do not run production load tests.
5. Verify production smoke immediately after activation; on failure stop the rollout and use the approved last-known-good version. Do not restore or delete live database records automatically.

## Incident response

- Detect: capture UTC time, affected public route, response status, release/version, reproduction and scope; avoid credentials, customer identifiers, private payloads and logs in public issues.
- Distinguish: a known published route that fails at the asset provider returns a generic HTTP 503, Retry-After and no-store. An unknown route remains 404; public reachability checks are not continuous monitoring.
- Contain: pause new deployments; inspect provider dashboard and official service health read-only. Determine affected component and whether authorization or private data is implicated.
- Recover: confirm last-known-good static artifact and checksum, use the approved rollback process, verify public routes and authorized sandbox workflows. Never assume static backup restores the database.
- Communicate: only confirmed impact, timestamps and mitigations; no fabricated uptime, ETA or SLA.
- Review: record root cause, observed tests, prevention, remaining gates and owner. Actual security incident communication and legal obligations require appropriate review.

## Evidence still required

- Actual field LCP/INP/CLS and manual accessibility acceptance, not local scores.
- Sandbox two-user RLS, email/OAuth/MFA, VRC/order lifecycle, retention and deletion; no live customer mutation.
- Provider quota observations and cost alert configuration, database backup/restore, incident exercise with owner-approved test environment.
- Public status, support and legal claims remain bounded by verified capability.

Reference: Google Search Central Core Web Vitals, Google Cloud Service Health, Google Cloud Billing budgets, Cloudflare Workers limits/pricing, Supabase database backups. No service or payment activated by this document.
