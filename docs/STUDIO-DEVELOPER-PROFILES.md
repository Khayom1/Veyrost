# Studio developer profiles

## Source scope and release state

This is an opt-in private Node/PostgreSQL candidate. It adds a permanent unique
username, private display-name/biography drafts, a saved publication preview,
explicit publication consent, withdrawal, private revision/audit history and
anonymous published-profile pages/search. The TG/RU/EN interface calls the real
persisted API. It creates no production route, DNS record, login or provider
resource.

A profile begins private. Editing a draft never changes an existing public
snapshot. Publishing copies only the saved username, display name and biography
after the current Account actor supplies the exact phrase PUBLISH username and
the expected revision. Unsaved fields cannot be published by the UI. Withdrawal
removes the public snapshot from subsequent reads/search while preserving the
private draft, reserved username and audit evidence. Previously delivered copies
cannot be recalled.

Avatar uploads, organization membership display, repository/activity feeds,
verification badges, messages and full account erasure are not included. No
person, follower count or activity is invented. This source does not claim that
publication or anonymous routes are active in production.

## Installation and composition

Apply the existing identity schema, then the reviewed collaboration schema, then
studio/profile-schema.sql only in the dedicated veyrost_studio PostgreSQL 17
database after the separate recovery and release gates. The migration creates
two tables in studio_profile_private and changes no existing identity,
organization, repository, order or Account relation.

Compose createStudioProfileBackend with the existing Account-bound gateway and
the private studio_collab_runtime_backend pool. The editor's company/product header links to the host's real / navigation. The default enabled=false refuses
every route. A separate publicEnabled=false default blocks both anonymous
routes and publication, while a previously stored snapshot may still be
withdrawn through the admitted private API. No browser parameter controls either
gate.

The private pool requires TLS with CA/hostname verification, SCRAM, maximum two
connections, connectionTimeoutMillis=5000, query_timeout=6500 and appropriate idle
timeouts. The store refuses missing or unbounded pool options and limits each live verifier call to 3.5 seconds. Failed transactions destroy their connection; late verifier work cannot reuse it, and a connection obtained after the acquisition deadline is discarded. The required admit callback must enforce the host's shared ingress
rate/concurrency limits separately for private-profile and public-profile
requests. A missing or failed limiter refuses access. An always-true synthetic
fixture is not a production limiter.

Routes:

| Route | Authority |
| --- | --- |
| /profile and POST /api/profile | Static private editor shell; persisted actions require the current verified Account session and recent MFA |
| /developers | Anonymous directory shell, only with the separate public gate |
| /developers/username | Published-profile page; private and unknown usernames return the same not-found response |
| GET /api/developers/username | Published snapshot only |
| GET /api/developers?query=...&after=... | Literal public username/name search with an explicit username cursor |
| /profile.js and /profile.css | Static script and styles |

The host mounts these exact paths beside its existing authentication routes.
The serving Studio Worker does not import or activate this factory.

## Identity, consent and visibility

The Account subject always remains the actor. No organization membership is
required to manage one's own profile. The browser cannot select a subject, role,
email or author. Account live verification occurs before SQL and again before
commit. Current non-anonymous MFA must be strictly less than five minutes old.
Public reading never calls Account or consumes an Auth token.

The username is lowercase ASCII, 3–32 characters, starts with a letter, ends
with a letter/digit and permits digits and hyphens internally. Reserved platform
names and the veyrost- prefix are refused. Names are immutable, globally unique
and retained when private or withdrawn. A collision reports only that the name
is unavailable; it does not identify its owner.

SQL derives the subject from server-set transaction-local authority. FORCE RLS
and function-only runtime privileges prevent direct table/column reads/writes.
The non-login owner is the only internal policy role. Catalog checks reject
unsafe role options, changed connection limits, table/column/function grant
drift, missing FORCE RLS or changed definer ownership/search path. The trusted
backend credential is not a customer SQL interface.

Publication is a dedicated command; it cannot be smuggled into draft save.
Expected revisions protect drafts and publication consent from stale views. Save and withdrawal also require the immutable expectedUsername from the viewed profile. SQL compares that value only with the current actor's locked row; it never selects an owner from it. A different Account session in another tab cannot apply an old editor to a same-revision profile belonging to the new cookie subject.
The browser retains conflicting form input for deliberate reconciliation.
The SQL row lock and a shared/exclusive advisory gate serialize publication,
public reads and withdrawal across backend instances. A read admitted before
withdrawal may complete first; all subsequent reads exclude the snapshot.

