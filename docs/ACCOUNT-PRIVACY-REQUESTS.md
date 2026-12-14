# Account private privacy requests

This is a source candidate for the isolated Account service. It does not activate
Account, deploy a Worker, erase a real record, approve a retention policy, or
complete a full data export. Production Auth remains explicitly denied.

## User-facing behavior

The existing three-field profile download remains available and accurately
scoped. When the separate candidate flag is enabled, Personal data also provides
a private export or erasure request, request history, cancellation while pending,
and a downloadable request receipt. English, Russian and Tajik controls use the
same API. No email or external notification is sent.

The receipt contains request metadata and an inventory checklist. It contains no
product data or credentials. Export requests may select Account, Studio, orders
or processors; erasure requests always include all four review categories.
The checklist identifies possible categories, not proof that the subject owns
data in every product. Current product/processor inventory, aliases, shared
ownership, legal holds and actual backup coverage still need private review.

Every newly accepted request has status **pending_review**. Cancellation changes
it to **cancelled** without deleting the request or audit. There is no public
operator status endpoint, processing job, completion transition or erasure
adapter in this service. A request is never authority to run the separate
operator erasure gates.

## Identity, session and sensitive-action boundary

The browser sends only the explicit operation fields to
POST /api/session/privacy. It cannot supply a subject, tenant, role, execution
status, callback, retention period or arbitrary product. The Worker requires
the canonical Account Origin, JSON with the existing 8 KiB body/deadline limit,
a single valid host-only HttpOnly cookie and a live first-party Auth identity.

The operation executes in the AccountPilotSession serialized queue shared by
refresh and logout. It reloads that object's current session and validates the
same stored access token at Auth /user. The separate privacy lease checks exact
subject, confirmed identity, non-anonymous/non-deleted status, issuer,
authenticated audience, direct-session identifier and absence of client_id.
A provider outage refuses the operation.

Create, cancel and receipt download additionally require an original login
within five minutes, verified enrolled TOTP, AAL2 and a TOTP AMR timestamp within
five minutes. Token rotation does not reset login time. A user without TOTP must
enroll and sign in normally; this is not a lost-factor recovery route.
There is no additional per-action TOTP challenge or refresh-token rotation.

The ledger receives only a subject-bound authorization deadline and verification
timestamps. It receives no Auth token, email, password, factor secret or cookie.
Its transaction rechecks the deadline after all asynchronous hashing. The
deadline is at most ten seconds and never exceeds the session, login, MFA or
access-token expiration. Logout is serialized with the full admitted operation;
later operations cannot reuse its old snapshot. The private transport has the
same deadline and a 128 KiB response cap. Any ambiguous dispatch/read failure, including an early rejected fetch, a 5xx,
malformed response or hanging response, releases the session queue only after
its write lease expires. Abort is advisory; late SQL must not mutate after logout.
An ambiguous timeout keeps idempotent retry evidence instead of claiming success.

A remote provider revocation occurring just after its successful live response
cannot be made atomic with a separate SQLite transaction. The short deadline,
fresh live check and local serialization bound that interval; this document
does not claim a distributed transaction with Auth.

## Separate durable storage and schema

AccountPrivacyLedger is a separate SQLite Durable Object class and
ACCOUNT_PRIVACY binding. It is addressed from the verified subject, then binds
its owner immutably in privacy_ledger_meta. It never uses the session object's
short expiry alarm, directory, /delete or deleteAll lifecycle.

The account-privacy-v1 class migration is additive. On first access the class
atomically creates:

- privacy_ledger_meta: schema version 1 and immutable subject binding.
- privacy_requests: server UUID, kind, canonical product set, status, timestamps,
  revision, hashed idempotency/payload bindings and verification times.
- privacy_events: created, cancelled and first receipt_issued audit records.

A partial unique index permits one pending request per kind and owner.
Database constraints admit only pending_review revision 1 or cancelled revision
2. Triggers reject immutable-field changes, owner changes, request deletion and
audit modification/deletion. Cancellation is an atomic compare-and-set; repeated
cancellation of its original revision is idempotent.

