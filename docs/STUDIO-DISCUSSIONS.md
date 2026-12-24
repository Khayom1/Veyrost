# Private organization and team discussions

This increment is an opt-in source candidate. The serving Workers do not import
or enable it. It sends no notifications or invitations, provisions no runtime,
changes no production database or login, and creates no paid service. Merge is
not release approval. Its prerequisite is the persisted organizations/teams
implementation described in STUDIO-COLLABORATION.md.

## Recovering discussion access

If current Studio admission or recent Account MFA is no longer available,
Studio clears the private conversation, local composer, edits and any pending
post. It does not send or retry any message automatically.

Open Studio from the recovery panel and follow its Account sign-in and MFA
instructions when prompted. Then return to the discussion tab and choose
**Reopen discussions** to see only currently available organizations. Pick the
conversation again and check its history before repeating any earlier send.
The link is the fixed Workspace page with optional language only. It carries no
Account, organization, channel, draft or return identifiers. The existing
five-minute approval rule and tenant permissions are unchanged.

A weak connection can lose a message acknowledgment. The composer distinguishes
sending, unconfirmed and posted. One unconfirmed message stays read-only in the
same tab and only appears in its original discussion. Refresh and language
selection do not send it. **Retry message** uses exactly the same post and
idempotency key; resolving an acknowledgment is not a read receipt. A confirmed
post clears the composer before history refresh. If history cannot load, refresh
it rather than posting again. **Stop tracking** is local and cannot remove a
message the server may have received. Closing or reloading the tab, or losing access, clears
the local record; this is not an offline queue.


## Connected product scope

The /discussions page and /api/discussions backend share actual PostgreSQL
persistence. English, Russian and Tajik controls support organization and team
channels, plain-text messages, one-level thread replies, author edits, retained
tombstones, search, pagination, unread cursors, opt-out foreground updates, manual refresh, private author
hiding, abuse reports, moderator report closure and recent audit events.

There are no fake conversations, local-only organization records, WebSockets,
direct messages, external deliveries, or polling of background tabs. While a channel is open, the foreground view makes at most one bounded read per cycle: after 5 seconds when changing, backing off to 20 seconds when idle and 60 seconds on transient failure. The last ten displayed sequence positions are rechecked for edits, removals or hidden authors as newer messages arrive. Opening a channel shows the latest 20 sequence positions; earlier pages are explicitly prepended in bounded reads. Older edits, search results and thread views can be refreshed manually. Nothing is marked read automatically. The pause button, hidden tab, navigation, page replacement and manual work cancel the pending read. Incoming posts do not replace the composer or its selection; edits to existing messages defer replacing the message list. Denied membership/session clears the private view. This is bounded polling, not guaranteed instant delivery. Repository discussions require the later native
repository collaboration authority; this candidate does not grant Git access.

## Authorization and private teams

Every request requires a verified Account-bound Studio session and MFA less
than five minutes old. Identity comes from studioGateway, never a browser role,
subject field, bearer token or organization owner's identity. The backend
checks that live session before the command and again before committing.

SQL takes a SHARE lock on the organization before reading current membership
and team membership. Existing collaboration membership/team writers take an
UPDATE lock on that same organization row. The read or mutation keeps its SHARE
lock through the final live-session proof and commit. Removal therefore orders
with discussion reads, search, pagination, unread updates and writes across
backend processes.

Organization channels are visible to active organization members. Team channels
require current membership in that exact team, with an explicit moderation
exception for organization owners and administrators. This is an intentional
product permission, shown here rather than silently inferred from a broad role.
Team maintainers may manage their own channels. An organization read-only role
cannot post, edit or create/manage a team channel, even if an old team-maintainer
assignment remains. Team read-only members may read but cannot post.

Deleting a team never changes its channel to organization-wide visibility.
The channel retains the old opaque team ID; former team members lose access.
Organization owners/administrators may still inspect the retained channel for
moderation. A new channel cannot be created for a removed team. The implementation
does not reassign the old channel to a newly created team.

Edits require the original author, a current writable channel and matching
message revision. Owners and moderators cannot rewrite someone else's words.
An author or authorized channel moderator can hide a message using a tombstone.
The old body remains in private storage under the release's retention rules;
read/search/receipt-style responses do not reveal it. Replies to an existing
root are supported; arbitrary recursive threads and cross-channel parents fail.

## Message integrity, mute and report semantics

Each post has an owner-bound random idempotency key. SQL stores a normalized
request fingerprint, so repeated submission returns the same message, a changed
payload conflicts, and replay after a tombstone cannot recreate content.
Concurrent edits with one revision have at most one winner. No browser state is
accepted as authorization.

Hidden authors are a personal feed mute, not an access revocation or a contact
ban. A mute excludes that author's messages from the muting user's feed, search,
thread results and unread count. It does not stop another current member from
reading historical messages and does not erase moderation cases. The interface
says Hidden authors / Show author; API action names block/unblock implement only
this stated mute scope. Mute rows and their bounded transition count are retained.

An active reader can report a message using a bounded reason enum. Only that
reporter and the channel's authorized moderators can read the case. Duplicate
reports by the same subject return the existing case. A moderator may resolve
or dismiss a pending case; closure is one-way, audited and sends no message.
Reports contain a reference to the current retained message, not a forensic copy
of every historic edit. Private audit events contain IDs/action/timestamps, not
message bodies, tokens, email addresses or a copied credential.

Unread state is an owner-bound monotonic cursor. The user chooses to mark the
displayed full-channel messages as read. Search or a filtered thread does not
automatically advance the channel cursor. No notification delivery is implied.

## Storage and resource controls

