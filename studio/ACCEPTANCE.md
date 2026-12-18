# VEYROST Studio engineering acceptance

13 December 2026 · Historical integration record for [merged PR #176](https://github.com/Khayom1/Veyrost/pull/176) · base `1cdd46869cec8e87e088ae720808f3ea4dea5fa0`. No production rollout.

> Freshness note (14 December 2026): The reproduction notes, access observations, next-verification list and comparison below are historical. They may not describe current code, provider access or remaining work. For the later merged canonical Git implementation (including original objects, binary history, scoped push, owner review, protected-main merge, rename/search/archive and bundle export), see [native Git](NATIVE-GIT.md), [capability inventory](../docs/STUDIO-CAPABILITIES-20261214.md) and the current [company status](../PROJECT-STATUS.md). Their own dated evidence may also be superseded by current source, PR heads, checks or deployments. Nothing here assigns work or authorizes production.

## Historical reconciliation (not current instructions)

All five inspected PRs were open drafts. #155 (81f10dd), #161 (13aed15), #162 (c516fc1) and #163 (e590435) conflicted with main. Selected only Studio modules, tests, SQL checks and related documents from #162. The #163 Studio tree differed by removal of the obsolete execution charter, already removed on main. Its suite failed twice on missing cost and parity files. Retained both #162 fixtures and their tests. Treat those historical trackers as inputs only. #175 (044512a) was mergeable. Its three files are included.

The #175 failing job stopped at Account bundling. Both pinned rollback commits are absent from the squash ancestry. The reconciliation procedure fetched #173's source, checked its exact tree against the squash, required the squash in candidate history and verified rollback ancestry; recheck the applicable source contract for any future build. This preserves the original Worker bytes. #176 at ecd0fd0 passed all seven checks including [local Auth](https://github.com/Khayom1/Veyrost/actions/runs/49131553006) and [site validation](https://github.com/Khayom1/Veyrost/actions/runs/49131553008). Recheck the current head separately. At that reconciliation checkpoint no predecessor branch was changed. PR #176 later merged at `f338aed105f55dfccaca2887bddfe70062006f0b`; #178 and #179 added subsequent source milestones. See [company status](../PROJECT-STATUS.md) for the current boundary and gates.

## Historical reproduction and boundaries (PR #176)

Use the Node and browser dependencies pinned in site-validation, PostgreSQL with pg_config on PATH, Git and OpenSSL. Run the Node suite **before** installing browser dependencies inside the checkout, since branding checks inspect every HTML file.

```sh
node --test tests/*.test.cjs tests/*.test.mjs
bash scripts/studio-pages-smoke.sh
node scripts/studio-import-smoke.mjs
node scripts/account-pilot-browser-smoke.mjs
```

The Pages script initializes a temporary socket-only cluster. It requires a non-root user. The browser uses Playwright routing to local Fetch handlers and real database roles. It substitutes synthetic sessions and local admission, with no live DNS or external account. Git uses loopback HTTPS with a temporary trusted certificate. Restore runs in a second database on the same cluster, with the original roles. These checks do not establish offsite recovery, production capacity or integrated live SSO.

- Mount `createRepositoryApp` on Studio only after review. It serves /repositories, /projects/new, /pages and POST /api/cloud-repository. Its cookie verifier must resolve a host-only HttpOnly Secure session to a verified Studio grant and MFA identity. Supply trusted ingress identity and rate limits. The store requires a restricted login and a transaction-bound live revocation check. Never authorize by browser flags. Existing IDE and production release allowlists remain separate.
- Apply cloud-repository-candidate.sql before pages-candidate.sql and resource-reservations.sql in isolation. Repositories are the source of truth for immutable text snapshots and protected refs. Limits include 10 repositories per owner, 100 overall, 32 commits per repository, 30 files per snapshot, 64 KiB per file, 450,000 serialized bytes per workspace and 50 MiB global logical source. These limits exclude SQL overhead and Pages copies.
- The page actions use the repository owner and live session. Publish requires the branch head, repository revision, site generation, exact path list and affirmative disclosure. Only HTML, CSS and JS under the selected directory with index.html qualify. Use external scripts and styles. Inline code, forms, workers and remote fetch are restricted. A stable random hostname points to one immutable deployment. Maximum eight artifacts of 256 KiB each per repository and 64 state changes including one reserved unpublish. Rollback needs fresh consent. Unpublish clears the pointer. It cannot retrieve copies visitors already made.
- Deploy `createPagesEdge` only in a separate service with only studio_pages_edge rights. Require a verified unrelated hosting site, wildcard TLS, admission limits, no corporate cookies, no request logging of credentials, and confirmed zero cost. Use runtime configuration from an independently verified inventory. The zone string checks alone cannot establish ownership or public suffix isolation. No customer domains or corporate subdomains are authorized.
- For the historical snapshot-reader implementation (not the later canonical Git backend), the native Git CLI provides protocol compatibility without another hosted account or a second forge database. Gitea and Forgejo would need a separately operated persistent service, identity mapping, isolated storage and recovery. No approved hosting was established. Reassess before writable transport. The current reader reconstructs bounded bare repositories in private temporary storage, with deterministic synthetic commit identities. No original Git identity, signature or arbitrary binary history is promised. Use a dedicated patched, resource-limited process. The reader requires a rate limiter and scoped authorization. It accepts at most two concurrent operations per process, 128 KiB negotiation input and 8 MiB command output. No shell, checkout, receive-pack or customer jobs.
- The grant broker retains only token hashes for at most five minutes and one current grant per owner and repository. Use username `studio` and supply the token through a credential prompt. Issuing a new grant, revoking it or restarting the broker invalidates the old grant. Control and reader need restricted access to the same broker. A shared revocation service and isolated process boundary are required before scaling.
- Resource reservations use server-managed attestations, expiring free-use verification, per-link and shared caps, and one receipt per owner/request. Call reserve_metadata only after fresh MFA and policy admission in a trusted owner transaction. Commit before provider dispatch and revalidate revocation. No provider dispatcher, secrets, paid provisioning or checkout is enabled.

## Direct-session review

The direct Supabase owner verifier rejects any verified claim set containing `client_id`, even null or empty values. A delegated OAuth access token is not a direct Studio owner session. Use the dedicated Account product-grant adapter and transactional live revocation boundary for future SSO. This is a source-level defense; do not mount the candidate or infer production readiness until exact-head tests and live isolation gates pass.

## Historical next-verification notes (not a current task list)

Wire the Account product grant to a real Studio session verifier, review page and Git service isolation, and validate a zero-cost hosting namespace and available quotas. Repeat the two-account tests against that authorized staging environment. Keep public routes disabled until privacy, retention, backups, moderation, independent review and owner approval are complete. To roll back a staging exercise, disable new routes, revoke grants, remove Pages pointers and restore the prior verified application artifact. Retain private data. Reconcile revocations, deletions and unpublished sites before exposing any restore.

During the PR #176 session, GitHub repository read, branch write, PR and standard public CI were available. Cloudflare, Supabase, Neon, Render, Railway, Vercel and Netlify account access was unverified. The Cloud network denied the corresponding API destinations and live company hosts. Account-specific plans, commercial terms, billing, overages, limits, region, backups and remaining headroom could not be established. No new infrastructure was activated.

## Historical GitHub comparison (13 December 2026)

The table is retained as a snapshot of the earlier implementations, not current capability claims. Reference inventory from [GitHub's official documentation source](https://github.com/github/docs/tree/9fb65586695730468eb620cc391d312f00094793/content). These are feature groups, not a plan entitlement audit. All Studio evidence below is isolated. No category has passed every production acceptance criterion.

| Capability and GitHub reference | Studio status | Evidence or missing behavior |
|---|---|---|
| [Repositories](https://docs.github.com/en/repositories) | Partially implemented | PostgreSQL private snapshots, refs, branch protection, owner fork and export. No public namespaces or transfers. |
| [Git transport](https://docs.github.com/en/get-started/git-basics/about-remote-repositories) | Partially implemented | git-read-service and TLS smoke cover clone, fetch, pull and revocation. Push and SSH unavailable. |
| [Collaboration](https://docs.github.com/en/pull-requests) | Partially implemented | Owner branch proposals, close and fast-forward merge. No cross-user grants. |
| [Code review](https://docs.github.com/en/pull-requests/concepts/giving-reviews) | Partially implemented | Pinned heads and changed-file comparison. No independent reviewers or required checks. |
| [Security](https://docs.github.com/en/code-security) | Partially implemented | RLS, A/B denial, MFA gates, preflight and audit. No complete repository vulnerability service. |
| [Profiles](https://docs.github.com/en/account-and-profile) | Not implemented | No Studio public developer graph. |
| [Community](https://docs.github.com/en/discussions) | Not implemented | No Studio discussions, discovery or moderation service. |
| [Organizations](https://docs.github.com/en/organizations) | Not implemented | No Studio teams, invites or organization access model. |
| [Project management](https://docs.github.com/en/issues) | Partially implemented | Native local issues. No shared boards or roadmap. |
| [Pages](https://docs.github.com/en/pages) | Partially implemented | Static publication, history, anonymous retrieval, rollback and unpublish tested in isolation. |
| Automatic public URLs | Blocked by infrastructure | No verified public wildcard namespace. |
| [Custom domains](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site) | Not implemented | No customer DNS verification, binding or certificate service. |
| [Releases](https://docs.github.com/en/repositories/releasing-projects-on-github) | Partially implemented | Tags, local manifests and cloud release package actions. No public release distribution. |
| [Packages](https://docs.github.com/en/packages) | Not implemented | Dependency inventory only. No registry. |
| [CI/CD](https://docs.github.com/en/actions) | Blocked by infrastructure | Internal CI only. No approved sandbox for customer runners. |
| [Developer API](https://docs.github.com/en/rest) | Partially implemented | Exact action schemas and transactional service. No versioned public REST surface. |
| [Webhooks](https://docs.github.com/en/webhooks) | Partially implemented | Marketplace delivery validation only. No customer event subscriptions. |
| [Marketplace](https://docs.github.com/en/apps/github-marketplace) | Partially implemented | Admission and delivery candidate. No active Studio catalog. |
| [Developer experience](https://docs.github.com/en/codespaces) | Partially implemented | Local IDE diagnostics, imports and history. Cloud text editor is separate. No hosted terminal. |
| [Mobile](https://docs.github.com/en/get-started/using-github/github-mobile) | Partially implemented | Chromium browser workflows at 390, 768 and 1280 px. No device fleet testing. |
| [Accessibility](https://docs.github.com/en/account-and-profile/how-tos/account-settings/managing-accessibility-settings) | Partially implemented | Local responsive checks and Account keyboard/axe coverage. No complete WCAG 2.2 AA audit. |
| Performance | Partially implemented | Body deadlines, bounded storage and concurrency races. No production load test. |
| [Data portability](https://docs.github.com/en/migrations) | Partially implemented | Git fast-import and fsck, local archive processing and isolated SQL restore. No full external migration. |
| [Account ecosystem](https://docs.github.com/en/authentication) | Partially implemented | Account workflow verifies isolated OAuth, OIDC and MFA. Live product grant integration pending. |
| [Integrations](https://docs.github.com/en/apps) | Blocked by access | Provider-specific code and transactional reservations exist. No newly verified external connection. |
| Private and group chat | Not implemented | No Studio messaging service. GitHub Discussions is a separate category. |
| Owner-approved VEYROST domains | Not implemented | Company-specific approval and revocation workflow absent. |
| Company submissions and owner console | Not implemented | No decision or administrative route enabled. |


### Pages release integrity manifests

From an authenticated repository's **Studio Pages → Deployments**, download a
manifest for the desired deployment. This local JSON file lists the immutable
artifact's filename, UTF-8 byte length and SHA-256 for each published asset.
It contains no source body, account identifier, session or deployment secret.
Its deployment and revision IDs identify the exact historical release; it
continues to describe that artifact when the active site changes. The file
does not grant access, publish the site or prove hosting ownership. Treat it as
a comparison record obtained through a trusted Studio session, not a digital
signature or security certification.
