# Standalone PostgreSQL development foundation

Keep Account's authoritative identities in its existing provider. The standalone Studio schema has a private, initially empty, single-issuer UUID registry. The two original identity foreign keys are adapted to that registry. No synthetic or live identities, serving logins, real access tokens, password hashes or copied Account records are installed.

The generator verifies the three original SQL candidates by exact Git blob hash, preserves their substantive repository, Pages and resource logic, adjusts non-superuser ownership transfers, adds forced RLS to the global budget, and runs catalog and two-owner acceptance within one transaction. Synthetic fixtures roll back before commit. No provider cap or enrollment is enabled.

Run only against a verified empty dedicated PostgreSQL 17+ development database: `node scripts/studio-standalone-postgres-plan.mjs VERIFIED_DATABASE_NAME | psql -X -v ON_ERROR_STOP=1`. Verify the target, private connection configuration and no-cost quotas independently; never run on the existing Account database. No passwords or connection strings belong in this repository. Changed candidate files require independent review and repinning.

This does not implement Account grant synchronization, transactional live-session verification, restricted serving login provisioning, off-site backup or production hosting. Keep customer onboarding and public Pages disabled until those separate gates pass. The development bootstrap is not authorization to publish.
## Restricted Node backend

After identity enrollment, review `backend-roles.sql` on the dedicated database. The transaction creates two NOLOGIN roles without passwords. It grants each role permission to switch to one role only. Do not use a provider owner connection in the application. Keep both roles locked pending private credential provisioning, verified recovery, the issuer pin, admission controls and release approval.

The Node entry point `startStudioPostgresBackend(configuration, services)` in `restricted-postgres.mjs` requires pg 8.23.1, a trusted direct Neon host and separate private repositoryPassword and identityPassword values. Obtain all three from protected server configuration. Supply the Account binding, registration, rate limiter, trusted client identification, session storage and Git broker through the existing Studio gateway interface. Never expose the internal store or revocation binding over HTTP. The direct endpoint must belong to the reviewed project. A DNS suffix check alone cannot verify project ownership.

The adapter limits each process to two repository connections and one enrollment connection. It checks TLS, database, membership, core privileges and forced RLS on each checkout. Keep one instance within that budget and independently review policies, functions, provider quotas and grants. For rollback, stop admissions, drain and close pools, disable both logins and verify no sessions remain before revoking credentials. Preserve all schemas and identity rows.

TLS admission checks the established Node TLS socket, authorized certificate,
certificate dates, protocol and exact configured hostname. Neon terminates TLS
at its proxy, so the compute's `pg_stat_ssl.ssl = false` is not a client transport
failure; see [Neon's connection security documentation](https://neon.com/docs/connect/connect-securely#check-that-a-connection-is-encrypted).
Plain sockets, untrusted certificates, incorrect hostnames, expired certificates
and disabled certificate verification still fail before repository queries.

Run `bash scripts/studio-restricted-postgres.sh` with PostgreSQL 17, Python 3, OpenSSL, Node 22 and pg installed. The fixture redirects only its injected test driver to loopback. It uses disposable credentials, a temporary certificate and synthetic identities. Its session verifier exercises local revocation. Check real OIDC and revocation separately in the isolated Auth workflow. No hosted provider changes are made by this test.
