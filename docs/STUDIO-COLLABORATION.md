# Private Studio organizations and teams

This is an opt-in source candidate for the dedicated Studio PostgreSQL 17
database. The existing serving Workers do not import or enable it. No
production database, Account identity, role login, domain, invitation delivery
or paid service is changed by this increment. Read the exact-head CI result and
independent review before merging; source merge is not release approval.

## Connected scope

The /organizations page supports English, Russian and Tajik and calls the
persisted /api/collaboration service. It supports organization creation,
globally unique stable namespaces, descriptions/settings, organization lists,
membership roles, owner promotion, removal and leaving, teams and team
membership, invitation creation/acceptance/decline/revocation, and recent audit
history. No fake messages or local-only organization database is used.

Every organization mutation takes an organization revision supplied by the
view, except initial creation and one-use invitation consumption. A concurrent
change returns a conflict; the user must refresh and review it. Every accepted
mutation has one audit row and increments the organization's authority
revision. The namespace remains stable when display settings change.

This increment does not connect canonical Git repositories to organizations.
There is no unused repository-grant registry or claim that a team can yet clone
another person's repository. Native Git's existing owner boundary stays intact.
Before adding sharing, implement separate actor versus storage-principal
authorization in every SQL read/write and in the Git broker, and bind temporary
grants to the current organization/repository authority revision. Do not pass an
organization owner's Account ID as a different user's identity.

## Joining from a private invitation

A signed-in recipient can see pending invitations on **Organizations** before the organization creation form. **Enter invitation code** names the intended organization and role and focuses the masked field. If the invitation has not appeared yet, the same page accepts a complete one-time code entered manually. Leave through the normal workspace navigation to switch Accounts; the code does not travel with a link or through browser storage. The recipient must first sign in through approved Studio admission and share the Account identifier shown in Organizations privately; an organization invitation does not grant Studio admission. Only the designated, currently verified Account can accept it. After server-confirmed membership, the page shows the assigned role and direct language-only links to shared projects and discussions. Re-inviting a former member restores only the new organization role; old team assignments remain removed.

The creator sees the raw code only after the same Account and current pending
invitation are reverified. The verified same-Account subject must also match on
the organization-list, invitation-inbox, and organization-detail responses before
their data is rendered. A switched Account, private-view loss, or failed refresh
never exposes the previous issuer's code. If confirmed creation cannot
show the code, **Invitation history → Revoke invitation** provides recovery.
If creation is uncertain, refresh and verify before attempting any replacement.
The backend cannot read a prior raw code back from the stored hash.


## Permission contract

| Actor | Organization authority |
| --- | --- |
| Owner | Settings, invitations, team administration, member roles/removal, promotion of an existing member to owner or administrator; typed current namespace confirms role changes. |
| Administrator | Settings, invitations and team administration; manage only roles below administrator. Cannot create/change/remove an owner or administrator. |
| Maintainer, developer, reviewer, read-only member | Read permitted organization/member/team metadata; accept/decline their own invitations; leave their own membership. Repository permission differences require the later native authorization integration. |
| Team maintainer | Rename that team and manage lower team roles among already active members of the same organization. Cannot create a new organization membership, create another team maintainer, remove a maintainer, or change an organization role. |
| Team developer, reviewer, read-only member | Read the team's organization-visible metadata. These roles do not grant native Git access in this increment. |
| Non-member | No organization details or member/team/audit data. A specifically invited subject can see the minimal name/namespace/role/expiry for its invitation. |

The member list identifies the signed-in member, and role changes start from the
selected member's actual current role. Choosing the same role does not write a
new revision or revoke invitations. The sole Owner sees the real two-step
handover: invite a person if needed, promote a different existing active member,
and verify their role before leaving. This is not an atomic ownership transfer.
Leaving clears visible private organization details only after server
confirmation; return requires a fresh invitation. Membership actions from an
open panel are rejected if another tab has switched its Account.

