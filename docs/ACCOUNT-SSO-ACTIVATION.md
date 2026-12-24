# Account SSO activation prerequisite

The canonical identity host is account.veyrost.com. The existing corporate Account and all existing product sessions remain intact until independent activation is verified.

The catalog gate in `supabase/ACCOUNT-SSO-PREFLIGHT.sql` is a read-only first-client admission prerequisite, not an activation mechanism. It verifies the specific direct-session policy and hook expected by ACCOUNT-PRODUCT-BOUNDARY.sql, checks the actual relations instead of a hard-coded table count, rejects unreviewed public view surfaces, and requires zero registered clients before the initial activation. A new relation or unsupported catalog representation must fail closed and be reviewed. Do not bypass a failed gate.

Run `node --test tests/account-sso-catalog-gate.test.mjs`. Run `node scripts/account-sso-catalog-gate.mjs` with private libpq connection settings in an authorized administrative shell; use TLS and verify the intended project. No credential, connection URL or private catalog output belongs in GitHub or logs. A missing command, malformed receipt or failed check exits nonzero.

Before applying the existing boundary candidate to a live project, independently verify negative and positive catalog cases on the disposable full-schema Auth environment, including after adding an unguarded table, changing the hook and weakening a policy. The positive catalog case on a deployed guard still requires verification. Reconcile the live schema and exposed API schemas privately. The query does not cover all non-PostgREST gateways or new external stores. Confirm actual direct-session and delegated-token behavior at REST, RPC, Storage and Edge boundaries. Require a verified backup and rollback.

Only after those checks pass should the owner approve the exact production boundary deployment and verify its actual runtime behavior. Configure the approved provider's OAuth server, exact registered product callbacks, PKCE, signed OIDC and private revocation. Keep dynamic client registration disabled. Deploy the independently reviewed production Account configuration without removing the current pilot's production denial or weakening protection; a real production configuration and its acceptance remain separate work. Enable the first client only after all production gates pass. Never remove a restrictive policy while delegated credentials remain valid. Retain all existing accounts and avoid any new paid service.

The catalog acceptance workflow uses an ephemeral network-disabled PostgreSQL cluster. It exercises the actual boundary SQL, direct and delegated ownership checks, and deliberate catalog drift. It is a focused fixture, not the complete hosted Auth stack. Check its exact-head CI result; never infer a pass from the workflow definition. The operator gate is not automatic enforcement in deployed Auth. Full production acceptance and independent review remain mandatory.

## First installation and rehearsal

The boundary transaction is a one-time install. It takes a short SHARE lock on the client registry and refuses existing clients, an existing hook, missing RLS on public tables or Storage objects, and naming conflicts. An error rolls back the transaction. Keep all registration paths disabled before, during and after this step until runtime checks also pass. Never drop an existing policy or hook to make an installation succeed. Reconcile any conflict independently. After installation use the read-only catalog check for verification.

The disposable Auth workflow now loads the nine public application tables and Storage objects, checks the catalog before registration, and rolls back four simulated changes. The signed-token test uses a private fixture bucket and compares direct and delegated access for the same subject. It exercises the real local Storage service. Successful local checks do not verify hosted privileges, deployed Edge code, data recovery or production configuration.

## Installation receipt, review and safe rollback

For the **initial** installation compare the signed-off inventory before and
after the same reviewed release. A failed preflight before deployment is not
permission to apply it. The migration refuses exposed public views/foreign
relations, extra member-accessible Storage relations or a bypassing
authenticated role rather than committing a partially useful configuration.
It never fixes unrelated owner policies. Freeze concurrent schema/role/client
changes during the operator window and repeat the catalog receipt after
commit. Report only check names and counts; production relation counts may
change and are never assumed to be ten.

1. Verify a restorable encrypted backup privately on an isolated destination;
   reconcile the current suppression/deletion/hold journal before any restore.
   No customer archive, Auth keys, raw data or connection strings in CI or
   release receipts. A checksum alone is not a restore test.
2. Keep registration paths disabled and the first client unregistered throughout
   boundary installation. If the transaction aborts, check that the catalog
   and existing direct Account behavior match the baseline; review the exact
   conflict instead of deleting policies or overwriting a prior hook.
3. On success, check the read-only gate **before** creating the first client.
   Independently verify ordinary direct Account login plus account isolation,
   Storage, REST, RPC, Edge parity, issuer, exact Studio callback and revocation
   in a dedicated environment; hosted controls require separate operator review.
4. Roll back activation by closing admission to the Studio client and stopping
   new sessions, then revoke the affected grants and sessions using the
   reviewed provider procedure. Leave direct-session hook and restrictive RLS
   protections in place for outstanding credentials. Do not globally log out
   existing corporate Account users or drop customer tables, roles or policies.

The CI catalog job runs the normal Unix-socket fixture and then a fresh
loopback-only TLS/SCRAM fixture with disposable credentials. Locally, with
PostgreSQL server/client tools on PATH, use
`bash scripts/account-sso-catalog-loopback.sh`. This runner creates its own
cluster; never supply it with a provider connection. Its nine representative
public tables and one Storage table contain synthetic data only.
