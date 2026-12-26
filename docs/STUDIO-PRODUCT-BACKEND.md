# Combined private Studio backend

## State and purpose

This source candidate composes the Account-bound Studio gateway with the real
organization, project, discussion, private activity inbox, profile and canonical
Git browsing/editor/publication, private bundle import and optional shared
issue-to-canonical-change implementations.
It does not create a server, activate a database login, migrate a hosted
database, publish customer content or deploy a Worker. Its default is disabled.

The existing separate module acceptance remains authoritative for each feature.
The combined test addresses a different risk: all optional migrations, private
roles, catalog checks, live identity settings and routes must work together in
one database and process. It runs the actual implementations together rather
than replacing persistence with mocks.

## Factory contract

Import `createStudioProductBackend` from `studio/product-backend.mjs`.

The host must supply:

- `enabled: true` only after the private release gates pass.
- An already configured Account-bound Studio `gateway`, with `auth`,
  `verifyBrowserSession`, `verifyLiveSession(connection, identity)` and its
  private `revocation` binding. The factory never creates an identity or treats
  an HTTP role/subject field as authority.
- Separate `collaborationPool` and `nativePool` objects. Their authenticated
  users are respectively `studio_collab_runtime_backend` and
  `studio_git_runtime_backend`, database `veyrost_studio`, maximum two
  connections each, connection timeout no longer than five seconds and query
  timeout no longer than 6.5 seconds. Each pool must use a supplied CA with
  certificate verification. The existing stores also inspect the actual
  negotiated transport and SQL role/catalog on checkout.
- `admit(request, scope)` for the Studio control origin and `gitAdmit(request)`
  for the separate Git origin. These are real host-owned trusted-ingress and
  bounded rate/quota controls. An always-true callback belongs only in
  synthetic acceptance. Auth requests use the `auth` scope; public profile
  requests carry their own scope. No
  user-selected proxy header can replace an authenticated identity.
- A dedicated cookie-free HTTPS `gitOrigin` and `isolatedGit: true`. These
  are assertions from an approved host configuration, not evidence that a
  server name or a container alone provides adequate isolation.
- `gitBranches` is separately false by default and accepts only a literal
  boolean. Enabling it exposes branch rename, merged-only deletion and
  exact-tip receipt restoration through the existing editor and
  `/api/native-draft`, after the optional schema and function privileges pass
  their catalog checks. It does not enable public Git or change production
  state. See the [branch lifecycle runbook](STUDIO-BRANCH-LIFECYCLE.md).
- `changeLinks` is separately false by default and accepts only a literal
  boolean. It enables the shared issue/commit/PR widget in the three private
  hosts and only the exact `/api/change-links` route. It uses the restricted
  native pool, current Account identity and both project/repository authority.
  Every non-capability request must match `X-VEYROST-Subject` to the actual
  session before database or native work. See the [change-link runbook](STUDIO-CHANGE-LINKS.md).
- `gitImport` is separately false by default. Explicitly enabling this boolean
  mounts the four private import routes and a TG/RU/EN navigation link.
  It uses the existing native pool, live Account/MFA checks, trusted
  `native-import` admission scope and isolated Git process budget.
  The binary API is passed directly to its own bounded envelope reader:
  it is not coerced into a JSON body or silently truncated by another module.
  Enabling import does not enable either public-delivery gate.
- `publicProfiles` is separately false by default. Setting it true permits
  the existing explicit per-user publication workflow and anonymous projection.
  It never publishes a draft automatically.
- `publicGit` is independently false by default. Enabling it additionally
  requires a third, distinct `publicGitPool`, authenticated as
  `studio_git_public_reader_backend` with the same verified TLS and bounded
  connection settings. It permits only explicit owner-approved immutable
  snapshots. Neither enabling public profiles nor making a private Git commit
  enables or updates a public repository. Publication controls and withdrawal
  stay available through the private factory when the public gate is closed.

