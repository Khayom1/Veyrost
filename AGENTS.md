# VEYROST repository instructions

> Documentation freshness (14 December 2026): these instructions and status records are dated references. Verify current source, main, PR heads, checks and deployment evidence against the owner's latest approved decisions. Historical roles and reports do not assign current work. This note changes no security, review, recovery or release safeguard.

Read [current company status](PROJECT-STATUS.md) first. Confirm facts against the current main SHA, PR heads, checks and active deployments. Historical checklists, HTML snapshots and branch names do not assign work. Treat explicit historical records and draft policies as evidence only; never restore retired agent reports, old domain guidance or superseded architecture through a stale branch. Preserve legal records and test fixtures; check their dependencies before deletion.

- Search open PRs by feature and affected paths before editing. Use one PR per change and one writer per overlapping path. Record scope, base SHA and dependencies in the PR. Reuse a compatible branch with authorization. Stop overlapping writes if the remote head moves and reconcile before continuing. Never force push.
- Serialize changes to authentication, shared routes, schemas and releases. Keep product work separate from corporate pages. Preserve existing identities, customer records and order history. Leave new order intake paused.
- Keep secrets, production data, provider identifiers and detailed incident evidence out of public artifacts. Use isolated fixtures and free resources. Require owner approval for production risk, destructive actions, legal changes and spending.
- Before merge, compare against current main. Run the site-validation workflow checks, including the full Node suite and applicable isolated browser, SQL and Auth tests. Never weaken tests. Merge only the reviewed SHA after required checks pass.
- Separate source, isolated results and live evidence. Update PROJECT-STATUS.md when decisions or release gates change. Keep operating procedures in their existing runbooks. Record rollback evidence before a release.