A browser-generated UUID is hashed with the verified owner for idempotency.
The raw key is not stored. A repeated key with different normalized contents
returns 409; the same key after cancellation returns the cancelled record and
cannot silently reopen it. The browser holds retry state only in memory.

There is no Supabase public relation, browser RPC, service-role grant or new
production database role. SQLite is the actual persistence engine, not a
simulated PostgreSQL RLS claim. The private Durable Object binding and immutable
subject check are its tenant authorization boundary.

## Resource limits and errors

The namespace retains at most 100 requests per owner, with at most three
new requests in a rolling day and one pending request of each kind. A separate
IP counter permits twelve privacy API attempts per minute without consuming the
login budget. Each request has at most three audit events. History is bounded to
100 entries; there is no unbounded search or arbitrary content body.

Cancellation, history and receipt access do not consume the new-request quota.
Capacity errors do not remove evidence or enable automatic deletion. A reviewed
retention process must resolve a full ledger before further submissions.
The retention proposal remains unapproved; the candidate does not invent an
effective legal duration.

Invalid inputs return 400, unauthenticated/changed sessions 401, missing assurance
403, another pending request or conflicting retry 409, and limits 429. Missing
or failed storage/provider responses never report acceptance. Unknown owners'
request IDs return 404 from their own isolated ledger. Responses are private,
no-store, noindex and non-embeddable. The UI uses textContent, no browser token
storage, and revokes generated receipt URLs on page exit and after download.
A separate privacy epoch discards late list/receipt responses after pagehide;
restoring the page requires a new verified action to load its cleared history.
A receipt_issued event records a server response, not proof of a browser save.

## Reproduction and release gates

Run the full required exact-head workflows. Focused code tests are:

    node --test tests/account-privacy-requests.test.mjs

These use actual Node SQLite for persistence, SQL constraints and transactions,
plus controlled Auth/session boundary regressions. The Account Auth workflow
also builds its exact candidate bundle and runs:

    NODE_PATH=/path/to/isolated/dependencies node scripts/account-privacy-runtime.mjs /path/to/account-release

The runtime script uses actual workerd and SQLite with three synthetic identities.
It exercises persistence across a runtime restart and feature rollback, and
Chromium operates the actual bundled UI through that Worker. All Auth/browser
network calls are intercepted; no real credentials or customer records are used.
This rehearsal is separate from the workflow's real disposable Supabase Auth
acceptance. Require actual passing logs and independent review, not this
description, before merging.

The candidate bundler includes the new module only in the current candidate;
historical fallback and rollback files remain pinned and self-contained.
The public artifact still contains only its original five allowlisted files.
Never serve Worker sources or the SQLite namespace through ASSETS.

Before any live activation, require private recovery and suppression evidence,
approved retention/hold rules for privacy evidence, processor inventory, private
operator access, reviewed quota headroom, deployed Auth/SSO/Edge gates and release
approval. The source example sets ACCOUNT_TEST_PRIVACY=false. No deployment or
real erasure is authorized by a submitted request.

## Rollback and recovery

For this increment's isolated rollback, set ACCOUNT_TEST_PRIVACY=false while
retaining the AccountPrivacyLedger export, binding and existing SQLite class
migration. The API returns 404 and the UI hides controls. Preserve the namespace;
do not issue a deleted_classes migration or erase its objects. Re-enable only
the reviewed candidate and verify the same requests and audit remain intact.

The executable workerd test performs this disable/restart/enable cycle against
the same persisted SQLite directory. Session logout and a new login do not
remove case history. Historical Account fallback may use a fresh session
namespace, but it must never be treated as authorization to discard this
separate privacy evidence.

Production backup/export/import of this new store is a separate private recovery
requirement. No hosted backup guarantees are claimed. The operator cases,
processor evidence and erased-record suppression inventory remain independent
and must be reconciled before any restore publication.