## Public data contract

Public responses contain only:

- username
- displayName
- biography

There is no Account subject UUID, email field, security state, session/device
metadata, organization membership, private activity, draft, audit, revision or
private count. An exact result allowlist in the store and API refuses unexpected
fields instead of forwarding them. Search reads current published columns
directly; there is no separate stale search index or public cache.

The biography is text chosen by its author. If an author deliberately types
personal information into those fields, the saved preview and consent apply to
that text; the service never copies Account email or other private metadata
automatically. Text is rendered as text nodes, without HTML, external images,
links, Markdown execution or customer JavaScript.

Every response, including anonymous errors, is no-store with no-sniff, strict
CSP and no-referrer. Private writes require same-origin POST, exact JSON shape
and no bearer override or encoded body. Public fetches omit browser credentials.
Page exit clears private drafts and aborts requests; a restored page starts a
new verified read. No profile data, token or retry secret is stored in browser
storage. Manual Refresh is the only update mechanism.

## Bounds and privacy reserve

| Boundary | Limit |
| --- | --- |
| Profiles | One per enrolled subject; 256 globally |
| Username / display name / biography | 32 / 80 / 512 characters at the API |
| Profile text, including public snapshots | 256 KiB globally, measured in PostgreSQL octets |
| Ordinary revisions / total with withdrawal reserve | 256 / 257 per profile |
| Ordinary audit events | 8,192 globally |
| Private owner writes | 24 per hour, persisted in audit |
| Public search page | 10 records plus one look-ahead row |
| Private audit page | Latest 50 records |
| Request / response | 8 KiB / 64 KiB |
| Admission / body / operation | 3.5 seconds / 3 seconds / 8 seconds |
| SQL statement / lock / idle transaction | 5 seconds / 2 seconds / 10 seconds |

Withdrawal is exempt from ordinary event, text and owner-write quotas.
After the global ordinary event limit, at most one remaining public snapshot
per profile can be withdrawn; republication is refused. The maximum reserve is
therefore 256 additional events. Repeating withdrawal on an already private
profile does not spend another revision.

These bounds do not establish provider disk headroom or free-tier entitlement.
The ingress limiter still applies to all requests. Before production activation,
validate actual usage, database/index overhead, moderation/abuse handling,
privacy processor inventory and zero additional cost.

## Actual acceptance procedure

The dedicated studio-profiles.yml workflow uses a fresh PostgreSQL 17
loopback TLS/SCRAM cluster and a restricted role inside a network-disabled,
read-only-root, unprivileged container with CPU, RAM, PID and disk bounds.
Only synthetic Account identities and locally generated credentials are used.
Chromium calls the real API and database; only Account proof delivery is a
fixture. The browser sandbox override belongs only to this contained CI
fixture, not a production isolation claim.

The suite exercises three independent browser identities, no required
organization membership, private/unknown equivalence, subject injection,
reserved/duplicate username, draft versus public snapshots, stale consent,
anonymous allowlists/search, publication and withdrawal ordering, cross-session
CAS, equal-revision cross-tab cookie switching, a hung/late live verifier, revoked/live proof rollback, role/catalog drift and immutable audit.
It also tests real UTF-8 global quota contention, reserved withdrawal under
per-owner/per-profile/global limits, anonymous pagination, TG/RU/EN, four
viewport widths, axe accessibility, keyboard operation and late response
clearing. Operator-seeded synthetic rows are used only to reach storage/audit
ceilings efficiently; they are not product demo records.

Creating this source or reading this document is not evidence that those tests
passed. Use the immutable head and its exact workflow logs before recording
isolated acceptance.

## Rollback, retention and recovery

Before a live release, add profiles, public visibility and profile events to
the private Studio backup and privacy-product inventory. A real private restore
and approved retention/hold policy remain mandatory. Full account erasure is
not implemented here: an approved processor must withdraw public visibility
before removing an identity or applying an erasure/suppression decision.

To stop the feature, disable both private/public profile routes, drain the
private backend pool and preserve both tables and audit. If isolating the entire
collaboration backend, return its role to NOLOGIN after draining; this shared
role also serves organization functionality. Do not revoke that shared role
while claiming organizations remain available.

The isolated test verifies disabled routes, NOLOGIN new-connection refusal and
retained profile counts. It does not restore real customer data. A private
restore must replay post-backup withdrawals and approved erasure suppression
before reopening public lookup/search; an old backup must never republish a
withdrawn snapshot. No automatic expiry, destructive down migration or legal
retention policy is created by this increment.
