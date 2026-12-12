# VEYROST rollback runbook

Keep incident evidence in an access-controlled release record. Never put credentials, customer data or database backups in GitHub.

## Recovery drill and incident control

Site validation uses disposable, network-disabled PostgreSQL 17. It creates synthetic orders, checks the pause, dumps the database, verifies its checksum and restores into a fresh database. The restore must preserve both records, enforce separate owner reads, deny unrelated access and reject new submissions. The container is discarded. This verifies a fixture with pre-existing roles only.

For a real release, assign one incident owner and freeze overlapping changes. Check aggregate error rates, rejected sign-ins, delivery failures and deployment history. Restrict the affected path immediately on suspected data disclosure. Preserve private timestamps and version identifiers. Rotate confirmed exposed credentials with owner coordination. Verify containment, restore only in isolation first and record the recovery time and data loss window. Obtain owner approval before switching traffic or restoring live data.

Before launch verify an encrypted, access-restricted off-site backup, a separate Storage object copy and an inventory of identity and provider configuration. Confirm the last successful copy and test restore with authorized operators. Do not assume an application schema dump includes hosted identities, roles, storage bytes or provider secrets. A missing copy or failed restore blocks release.

## 1. Choose the recovery layer

- Website/static assets/Worker: Cloudflare Workers & Pages → veyrost-production → Deployments.
- Source: GitHub main, using a reviewed forward-only revert commit, never reset or force-push.
- Edge Functions: follow [Supabase release checklist](../supabase/RELEASE-CHECKLIST.md).
- Database: a separate recovery process. Worker rollback and Git revert do not reverse database changes, Auth settings, external email configuration or data.

Before an actual incident rollback, stop conflicting releases; record the failing and last known-good version IDs, deployment IDs, source SHAs, time, affected routes and symptoms. Re-read current deployment state rather than using historical version numbers blindly. Verify the target source, bindings, asset compatibility, schema compatibility and security controls. Do not restore insecure source or deleted bindings. Prefer a narrowly scoped forward fix if reversal would remove a security patch or corrupt data.

## 2. Cloudflare

Read Deployments and Versions. Identify the current traffic allocation and a previously verified compatible version. Never infer traffic from upload order or annotations. Preview URLs can use production bindings. Keep them disabled unless explicitly approved.

For a real authorized incident only, in Deployments select the verified compatible prior version and Rollback. Confirm that a new deployment routes 100% to that target. Check the homepage, orders, account, canonical routes, assets, redirects, error rate and synthetic test-account flows. If verification fails, stop and reassess; returning to the recorded incident-start version is itself a separate change and requires compatibility and approval. Record the final version and deployment ID. Do not alter the domain bridge for a website rollback.

For an isolated drill, provision or use an already authorized no-cost staging Worker with separate test-only backend resources, no production routes, no real email delivery, and no production secrets. Deploy known-good A, candidate B, and roll back staging to A; compare smoke results and confirm production deployment ID is unchanged. Do not provision paid resources or weaken access to staging. If staging is absent, mark the runtime drill BLOCKED.

Official reference: https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/

## 3. GitHub source

In a trusted clone, fetch main and inspect the offending commit and subsequent changes. Start from the current main in a disposable local branch. Use git revert --no-commit <reviewed-bad-sha>, review the diff and conflicts, run all relevant CI checks, and verify security and schema compatibility. For merge commits or dependent migrations, do not blindly revert; assess the correct parent and dependencies first. Only for an authorized recovery, create a normal revert commit and use the repository's approved release path. Reconcile GitHub with the deployed Worker version; a Worker rollback alone does not modify main.


## 4. Supabase database and Edge Functions

Compare live migration names, versions and schemas against source before any migration push. Never reset production, replay all migrations, repair history or restore live data for a drill.

Use a disposable local Supabase stack or a separately authorized, isolated test project with synthetic records. Keep a test baseline and schema, capture row counts and RLS expectations, apply the candidate migration, run the application and ownership tests, then apply a reviewed compensating migration or restore the isolated baseline. Recheck schema, data integrity, RLS, functions, grants, Auth and storage behavior. Never use actual customer data for this drill. Prefer expand/contract migrations and forward fixes; do not automatically invert destructive DDL. If there is data loss, restoration requires explicit incident approval and a verified backup, with a reconciliation plan for writes after the backup. Database backup coverage and storage objects must be assessed separately.

Record each active Edge version, gateway verification setting and signed deployment source before rollback. Revert only reviewed compatible source, preserve JWT checks and validate both authenticated access and denial paths on isolated fixtures.

Official references:
- https://supabase.com/docs/guides/local-development/database-migrations
- https://supabase.com/docs/guides/platform/backups

## 5. Closure criteria

- Require compatible Worker, schema and Edge targets with separate recovery evidence for each changed layer.
- Block release if any affected recovery path has no successful rehearsal. A fixture cannot attest to a production backup.
- Record the test environment, exact versions and SHAs, pre/post health checks, synthetic-data checks, RLS checks, start/end timestamps, and confirmation that production traffic and data were untouched. Mark task 31 complete only after isolated runtime and database drills pass and release evidence is reviewed.
