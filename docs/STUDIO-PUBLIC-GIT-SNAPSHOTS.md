# Explicit public canonical Git snapshots

This is an opt-in source implementation, with a dedicated isolated PostgreSQL/Git/browser acceptance workflow. It does not activate public access, a DNS name, a login, hosting, a paid resource, or a production runtime. Exact-head CI and independent review determine acceptance. Account recovery, release approval and a suitable private Linux runtime remain production prerequisites.

## Product behavior

A private canonical native repository can produce an explicitly approved, immutable public snapshot. Subsequent private commits, branches, permissions and repository names do not change that snapshot. Republishing requires another complete preflight, fresh Account MFA, current owner authority, exact Git/ACL/digest pins, a publication revision and typed consent. The first slice intentionally does not turn an actively changing private repository into a continuously public repository.

The publisher uses their own immutable Studio developer username, explicitly entered as the public namespace. Creating or publishing a private profile is separate. Withdrawing a profile does not withdraw independently approved Git publications; use this publication interface to withdraw every applicable URL. No organization namespace, private profile, Account UUID, Account email, security information, private repository name or organization metadata is copied to anonymous output. A scoped SQL helper verifies the actual publisher's existing profile username, preventing another person from claiming it. Reserved company and product names remain unavailable.

Only the actual personal repository owner or a current **organization owner** may publish or republish. Administrator, maintainer, reviewer and ordinary manage permissions alone cannot authorize irreversible public disclosure. The current role comes from database membership and native authority, never from a frontend field. Each command uses the actual verified Account actor, a live product session and MFA no older than five minutes. The final live proof remains inside the database transaction.

The publisher or a current repository manager can withdraw a particular publication. A former organization member retains the ability to withdraw their own historical publication, without gaining access to newer private repository data. Current managers can inspect and withdraw every publication for a repository. Up to four explicit publication URLs can refer to the same source; the interface lists them independently. Withdrawing one URL does not claim that another approved URL or a downloaded copy disappeared.

## Publication warnings and preflight

Typed consent is exactly:

    PUBLISH ALL HISTORY namespace/repository-name

The interface warns that every bundled object can be disclosed: all bundled branches, previous and deleted files, binary content, commit messages, author names and email addresses, including packed objects no longer reachable from a branch. Git metadata is part of the original Git history, not an Account metadata projection. Withdrawal cannot recall already downloaded copies.

The prerequisite inventory from PR218 reconstructs the bundle through the existing constrained native Git runner. It enumerates every unpacked object, not only current files. Literal screening checks configured high-confidence markers for private-key delimiters and several provider token families. It returns counts and categories, without matched values, paths or object IDs. Screening is supplementary and cannot prove the absence of arbitrary credentials or sensitive content. A configured candidate blocks publication; there is no browser override.

The server runs the scan again during publication and then SQL copies only the exact current stored bundle whose Git revision, authority revision and digest match the inspected source. An old preparation cannot publish a later private commit. An expired or revoked session, changed membership, failed final proof, stale revision, resource failure or candidate finding aborts the operation.

## Anonymous capabilities

With both release gates enabled, approved snapshots have:

- A public namespace page and literal paginated repository discovery.
- Original branches, bounded directory browsing, text and binary file handling.
- An inert README renderer using text DOM nodes; no embedded HTML, image, external link or script execution. Larger line counts fall back to plain source.
- Canonical commit history, file history, commit details, diffs and bounded literal content search.
- Raw attachment downloads checked against the selected blob ID, size, SHA-256 and canonical Git blob SHA-1 in the browser.
- Original Git bundle export checked against its pinned SHA-256.
- Anonymous read-only smart-HTTP clone/fetch on a separate cookie-free Git origin.
- Persisted private abuse reports with bounded text, idempotent submission, publisher/manager review and audit evidence.

Anonymous Git exposes only upload-pack. Receive-pack, cookies, browser Origin headers and Authorization headers are rejected. There is no anonymous write, SSH, LFS, arbitrary command, custom hook, executable repository configuration, external protocol or hosted customer HTML.

The public reader has a separate NOLOGIN role and separate backend login definition, with function-only access to the publication schema. It cannot read private Git, profiles, organizations or Account identity tables. Anonymous projections contain publication/snapshot IDs, publication revision, chosen namespace/slug/title, approved digest and publication time. Public Git refs and object IDs belong to that approved snapshot.

## Files and contracts

- studio/native-git-public-schema.sql: five FORCE RLS tables, immutable retained snapshots/audit, owner consent, private commands, anonymous projections/reporting and bounded cleanup.
- studio/native-git-public-store.mjs: TLS/catalog validation, separate constrained pools, fixed SQL entrypoints, exact request and response shapes, deadlines and live-session transactions.
- studio/native-git-public-service.mjs: scan/publish coordinator, pre/post-withdrawal read validation, verified attachments and anonymous Git protocol.
- studio/native-git-public-app.mjs: separate private and anonymous gates, exact routes, same-origin JSON actions, mandatory trusted admission and no-store responses.
- studio/native-git-public-client.mjs: real TG/RU/EN interfaces, no browser storage, page lifetime guards and private-view clearing.
- The dedicated script, browser fixture, unit tests and workflow use only synthetic data in a disposable PostgreSQL 17 container with external networking disabled.

The optional factory is:

    createStudioPublicGitBackend({
      enabled, publicEnabled, nativePool, readerPool, gateway,
      admit, gitAdmit, gitOrigin, isolatedGit
    })

