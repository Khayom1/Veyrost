# Studio private activity inbox candidate

Status: opt-in source implementation. The dedicated workflow supplies isolated PostgreSQL/Chromium evidence only after it passes on the exact reviewed commit. This document does not activate a runtime, a route, a database login, delivery, or production. No provider or paid service is provisioned.

## Product contract

The private `/inbox` page lists activity from a selected current organization. It reads existing source records in place:

- Nondeleted discussion posts and replies by other members: current channel name, event time, source position, and message identifier. No message body is copied or returned.
- Project/issue creation, settings, labels, milestones, issue edits and comment events by other members: current project/issue title, event kind, revision, time and target identifier. No description, issue body or comment body is copied or returned.

Titles are current metadata, not historical snapshots. A removed post no longer appears; older read evidence remains. Edited post bodies do not create activity events in this slice. Own activity is excluded. The inbox does not deliver assignments, mentions, direct messages, mail, browser push or realtime notifications. Refresh is manual; no hidden polling or background delivery runs.

Search is a literal, bounded query over currently accessible titles and channel names. Type and unread filters apply before the 20-item keyset page. Cursor timestamps preserve all six PostgreSQL microsecond digits; ties include kind, source UUID and position. New activity above a cursor is obtained by refreshing. The unread total counts all currently accessible, unmuted source activity, independent of the text/type filters. Pages never return private message bodies, actor profiles, other actors' Account subject IDs or email. The viewer's own verified subject is private protocol metadata needed for account-switch protection.

`Open Discussions` and `Open Projects` lead to their general modules. They do not claim to select a specific channel, issue or organization. The browser has no unimplemented item-opening button.

## Authority and concurrency

`createStudioInboxBackend({enabled:true,pool,gateway,admit,origin})` owns only `/inbox`, `/inbox.js`, `/inbox.css`, `/api/inbox`. Only the literal boolean `enabled:true` activates the factory; every other value returns503. It has no fallback router, public endpoint or self-registration. The reviewed composition must explicitly mount these paths later. Use the bounded existing **collaborationPool**, never an owner, identity-writer or native Git pool. Both gateway functions are mandatory: `verifyBrowserSession(cookie)` and **`verifyLiveSession(connection, identity)`**, with the current `studio_repo.owner_id` GUC binding on that same connection. Trusted host admission is mandatory. A bearer header, wrong origin, cross-site request, oversized/encoded body, stale MFA, expired/revoked session or provider ambiguity fails closed.

Each SQL command obtains `studio_collab_private.actor()`, requires active current membership, and filters sources inside PostgreSQL. Private-team content follows the existing discussion contract: organization owners/administrators have documented moderation access; every other role needs a current membership in the existing team. A deleted team does not declassify its retained channel. Author hiding uses the viewer's current active discussion mute list and applies to both discussion and project event authors before rows, search, counts and mark validation. It is a personal hide setting, not a promise to prevent another member reading shared historical content.

All inbox commands take the collaboration shared advisory lock **87125904,1 first**. Source commands then take discussion shared **87125906,1**, organization SHARE, project shared **87125905,1**, and finally inbox shared/exclusive **87125916,1**. Existing collaboration writers take collaboration exclusive then organization UPDATE; discussion writers take discussion exclusive then organization SHARE; project writers take organization SHARE then project exclusive. Inbox does not upgrade an organization lock or request a preceding exclusive lock. These locks remain held through the final live-session verification and transaction commit. The dedicated real PostgreSQL test holds that final proof and independently races membership removal, author hiding, a project event and an inbox watermark, using the unchanged two-connection role limit. It verifies the blocked lock and completion ordering rather than treating a timeout as success. Subsequent revoked requests fail.

External session revocation can happen immediately after the final provider proof; no database transaction can atomically lock a remote provider. The private gateway's current-session contract and bounded final check remain required. The candidate does not claim zero provider-to-database revocation latency.

## Private read persistence and evidence

`studio_inbox_private.read_state` stores one monotonic watermark for `(subject, kind, source)`, linked to the retained organization membership and real source. `first_reads` stores the immutable first acknowledgement. Both tables FORCE RLS under `studio_collab_owner` (NOLOGIN/NOBYPASSRLS), with no direct runtime table or helper grants. Only the guarded definer command is callable. Ownership, FORCE RLS, policies, extra role memberships, source-table grants and executable helpers are checked before every operation.

`mark` requires a valid currently visible source event and a strict `expectedSubject`. The latter is only compared with the independently verified current actor; it never chooses an owner. A stale A-page with a B-cookie receives a conflict before any B write. Marks advance to the maximum seen position, are idempotent for older/repeated requests, and never decrease. The UI explicitly says **Mark this and earlier source activity read**. Reading an inbox item and opening the discussion module are distinct read states; this candidate does not silently alter discussion message-view cursors.

The evidence is an immutable first receipt plus the latest watermark, revision and update time. It is **not** a complete per-read audit history. There is no deletion, automatic retention policy, operator override, export, legal-hold bypass or customer-data erasure route. Removal from an organization prevents further inbox access while retained private state remains.

