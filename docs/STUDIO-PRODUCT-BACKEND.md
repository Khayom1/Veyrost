# Combined private Studio backend

## State and purpose

This source candidate composes the Account-bound Studio gateway with the real
organization, project, discussion, profile and canonical Git implementations.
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
- `publicProfiles` is separately false by default. Setting it true permits
  the existing explicit per-user publication workflow and anonymous projection.
  It never publishes a draft automatically. Public Git remains unavailable in
  this factory until its own separately reviewed implementation is connected.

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
| `https://studio.veyrost.com` | `/`, `/workspace`, organizations, shared projects/issues, discussions, private profile, native repositories, Git workspace and review/access pages |
| Same Studio origin | Exact `/auth/start`, `/auth/callback`, `/auth/logout` routes pass to the existing Account gateway |
| Same Studio origin | Exact module APIs retain their own strict method, Origin, content-type, input and live-session checks |
| Dedicated Git HTTPS origin | Only `gitFetch` handles native Git advertisement/upload/receive endpoints; browser cookies and Origin headers are rejected |
| Private binding only | `revocation` is returned to the host and has no public HTTP route |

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

Production requires a reviewed migration ledger matching its actual existing
schema. This list is not permission to rerun one-time migrations or replace
existing tables. Every role stays NOLOGIN in source; only the disposable
acceptance fixture generates temporary passwords and enables its two local
backend logins. No production connection string is accepted by the fixture.

Before activation, complete private Account restore evidence, deleted-record
suppression, approved retention/recovery, provider settings and SSO/RLS gates,
current Edge parity, real Studio product session integration, private native
Git host isolation and ingress, actual provider capacity and release approval.
Individual logical limits are not a promise that their simultaneous worst
cases fit a particular free-tier database. Include table/index/WAL overhead,
existing data, backup headroom and all enabled modules in the capacity check.
The current provider quota must be read again at release.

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
- One membership removal denies subsequent project, discussion and Git
  access, including a previously issued broker grant. Identity-owned profile
  data remains separate from organization membership.
- Session revocation denies all private module APIs, and a trusted-admission
  denial returns no private result.
- Real Chromium navigation across every mounted module, TG/RU/EN, responsive
  root navigation, automated axe checks on that navigation, keyboard access,
  a persisted cross-user comment, and logout delegated to the fixture gateway.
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
   prevents new control and Git requests; `activeRequests` reports both kinds
   and `pendingHostWork` also includes host callbacks whose response timed out.
2. Drain admitted requests, pending host callbacks and the two private pools. Existing in-flight
   operations retain their final live checks; stopping new admission alone
   is not termination of an existing SQL session.
3. Disable both backend logins and terminate any remaining serving sessions
   in the approved maintenance procedure. NOLOGIN alone does not close them.
4. Keep all tables, canonical bundle bytes, membership/ACL barriers, request
   history and audit. Never route an adopted repository through an old
   owner-only fallback.
5. Re-enable only a reviewed composition and matching migrations after
   private integrity/recovery checks. Keep the public profile gate off until
   separately approved. No destructive schema rollback is included.

The test rehearses this with retained synthetic records. Recovery of real
customer data remains a separate blocked release gate.