Both flags default false. Supply the reviewed private native pool and a different TLS pool for studio_git_public_reader_backend; each has at most two connections, bounded connection/query timeouts, verified CA and channel binding where supported. No web request supplies a pool, verifier, actor, secret or SQL.

Private routes:

- /git-publication, /git-publication.js, /git-publication.css
- POST /api/git-publication: list, status, prepare, publish, withdraw, reports, reportReviewed

Public routes, separately gated:

- /public-repositories, /public-repositories/:namespace/:slug
- /public-git.js, /public-git.css
- GET /api/public-git?query=&after=
- GET /api/public-git/:namespace/:slug
- POST .../workspace, GET .../bundle, POST .../report

Git origin only:

- GET /public/:namespace/:slug.git/info/refs?service=git-upload-pack
- POST /public/:namespace/:slug.git/git-upload-pack

The factory is a source composition contract. The deployment host must route these paths explicitly and provide a real trusted admission implementation. No DNS or public ingress is provisioned by these files.

## Limits and ordering

| Resource | Pilot bound |
| --- | --- |
| Namespaces | 16 global; one immutable username per publisher |
| Publication URLs | 32 global, 8 per publisher, 4 per source repository |
| Retained snapshots | 64 global, 8 per publication; withdrawn bytes still count |
| Retained bundle bytes | 16 MiB global; 4 MiB per canonical bundle |
| Object inventory | 2,048 objects, 1 MiB/object, 16 MiB expanded |
| Native subprocess | Existing two-operation admission, 30-second operation deadline, fixed Git arguments, process-group cleanup, 512 MiB address-space / CPU / file ceilings |
| Private mutation | 10 ordinary events per publisher/hour |
| Revision and audit | 64 ordinary revisions plus withdrawal revision65; 2,048 ordinary events plus 32 reserved withdrawal events |
| Abuse reports | 512 global, 16 per publication, 512 characters/message |
| HTTP/database | Two active requests per application/service, six retained host-callback slots, bounded JSON/body/response budgets, two connections per pool |
| Anonymous Git request | 128 KiB upload-pack negotiation, no pack upload |

The lock order is shared collaboration boundary, current organization authority, publication boundary, then source/publication row locks. Collaboration mutations take the existing exclusive collaboration boundary. Anonymous reads take a shared publication boundary through their SQL transaction; publication/report/withdrawal writes take it exclusively. Git and web content are rechecked against the same active publication/snapshot/revision/digest immediately before releasing their response. A withdrawal that completes during Git processing suppresses that in-flight response. Completed earlier downloads cannot be recalled.

All public responses are private, no-store, nosniff, no-referrer, and pilot noindex, nofollow. The backend does not create a search index, CDN cache or user-content execution origin. The UI writes no localStorage, sessionStorage or IndexedDB. Pagehide invalidates pending reads and downloads. Browser tasks have a sixty-second deadline, captured controllers and epochs, at most two retained tasks and four outstanding fetch promises. Incremental response readers stop at 524,288 JSON bytes or the selected file/download ceiling (at most 4 MiB), reject malformed UTF-8 and length mismatches, and cancel streams without waiting on an untrusted cancellation promise.

## Migration, recovery and rollback

Apply the opt-in schema only to the reviewed dedicated PostgreSQL 17 Studio database after native storage/review/lifecycle, collaboration, native collaboration and profiles. The script refuses an Account/Supabase auth schema, uses bounded lock/statement timeouts, and leaves all new roles NOLOGIN. It grants no additional privilege to anonymous users outside the publication schema and does not change the existing owner-only or collaborative native policies.

Before any production activation, approved recovery evidence and rollback rehearsal must cover the five new tables and their identity/profile/native foreign keys. Snapshot bundles, public URLs, report retention and audit records belong in the product-specific privacy inventory. This source does not approve a retention policy or delete customer data.

Rollback sequence:

1. Disable public routes and new publication admissions. Stop and drain the old factory, using its activeRequests and pendingHostWork counters and the host's HTTP connection tracking.
2. Keep an explicitly private cleanup instance with enabled=true and publicEnabled=false on the existing verified native pool. Withdraw applicable publications through its authorized API while private Account access is still available. The fixture verifies that this disabled public gate still permits a former publisher's withdrawal. Then stop and drain the cleanup instance.
3. Close the reader/native pools and set the relevant backend login roles NOLOGIN; do not enable legacy owner-only fallback for adopted repositories.
4. Preserve all five tables, immutable bundles, namespaces, reports and audit evidence. Do not drop or rewrite rows as a rollback shortcut.
5. Restore or reopen only after exact reviewed-source migration, catalog/TLS checks, current owner/session proofs, approved public exposure and release review.

The isolated fixture exercises pool shutdown, NOLOGIN and preservation. It is not a production restore of customer data.

## Acceptance evidence boundaries

The dedicated workflow runs actual Node/Git cases, real PostgreSQL 17 with TLS and SCRAM, and Chromium against the real API/SQL adapters. Cases include three identities/two organizations, administrator publication denial, namespace collision, private metadata absence, actual clone/fetch/binary/history/OIDs, private-push isolation, explicit republish, historical candidate rejection, revoked membership/session, former-publisher withdrawal, report replay/capacity, function-only grants, grant drift, final-proof rollback, one-winner CAS, public-read/withdrawal lock ordering, in-flight suppression, genuine large Git quota races, reserved withdrawal, TG/RU/EN, accessibility, responsive layout, inert README, verified downloads, pagehide and rollback.

Do not equate a created branch or PR with passing acceptance. Refer to the exact-head workflow results and independent review. Source implementation and isolated acceptance do not constitute live production availability.
