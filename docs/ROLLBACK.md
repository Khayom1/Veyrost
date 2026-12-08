# VEYROST rollback runbook (task 31)

Status: partial verification, 2026-12-08 UTC. This is an operator procedure, not authorization to change production for a drill. Keep incident evidence in an access-controlled release record; never put credentials, customer data, or database backups in GitHub.

## 1. Choose the recovery layer

- Website/static assets/Worker: Cloudflare Workers & Pages → veyrost-production → Deployments.
- Source: GitHub main, using a reviewed forward-only revert commit, never reset or force-push.
- Edge Functions: follow [Supabase release checklist](../supabase/RELEASE-CHECKLIST.md).
- Database: a separate recovery process. Worker rollback and Git revert do not reverse database changes, Auth settings, external email configuration or data.

Before an actual incident rollback, stop conflicting releases; record the failing and last known-good version IDs, deployment IDs, source SHAs, time, affected routes and symptoms. Re-read current deployment state rather than using historical version numbers blindly. Verify the target source, bindings, asset compatibility, schema compatibility and security controls. Do not restore insecure source or deleted bindings. Prefer a narrowly scoped forward fix if reversal would remove a security patch or corrupt data.

## 2. Cloudflare

Read Deployments and Versions, distinguishing uploaded candidates from versions actually receiving traffic. On 2026-12-08 the API reported v46 at 100% and v44 as a previously deployed target; v47–49 were uploaded candidates, not confirmed active. Revalidate before use. Do not assume older version URLs are isolated: they can use production resources, and the production Worker subdomain and preview URLs were disabled at audit time. Do not enable them merely to perform a drill.

For a real authorized incident only, in Deployments select the verified compatible prior version and Rollback. Confirm that a new deployment routes 100% to that target. Check the homepage, orders, account, canonical routes, assets, redirects, error rate and synthetic test-account flows. If verification fails, stop and reassess; returning to the recorded incident-start version is itself a separate change and requires compatibility and approval. Record the final version and deployment ID. Do not alter the domain bridge for a website rollback.

For an isolated drill, provision or use an already authorized no-cost staging Worker with separate test-only backend resources, no production routes, no real email delivery, and no production secrets. Deploy known-good A, candidate B, and roll back staging to A; compare smoke results and confirm production deployment ID is unchanged. Do not provision paid resources or weaken access to staging. If staging is absent, mark the runtime drill BLOCKED.

Official reference: https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/

## 3. GitHub source

In a trusted clone, fetch main and inspect the offending commit and subsequent changes. Start from the current main in a disposable local branch. Use git revert --no-commit <reviewed-bad-sha>, review the diff and conflicts, run all relevant CI checks, and verify security and schema compatibility. For merge commits or dependent migrations, do not blindly revert; assess the correct parent and dependencies first. Only for an authorized recovery, create a normal revert commit and use the repository's approved release path. Reconcile GitHub with the deployed Worker version; a Worker rollback alone does not modify main.

A local one-file drill on 2026-12-08 used exact GitHub blobs for project-bozorcha.html from a051f1dc5b8eff64fd4f16b09d55eaa5d49c9200 and 53053bfc0e7b942b633045e991d1031bab7b9334. Baseline blob b953ec73c7faf1f11fffab2b13e92d5b4626c150; candidate blob 06067697afac54474c5e6917fe3834370c81627c. A real local git revert restored the baseline tree, and a revert of that revert restored the candidate tree. Working tree was clean and no remote was configured. PASS for this file-level mechanism only; not a full repository CI or production deployment test.

## 4. Supabase database and Edge Functions

The live project reported 21 applied migrations and no development branches at audit time. Reconcile migration names, versions and schema with source before any migration push; the existing release checklist documents a history mismatch. Never run a production database reset, blanket migration replay, migration history repair or restore to test rollback.

Use a disposable local Supabase stack or a separately authorized, isolated test project with synthetic records. Keep a test baseline and schema, capture row counts and RLS expectations, apply the candidate migration, run the application and ownership tests, then apply a reviewed compensating migration or restore the isolated baseline. Recheck schema, data integrity, RLS, functions, grants, Auth and storage behavior. Never use actual customer data for this drill. Prefer expand/contract migrations and forward fixes; do not automatically invert destructive DDL. If there is data loss, restoration requires explicit incident approval and a verified backup, with a reconciliation plan for writes after the backup. Database backup coverage and storage objects must be assessed separately.

Edge Functions were both ACTIVE, version 4 at audit time: veyrost-auth gateway JWT verification disabled by design; veyrost-proxy enabled. Revert only reviewed compatible source and follow the guarded deployment procedure, preserving authorization and abuse protections. Do not restore legacy shared credentials or remove JWT verification from the proxy.

Official references:
- https://supabase.com/docs/guides/local-development/database-migrations
- https://supabase.com/docs/guides/platform/backups

## 5. Closure criteria

- PASS: retained Cloudflare deployment history and candidate identification; live migration history and Edge Function metadata; one-file local Git revert and revert-of-revert.
- BLOCKED / NOT TESTED: isolated Worker runtime rollback, full-repository revert plus CI, and actual Postgres migration rollback/restore. The audit runtime had no GitHub clone network access, Wrangler, Supabase CLI, Docker or PostgreSQL executables. No development branch was present and the production preview endpoints were disabled.
- Record the test environment, exact versions and SHAs, pre/post health checks, synthetic-data checks, RLS checks, start/end timestamps, and confirmation that production traffic and data were untouched. Mark task 31 complete only after isolated runtime and database drills pass and release evidence is reviewed.

No production rollback or database mutation was performed as part of this audit.