Do not pass an identity-enrollment pool, owner role, superuser, plaintext
connection, browser-selected connection string or provider secret to a client.
The factory accepts no environment variables or credentials over HTTP.

Admission, session-verifier and gateway auth callbacks have a 3.5-second
response deadline. A deadline does not prove cancellation: at most six
underlying host callbacks may remain pending, and their slots are retained
until actual settlement even after a 503 response. Further work fails closed
when this cap is reached. `pendingHostWork` exposes these outstanding callbacks
for shutdown; the host must close a permanently stuck serving process in its
approved shutdown procedure instead of assuming a timeout completed its work. The existing
stores retain their SQL deadlines, final live check, current MFA, catalog
checks and transaction rollback. A failed final verification cannot commit a
mutation. Each factory instance admits at most four concurrent control
requests and two concurrent Git requests; bounded SQL pools and the existing
Git process limits impose additional constraints. These local admission
limits supplement durable database quotas and trusted host rate limiting;
they do not claim a distributed WAF.

## Routes and session boundary

| Origin / binding | Interface |
| --- | --- |
| `https://studio.veyrost.com` | `/`, `/workspace`, organizations, shared projects/issues, discussions, private activity inbox, private profile, native repositories, canonical editor/workspace and review/access pages |
| Same Studio origin | Exact `/auth/start`, `/auth/callback`, `/auth/logout` routes pass to the existing Account gateway |
| Same Studio origin | `/git-import`, `/native-import.js`, `/native-import.css` and binary `/api/native-import` require `gitImport: true`; the default hides navigation and returns503 for direct paths |
| Same Studio origin | Exact module APIs retain their own strict method, Origin, content-type, input and live-session checks |
| Same Studio origin | `/git-publication` and its exact API retain live Account/MFA and repository-owner checks; `/public-repositories` and `/api/public-git/...` require the separate `publicGit` gate |
| Dedicated Git HTTPS origin | Only `gitFetch` handles private `/git/...` advertisement/upload/receive and separately gated anonymous `/public/...` advertisement/upload-pack endpoints; cookies and Origin headers are rejected; public receive-pack is unavailable |
| Private binding only | `revocation` is returned to the host and has no public HTTP route |

The composed workspace serves the exact emitted
`/native-git-workspace.js` and `/native-git-workspace.css` assets. These names
match the workspace HTML; unknown paths retain their denial behavior.

No prefix fallback routes internal Account verification, SQL, revocation,
Git wire protocol or an unknown path. The Account gateway's existing
`/repositories` callback destination redirects explicitly to
`/git-repositories`. This is a navigation alias; the older PostgreSQL text
snapshot model is never imported or silently converted into canonical Git.

The root navigation links only to mounted implementations and uses Tajik,
Russian and English. It provides Account sign-in and a Studio logout action.
It displays no invented project, user or repository data. It stores no tokens
or account data in browser storage. The route shells remain public static
HTML; all private data requests require live authorized sessions.

## Migration and activation order

The isolated test applies these source migrations to an empty, dedicated
PostgreSQL 17 fixture:

1. `buildStandalonePlan('veyrost_studio')`.
2. `studio/native-git-storage.sql`.
3. `studio/native-git-review.sql`.
4. `studio/native-git-lifecycle.sql`.
5. `studio/collaboration-schema.sql`.
6. `studio/project-schema.sql`.
7. `studio/discussion-schema.sql`.
8. `studio/profile-schema.sql`.
9. `studio/native-git-collaboration.sql`.
10. `studio/native-git-draft.sql`.
11. `studio/native-git-public-schema.sql`.
12. `studio/inbox-schema.sql`.
13. `studio/native-git-import.sql`.

When enabling the separate branch lifecycle feature, also apply
`studio/native-git-branch.sql` after native collaboration and draft migrations.
Its two private FORCE RLS tables extend the existing restricted native runtime;
this optional migration is not part of the earlier 13-step fixture claim.