## Resource limits

| Boundary | Limit |
|---|---|
| Request JSON / URL |2048 bytes /2048 characters|
| Search |80 characters; literal matching|
| Returned page |20 metadata items plus a cursor; 64 KiB hard response limit|
| Source histories |Existing bounded discussion sequences (128/channel) and project revisions (4096/project)|
| Read state |384 retained sources/subject; 32768 global rows, with one first receipt each|
| At capacity |New receipts denied; authorized existing watermarks and idempotent reads still work|
| Private pool / store admission |At most 2 connections; at most 2 in-flight store commands|
| Shared factory admission |2 active API requests;4 retained host-work slots across admission, browser proof, pool connect and live proof|
| Pool connect / query deadline |At most 5s /6.5s; TLS certificate verification required|
| SQL statement / lock deadline |5s /2s|
| Provider proof / HTTP store deadline |3.5s per proof /8s store window|

Database source quotas are unchanged. No quota is inferred from a provider's paid plan. A failed or timed-out store destroys its connection; a late provider callback cannot reuse it. Timeouts do not cancel a provider or host Promise: its shared slot remains charged until it actually settles. New work is rejected once the four retained slots are occupied. The factory exposes `activeRequests`, `pendingHostWork` and `activeStoreCommands`; its `stop()` is one-way, refuses new admissions and reaches every admitted store's final allowed check. A stopped operation rolls back rather than completing a new mark. A genuinely hung dependency keeps its drain counter nonzero; the host must not report a false successful drain. Thrown codes are read only from own string data properties, never getters or prototype keys. Client streams are bounded to 64 KiB with an 8s deadline. Browser state stays in memory, never localStorage/sessionStorage. Pagehide invalidates the request epoch and clears rows, identity, organization and search; a delayed successful response cannot refill them. BFCache restore obtains a fresh identity before explicit organization selection.

## Validation

Run `node --test tests/studio-inbox.test.mjs`, then the dedicated `Studio private activity inbox` workflow. The actual fixture uses PostgreSQL 17, loopback TLS/SCRAM, a generated local password, three independent Account-shaped sessions, two organizations and real persisted source commands. Browser admission identities are synthetic; all source, membership, read-state and authorization queries use actual PostgreSQL. No live user, customer export or owner backup enters CI.

The workflow runs inside a read-only, nonroot, network-none container with dropped capabilities, no-new-privileges, CPU/RAM/PID/tmpfs limits. It covers cross-organization and private-team denial; revoked membership/session; current mute filters; tombstones; immutable receipts; concurrent/read-replay behavior; stale-cookie account switching; final proof rollback; source-lock ordering and deadlock negatives; direct-table/helper/column-grant/FORCE-RLS drift; retained provider/host timeout slots and late continuation; one-way stop with real final-proof rollback and drain counters; exact microsecond pagination; escaped titles; actual 32768-row capacity and preserved controls; browser XSS prevention, held-response pagehide/BFCache, TG/RU/EN, four viewport widths, axe and keyboard controls.

Capacity is seeded as synthetic retained metadata in the isolated database to reach the actual global boundary without issuing thousands of product commands. The fixture retains the existing organization/member/channel quota bounds, role connection limit and runtime grant checks. It does not change production or silently relax service guards.

## Migration, release and rollback

1. Confirm the approved private PostgreSQL 17 runtime, recovery evidence, source parity, account gateway and release approval. Keep routes and the backend login disabled during preparation.
2. Apply existing collaboration, project and discussion migrations first, then `studio/inbox-schema.sql` with the authorized migration role. This is a one-time transaction, not an idempotent schema reset. Verify two new FORCE-RLS tables and NOLOGIN owner/runtime roles. No migration is applied automatically by importing the factory.
3. Mount only the four declared paths in the reviewed private Node host using the existing bounded collaborationPool, actual gateway and quota admission. Preserve exact-head unit, real PostgreSQL, Chromium, security and independent review gates. Synthetic acceptance is not release approval.
4. For a module rollback, call this factory's `stop()`, unmount/disable these four routes and wait for all three counters (`activeRequests`, `pendingHostWork`, `activeStoreCommands`) to reach zero before closing the module's host resources or restarting the previously reviewed package. A callback that never settles requires the approved host/process shutdown path; stop does not magically cancel it. Retain both inbox tables and every source table. Do not drop data, remove immutable receipts or rewind a watermark. Other authorized modules can continue using their existing pool.
5. If the entire collaboration backend is being withdrawn, stop/drain its process and pool before setting `studio_collab_runtime_backend NOLOGIN`; do not terminate unrelated services merely to disable the inbox. The isolated test proves this whole-backend rollback rejects new connections and retains records. Re-enable only under the original private-runtime/release gate.

No production deployment, DNS edit, secret provisioning, provider delivery, subscription or additional charge is part of this increment.