A last owner cannot leave, be removed or be demoted. All writes acquire the same
bounded pilot advisory lock followed by the organization row lock; owner-count,
capacity and permission checks run under those locks. Concurrent owner departures
have at most one winner. Reads of membership details hold an organization share
lock through the final live-session check. Organization-list and invitation-inbox
reads also hold a shared form of the mutation advisory lock, so membership changes
cannot enter a later READ COMMITTED query without having been covered by the lock. Permission revocation therefore has a
single order across backend instances, independent of in-memory caches.

Removing a membership also removes its team memberships and revokes pending
invitations issued by or addressed to that member. Any organization role change
revokes pending invitations under that member's previous authority. Consumption
also rechecks the inviter's current role. Rejoining requires a new invitation;
old invitations cannot restore permissions.

## Invitations and identity

Invitees must already be enrolled from the verified Account issuer. The
recipient is an exact Account subject UUID, never a caller-supplied email or
display name. The page shows the current user's own identifier so it can be
shared privately. This is not a public identity directory.

The backend generates a random 256-bit code and invitation UUID. PostgreSQL
retains only SHA-256 of the random code, exact recipient, inviter, requested
role, expiry and lifecycle state. The creation response shows the code once.
No raw code is written to browser storage, a URL, audit row, provider, email,
log or repository. The owner must deliver it privately to the intended
recipient. This code implementation does not send messages to real people.
Losing the response requires revocation and a fresh invitation.

The recipient needs its own current verified Studio session and recent MFA.
Acceptance checks both the identity and code, consumes it once and creates the
membership in one transaction. Decline is allowed by the named subject without
the code because it grants no access. A stolen code cannot be accepted by
another Account identity. Expired, declined, revoked and consumed codes fail.
An administrator invitation requires an owner; owner invitations are forbidden.
Ownership is granted only to an existing member by the separately confirmed
role-change action.

## Private backend composition

Apply studio/collaboration-schema.sql only to the dedicated veyrost_studio
PostgreSQL 17 database after the existing identity schema and independent
private recovery/release gates. It creates six tables in
studio_collab_private and three separate NOLOGIN roles. It neither changes the
16 existing snapshot/identity tables nor grants access to native Git.

All six tables have ENABLE and FORCE RLS. The non-login owner has the private
internal-command policy; runtime and backend roles have no direct table or
column access. Only the narrowly scoped security-definer command(text,jsonb)
function is executable by runtime. That function has an empty search path,
row_security=on, strict argument allowlists and database-level membership/RBAC.
The owner role is not granted to runtime or its backend login. This model does
not claim that possession of the trusted backend database credential is a
customer-safe SQL interface.

After a separately approved release, provision a distinct private
studio_collab_runtime_backend TLS/SCRAM pool with maximum two connections,
strict CA/hostname verification and connection/query timeouts. Do not use the
identity writer, database owner, native Git pool, public PostgREST, an
HTTP-supplied DSN or transaction pooling that loses session settings.

Compose createStudioCollaborationBackend({enabled:true,pool,gateway,admit})
with the existing studioGateway instance. Its verifyBrowserSession and
verifyLiveSession bind the actual Account subject and live product session.
Mount only /organizations, /collaboration.js, /collaboration.css and
/api/collaboration beside the gateway's auth routes. Leave private Account
revocation on its service binding. The default enabled=false returns 503.

The store verifies actual PostgreSQL TLS and restrictive role/catalog state on
every transaction, sets the actor/session/MFA lifetime from verified server
identity, verifies that live session before SQL and again before commit, and
rolls back after cancellation or failed final verification. It refuses missing
RLS/FORCE RLS, changed role privileges, direct table grants, owner membership or
public function execution. No role or subject supplied by the browser is used
as authentication. Body input is strict UTF-8 JSON bounded to 4 KiB/3 seconds.
Unsafe origins, query parameters, Authorization headers, encodings and unknown
arguments fail closed.

The admission callback is mandatory and must use a trusted ingress identity
and bounded per-subject/per-origin limiter. A false result is HTTP 429, with no
database operation. The application does not invent a production limiter or
provider quota merely from a callback's existence.

## Pilot limits