The new combined acceptance candidate additionally applies both
`studio/native-git-branch.sql` and `studio/change-links.sql`, in that order,
after the original13steps. The link migration adds three FORCE RLS tables and
restricted project/native definer bridges without changing the existing
strict catalog counts. Its completed runtime evidence is pending; this
candidate does not revise the older fixture's historical counts.

Production requires a reviewed migration ledger matching its actual existing
schema. This list is not permission to rerun one-time migrations or replace
existing tables. Every role stays NOLOGIN in source; only the disposable
acceptance fixture generates temporary passwords and enables its three local
backend logins. No production connection string is accepted by the fixture.

Before activation, complete private Account restore evidence, deleted-record
suppression, approved retention/recovery, provider settings and SSO/RLS gates,
current Edge parity, real Studio product session integration, private native
Git host isolation and ingress, actual provider capacity and release approval.
Individual logical limits are not a promise that their simultaneous worst
cases fit a particular free-tier database. Include table/index/WAL overhead,
existing data, backup headroom and all enabled modules in the capacity check.
The current provider quota must be read again at release.

## Optional branch acceptance boundary

The dedicated canonical-draft workflow additionally exercises branch lifecycle
through the real composed workspace/editor and branch API. It uses
`gitBranches: true` with the branch migration in an isolated PostgreSQL/Git/
Chromium fixture. Optional public Git, import and inbox routes retain their
separate acceptance scope; this fixture does not establish a new all-modules
production or migration result.

See the [branch lifecycle runbook](STUDIO-BRANCH-LIFECYCLE.md) for the
immutable source, completed run and retained correction evidence. Source flags
remain off by default and hosted databases are unchanged.

## Additive change-link acceptance boundary

The new helper retains the entire existing combined phase and then uses fresh
synthetic identities against actual PostgreSQL/TLS, native Git and the composed
HTTPS backend. Its source covers current authority, replay/races, real30commit
history, visible17repository paging, bounded64PR choice, branch rename/delete/
restore, reserved removal, catalog drift and full three-language browser
journeys. Explicit fixture-only unreachable snapshots, prior quota histories
and saturation setup are labeled separately from real product mutations.

Only settled phases may rotate synthetic sessions; the original240000ms
lifetime and old-session denial remain. The workflow uses the supported paired
Playwright1.66.0/Chromium160.0.8195.19 runtime with its original network, memory,
CPU, process and filesystem bounds. The [feature runbook](STUDIO-CHANGE-LINKS.md)
will record the exact integrated source and completed outcome; no pending
scenario is a PASS or a real Account/provider delivery claim.

## Actual combined acceptance

`.github/workflows/studio-product-integration.yml` checks out the exact PR
head. Its disposable PostgreSQL 17/Git/Chromium container has no external
network, a read-only root and source mount, a non-root user, dropped
capabilities, no new privileges, two CPUs, 2 GiB RAM, 256 PIDs and a bounded
noexec temporary filesystem. Database connections use TLS with verified CA
and SCRAM. Temporary fixture data and credentials are never exported.

The test uses three synthetic Account subjects and two organizations in the
same database. It verifies:

- All optional tables retain FORCE RLS, original role defaults are NOLOGIN
  and every real store passes its own catalog and least-privilege checks.
- Shared issue and message persistence, cross-organization and team denial,
  private profiles, and the same actual actor through each API.
- Organization repository adoption and team grants, a real HTTPS Git clone,
  canonical object identity, strict Git integrity and the canonical workspace
  beside all other schemas.
- Public profile publication only behind the explicit public gate, exact
  anonymous field projection, no Account identity leakage, and withdrawal
  through the default private backend.
- Canonical branch creation, actor-private draft IDOR rejection, save/stage/
  commit and real authenticated Git fetch verify the exact new object.
- Separately enabled private import consumes an original full-history binary
  bundle larger than64KiB through its own bounded envelope. Original bytes,
  refs, OIDs and binary data survive SQL persistence and actual private
  clone/fsck. Replays are idempotent; a changed Account subject and another
  user's private repository access are denied. Actual browser upload, inspect,
  explicit confirmation and repository navigation persist a second import
  under the intended verified actor.
