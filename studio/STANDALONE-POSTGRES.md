# Standalone PostgreSQL development foundation

Keep Account's authoritative identities in its existing provider. The standalone Studio schema has a private, initially empty, single-issuer UUID registry. The two original identity foreign keys are adapted to that registry. No synthetic or live identities, serving logins, real access tokens, password hashes or copied Account records are installed.

The generator verifies the three original SQL candidates by exact Git blob hash, preserves their substantive repository, Pages and resource logic, adjusts non-superuser ownership transfers, adds forced RLS to the global budget, and runs catalog and two-owner acceptance within one transaction. Synthetic fixtures roll back before commit. No provider cap or enrollment is enabled.

Run only against a verified empty dedicated PostgreSQL 17+ development database: `node scripts/studio-standalone-postgres-plan.mjs VERIFIED_DATABASE_NAME | psql -X -v ON_ERROR_STOP=1`. Verify the target, private connection configuration and no-cost quotas independently; never run on the existing Account database. No passwords or connection strings belong in this repository. Changed candidate files require independent review and repinning.

This does not implement Account grant synchronization, transactional live-session verification, restricted serving login provisioning, off-site backup or production hosting. Keep customer onboarding and public Pages disabled until those separate gates pass. The development bootstrap is not authorization to publish.