| Boundary | Limit |
| --- | --- |
| Organizations globally / owned by one subject / memberships per subject | 100 / 8 / 32 |
| Active members / lifetime membership rows per organization | 64 / 128 |
| Teams per organization / members per team | 16 / 32 |
| Lifetime invitations per organization | 128 |
| Ordinary authority revisions / maximum including reserved revocations | 2,048 / 4,096 |
| Invitation validity | 1–168 hours |
| Namespace / name / description | 4–40 ASCII namespace characters / 80 / 500 characters |
| Inbox / visible audit entries | 100 / latest 100 |
| API request / response | 4 KiB / 256 KiB |
| PostgreSQL statement / lock / idle transaction | 5 seconds / 2 seconds / 10 seconds |
| Recent MFA | Strictly less than five minutes |

The final 2,048 revisions are reserved for membership/team removal, leaving,
team deletion and invitation decline/revocation. These actions only reduce
existing authority; their bounded finite objects fit within that reserve.
Creation, acceptance, settings and role changes stop at the ordinary limit.
The last-owner rule remains mandatory even in the reserve. Quota exhaustion
must never force an owner to retain removable access.

Lifetime limits include declined/revoked invitations and audit history. They
bound pilot storage rather than deleting evidence to free quota. They are not
provider billing meters. Namespace uniqueness reserves a name without
publishing the organization's private metadata. The frontend uses textContent,
strict CSP, no-store responses and bounded fetches; leaving the page aborts
requests and clears private state and codes. It uses no browser persistence.

## Actual isolated acceptance

Run node --test tests/studio-collaboration.test.mjs for transport/validation
regressions. Run bash scripts/studio-collaboration-postgres.sh in the prepared
disposable PostgreSQL 17/Chromium environment. The latter creates only a fresh
loopback TLS/SCRAM cluster with random fixture credentials and refuses a
different fixture cluster identity. It removes that cluster on exit.

The dedicated GitHub Actions workflow runs it with external network disabled,
read-only source/root, no capabilities or privilege escalation, bounded
CPU/RAM/processes and private temporary storage. Chromium's CI-only sandbox
override is confined to that synthetic container; it is not production Git or
customer-code isolation.

The database acceptance uses three independent enrolled subjects and two
organizations, actual SQL transactions, owner races, one-use invitation races,
revocation, cross-organization team IDs, MFA/session failures, final-check
rollback, catalog drift and direct SQL/role escalation denial. The real
Chromium pages call the actual HTTP factory and that same restricted
PostgreSQL store through intercepted synthetic origin requests. Only the
Account proof service is a fixture; organization/member/team persistence is
not mocked. Browser acceptance includes invitation delivery by synthetic
code, another identity's team edits, revoked access, three locales, literal
XSS text, mobile reflow, stale response cleanup and restored-page reload ordering.

This does not establish production Account/SSO acceptance, recovery of customer
data, private Git hosting or availability. Consult the exact immutable run
before recording tests as passed.

## Rollback and recovery

Before release inventory the six private tables and role/function catalog in
the existing encrypted Studio recovery process; preserve identity UUIDs,
organization revisions, memberships, invitation state and audit rows together.
Never export raw customer identity metadata to public CI. A real private
restore, applicable suppression inventory and approved retention/hold policy
remain separate release gates.

To roll back application activation, first disable the collaboration routes
and stop/drain the dedicated backend pool. Verify all four routes fail closed,
then restore the backend role to NOLOGIN through the approved private operator
path. NOLOGIN alone does not terminate existing connections; route isolation
and draining are required before that role change. Preserve the six tables and
their RLS, grants and records for recovery. No production down migration drops
customer records or weakens permissions. Existing snapshot/native Git paths
keep their original authorization.

The synthetic acceptance exercises disabled-route rejection and NOLOGIN
connection denial while retaining organization and audit rows. It is a
rollback rehearsal, not authorization to revoke real customers. Database
restore must additionally reapply all post-backup membership/invitation
revocations and erasure suppression before enabling any route. Never restore
a previously consumed invitation to pending. Team deletion is a deliberate
membership mutation with audit evidence, not account erasure or a new legal
retention policy.