- Current discussion/project metadata reaches a private inbox without copying
  message bodies or other actors' identities. Stale-account acknowledgement
  and cross-organization requests are denied.
- Explicit owner consent publishes a pinned snapshot through the separate
  function-only anonymous pool. An actual anonymous clone retains that exact
  snapshot while a subsequent real browser commit stays private. Withdrawal
  through the default private backend closes anonymous web and Git access.
- One membership removal denies subsequent project, discussion, inbox, draft
  and Git access, including a previously issued broker grant. Identity-owned
  profile data stays separate. Existing explicitly published snapshots require
  explicit withdrawal; removal is not a promise to recall public copies.
- Session revocation denies all private module APIs, and a trusted-admission
  denial returns no private result.
- Real Chromium navigation across every mounted module, TG/RU/EN, responsive
  root navigation, automated axe checks on that navigation, keyboard access,
  a persisted cross-user comment/private inbox acknowledgement, actual canonical
  editing/staging/commit, cookie-free anonymous pinned README and logout
  delegated to the fixture gateway.
- Shutdown, pool drain, NOLOGIN rejection and preservation of the actual
  shared records and canonical bundle digests.

Only the identity/provider admission is synthetic. The tests do not verify
real email, OAuth, production Account delivery, a deployed private server or
production customer data. Individual feature workflows cover their deeper
security, concurrency and UI cases; this combined fixture does not claim to
repeat every one of them.

Record pass/fail from the completed workflow for the exact reviewed commit.
Source presence and syntax parsing are not acceptance evidence.

## Rollback

1. Stop new admissions on both origins. `backend.stop()` is one-way and
   prevents new control and Git requests and stops the new editor, inbox and
   public Git and import submodules. In-flight inbox/public Git/import checks see the stop.
   Already-admitted draft operations retain their normal final live-session,
   permission, revision and deadline checks and must be drained; draft stop
   prevents new admissions rather than promising cancellation.
   `activeRequests` is an aggregate drain counter including nested module/SQL
   work; it can count nested layers of one request. `pendingHostWork` similarly
   includes pending callback slots at each layer, including after a response
   timeout. Both must be zero before the serving pools are closed.
2. Drain admitted requests, pending host callbacks and all three serving pools. Existing in-flight
   operations retain their final live checks; stopping new admission alone
   is not termination of an existing SQL session.
3. Disable the corresponding backend logins and terminate any remaining serving sessions
   in the approved maintenance procedure. NOLOGIN alone does not close them.
4. Keep all tables, canonical bundle bytes, membership/ACL barriers, request
   history and audit. Never route an adopted repository through an old
   owner-only fallback.
5. Re-enable only a reviewed composition and matching migrations after
   private integrity/recovery checks. Keep import and both public gates off until separately
   approved. Turning off public delivery alone retains a live private withdrawal
   path; stopping the whole backend does not promise that existing public copies
   elsewhere are erased. No destructive schema rollback is included.

The test rehearses this with retained synthetic records. Recovery of real
customer data remains a separate blocked release gate.

## New module boundaries

The canonical editor persists explicitly uncommitted actor-private drafts; it
never converts IndexedDB or PostgreSQL text snapshots into Git. Only an
explicit staged commit updates canonical objects and refs. Public publication
copies an approved complete bundle and does not follow subsequent private
pushes. The activity inbox projects current authorized source metadata and
stores private monotonic read watermarks; it has no delivery worker or realtime
connection. Private import retains the original accepted bundle and an immutable
request receipt; it never overwrites an existing repository or grants public access.
See the dedicated editor, public snapshot, import and inbox documents for
their quotas, source-specific tests and retained-data limits.

Public file content is rendered as inert text or downloaded as a verified
attachment. No customer HTML application is hosted on the Studio or Account
cookie namespace, and no custom domain/DNS/certificate is activated here.