| Boundary | Candidate limit |
| --- | --- |
| Channels per organization / globally | 8 / 256 |
| Messages per channel / organization / globally, including tombstones | 128 / 256 / 4,096 |
| Message body | 2,048 UTF-8 bytes |
| Posts per actor and organization | 6 per minute, 30 per day |
| Edits per message / actor per minute | 10 / 12 |
| Response page | 20 messages or reports, at most 128 KiB |
| Search text | 2–80 characters, literal text |
| Reports per actor per day / organization / globally | 8 / 128 / 8,192 |
| Retained mute pairs per organization / globally | 128 / 2,048 |
| Changes of one mute pair | 8; a final transition is unmuted |
| Ordinary / maximum audit events per organization | 2,048 / 4,096 |
| Ordinary / maximum audit events globally | 32,768 / 65,536 |
| API input / body deadline | 6 KiB / 3 seconds |
| Store concurrency / pool size | at most 2 / at most 2 |
| Pool connection / client query timeout | at most 5 / 6.5 seconds |
| SQL statement / lock / idle transaction timeout | 5 / 2 / 10 seconds |

The reserved audit tail permits bounded mute/unmute changes, tombstones, report
closure and a one-way channel archive. Ordinary posting, edits and settings stop
at the normal limit. Retained object/transition limits bound the number of these
remaining control changes. No history is deleted to create capacity. A channel
can be archived at the end of its ordinary settings revision allowance.

These are application admission/storage caps, not proof of a provider's billing
allowance. A trusted ingress and per-subject admission limiter is mandatory.
Existing provider quotas and usage must be checked before separately approved
activation. The app does not claim a production limiter exists because a
callback was supplied. The frontend bounds response size, deadlines, DOM pages
and page lifetime; navigation clears private state and aborts in-flight reads.
It stores no session, message or draft in browser storage.

## Private backend composition

Apply studio/discussion-schema.sql only to the dedicated PostgreSQL 17 Studio
database after collaboration-schema.sql, private recovery and release approval.
The new studio_discussion_private schema has six FORCE RLS tables: channels,
messages, reads, blocks, reports and audit. The existing non-login
studio_collab_owner owns them; runtime/backend have no direct table, column or
sequence access. Only the security-definer command(text,jsonb) function is
executable by studio_collab_runtime, with an empty search path and row_security
enabled. The trusted backend credential is not a customer SQL interface.

Use createStudioDiscussionBackend({enabled:true,pool,gateway,admit}) with the
same private collaboration pool and actual studioGateway. Pool size and
connection/query deadlines are verified by the store; actual TLS certificate
and hostname verification and restricted role/catalog state are checked on
each checkout. Membership authority still comes from SQL under locks. No
change to the default disabled handler or a role's NOLOGIN setting is made here.

Mount /discussions, /discussion.js, /discussion.css and /api/discussions only
after approval. Existing organization list/get commands provide the view's
organization/team selector, with response metadata reduced to the fields needed
by this interface. Cookies remain the host-only Studio product-session cookie.
Strict Origin, request shape, JSON encoding, body/response limits, no-store,
plain DOM text and CSP protect the browser boundary.

External Account proof revocation and a PostgreSQL commit are separate services;
the final proof minimizes that interval but is not a distributed atomic commit.
Database membership/team revocation is ordered by the held organization lock.

## Executable isolated acceptance

Run node --test tests/studio-discussion.test.mjs for the API/validator/resource
contract. Run bash scripts/studio-discussion-postgres.sh in the prepared
disposable PostgreSQL 17 / Chromium environment for actual SQL and browser
acceptance.

The GitHub Actions job installs tooling before entering a synthetic container
with no external network, read-only source/root, no capabilities or privilege
escalation, bounded CPU/RAM/processes and private ephemeral storage. It requires
the exact fixture cluster identity and uses loopback TLS/SCRAM with ephemeral
random credentials. Chromium's sandbox override is confined to that disposable
synthetic container; it is not evidence of production customer-code isolation.

The database tests use three distinct Account identities and two organizations,
real separate SQL connections, current team and membership revocation, strict
read-only roles, one-use posts, edit races, final live-session rollback, thread
and search isolation, monotonic unread state, private reports/mutes, spam limits,
pagination (including 128 full-size report cases and worst-case JSON escaping), catalog drift, direct SQL denial and rollback. Artificial timestamp
changes model elapsed fixture time when testing pagination without sleeping;
the rate-limit rejection itself is tested before that reset.

The Chromium pages call the actual HTTP factory and the same restricted
PostgreSQL store. Account proof delivery is synthetic; discussion persistence
is not mocked. Acceptance covers lost-response retries, another author's
threaded reply/edit, XSS, report/mute/unread/deletion controls, three locales,
mobile/tablet/desktop reflow, keyboard focus and late-page response cleanup.
Read the immutable exact-head run before recording these checks as passed.

## Rollback, recovery and remaining gates

Disable and drain all discussion routes and the shared private runtime before
changing the runtime login. It is shared with organizations; coordinate that
operation with the private backend operator. NOLOGIN does not terminate existing
connections. Preserve the six tables, functions, RLS, identity linkage, message
revisions, idempotency fingerprints, report/mute state, read cursors and audit.
The test rehearses disabled endpoints, drained-pool/NOLOGIN denial and unchanged
record counts.

A real private restore must replay later membership and team removals, mute
changes, tombstones, resolved reports and product erasure suppression before
reopening any route. There is no destructive down migration. Actual retention
durations, legal holds, approved processor erasure, full message exports and
production backups remain separate policy/recovery work. This source implements
retention of evidence and controlled visibility, not an approved legal policy.
