# Private canonical Git bundle import

This optional source increment imports a local bundle into a **new personal private native Git repository**. It does not activate production, a database login, a public repository, DNS, a new runtime or a paid resource. Exact-head CI and independent review are required. The real customer recovery and operator release gates remain separate.

## User flow

Open /git-import, choose a local bundle, provide a repository name and inspect the file. The server validates the complete bundle using the existing constrained Linux/Git sandbox. The browser compares the returned digest with its own SHA-256 of the selected bytes. The preview shows supported original refs, digest, bundle size, object count and expanded size; it never returns file contents or source paths. The server also binds the candidate to its verified Account subject. Creation supplies expectedSubject only as an equality guard against the current verified actor; it never selects the owner. Switching accounts in another tab invalidates the old confirmation and clears the private candidate. The user must select and explicitly inspect the file again in the intended account.

Type exactly IMPORT PRIVATE followed by the repository name, then create the repository. The server repeats full validation and stores the **original bundle bytes** and every supported ref. Original object IDs, binary contents, author metadata, merge commits and history remain unchanged. No IndexedDB/text-snapshot conversion, Git reinitialization, silent branch rename, dropped ref or existing repository overwrite occurs.

The repository starts private with protected main and the existing native grants, review and quota contracts. Organization adoption uses the separate reviewed collaboration API. Public exposure requires its separate owner approval and release gates. Import never enables either transition.

Each creation has a UUID request ID bound to the actual Account actor, exact name, bundle digest, refs and verification counts. Concurrent identical requests create one repository, one initial native audit row and one immutable import receipt. A retry returns the same receipt without changing current Git, even after later pushes. A changed payload under the same request ID fails. The same request ID from a different Account subject cannot read another person's receipt.

The interface preserves the same request after an uncertain response and offers retry. Refreshing receipts also discovers a committed request whose response was lost. Page reload clears local file data and restores the actor's durable receipt history; it does not automatically upload or create another repository.

## Supported input and explicit rejection

The initial native storage contract supports a full SHA-1 Git bundle version2 containing refs/heads/main and up to16 supported lowercase ASCII branch refs. Branch names must satisfy the existing gitBranch policy, including the48-character branch bound, no traversal/dot/lock components, and no prefix collisions. HEAD, if present, must point to main.

Incremental bundles with prerequisites, version3/SHA-256 bundles, tag refs, unsupported branch names, missing main, duplicate refs, incompatible HEAD, invalid object references, truncated/corrupt packs and exceeded resource bounds fail explicitly. These inputs are not converted or partially imported. The existing create_repository function still accepts one ref only; import uses a separate fixed definer boundary.

A compatible bundle can be prepared using a current Git client with main checked out:

    git bundle create --version=2 private.bundle --all

If the source has tags, unsupported refs or a different HEAD, this command may produce an input outside the pilot contract. The importer reports that limitation; it does not instruct the client to silently remove history. Broader native tag/ref support is a separate lifecycle increment.

File extension and browser MIME are convenience hints. The security decision comes from binary envelope validation, full pack inspection and real Git object/connectivity verification.

## Offline compatibility check

Before uploading a bundle, run from a trusted Studio source checkout on the supported Linux Git host:

    node scripts/studio-git-bundle-preflight.mjs /path/to/private.bundle

This reads one bounded regular file and uses the same Git object validation as the private importer. No sign-in, external upload, checkout, stored receipt or repository creation occurs. It reports JSON with the exact source digest, sizes, original branch refs/OIDs, and categories outside the migration contract. Rejected bundles return a nonzero status and a bounded reason code; no paths or Git output are printed. Keep a receipt private if branch names or object IDs are sensitive. A compatible bundle is not evidence of account access, hosting capacity, or a successful upload. Compare its digest with the authenticated preview of the same bytes before confirming.

## Persistence and authorization

studio/native-git-import.sql creates one FORCE RLS table in a separate studio_git_import_private schema. The existing NOLOGIN studio_git_collab_owner owns the schema, receipt table and three fixed functions. No new role or runtime is introduced. Runtime/backend have no direct table or column privileges. Only the fixed command function is executable by studio_git_runtime.

The new receipt is immutable under UPDATE/DELETE and is bound by a composite foreign key to the actual native repository custodian and repository ID. It stores the original name, digest, refs, counts and timestamp. Neither scan contents, filenames, file bytes, email, authentication proof nor secrets are copied into the receipt.

The server uses the reviewed createNativeGitTransaction contract with actual Account subject, product session, recent MFA, verified TLS, bounded pool, catalog checks and live proof before and after each transaction. Identity never comes from the envelope. Before Git processing, the store verifies the live actor and catalog. Final creation verifies them again and commits repository bytes, existing native byte budgets, initial audit and receipt in one transaction. A failed final proof, stopped backend or expired permission rolls back all four.

The schema grants the unchanged reserve(uuid,bigint,integer) helper only to the existing NOLOGIN native collaboration owner, which already has internal native table permissions. Runtime and backend do not receive helper execution. The import catalog explicitly rejects helper access for both runtime and backend. Existing core owner policies, FORCE RLS, one-ref creation, protected branches and grant boundaries are unchanged.

An import receipt is historical evidence owned by its importing Account identity. If the repository is later adopted by an organization and that actor loses membership, they may still see their original receipt and replay that exact request. This returns only their old receipt; current private Git content, new refs, organization metadata and grants remain inaccessible. Replay never restores ownership or permission.

## Lock and capacity contract

Order:

1. Existing shared collaboration advisory gate87125904.
2. Import advisory gate87125910, shared for receipt listing and exclusive for creation/idempotency.
3. Existing native global byte/repository budget.
4. Existing native owner byte/repository budget.
5. New repository, initial audit and immutable receipt.

Existing native create/write operations do not wait on the import gate. The unchanged reservation helper acquires the collaboration gate before byte budgets, preventing the earlier budget/personal-policy inversion. No operation acquires the import gate after holding a native budget or repository row.

| Resource | Bound |
| --- | --- |
| Canonical bundle |4MiB, unchanged native limit |
| Objects |2,048;1MiB per object;16MiB expanded |
| Refs |16, including main |
| Request |4-byte metadata length, at most2,048 UTF-8 metadata bytes, then at most4MiB binary bundle |
| Private response |64KiB HTTP/browser,32KiB store projection |
| Repositories |Existing8 per physical owner and100 global |
| Native stored bundle bytes |Existing16MiB per owner and64MiB global |
| Import receipts |One per repository, therefore at most100 globally and8 per importer under the unchanged lifetime quota |
| Requests |Two active per factory |
| Trusted callbacks |Four outstanding, retained until actual settlement;3.5-second visible deadline |
| PostgreSQL pool |At most2 connections; connect≤5s/query≤6.5s, verified CA/TLS |
| Git |Existing two-operation sandbox,30-second whole-operation limit, fixed prlimit CPU/RAM/file/descriptor limits and process-group cleanup |
| Upload |5-second bounded binary reader; no compressed HTTP body |
| Overall operation/browser |60-second server allowance /65-second browser task, with epoch-safe stale-response suppression |

The quota covers original stored bundles; all other native/catalog/project/public budgets still need provider capacity and physical database headroom review before production. A logical source cap is not a claim of available provider capacity.

## API and composition

The optional Node/Linux factory is:

    createNativeGitImportBackend({
      enabled: false,
      isolated: false,
      pool,
      gateway,
      admit
    })

Use the existing bounded private native pool and verified Account gateway. Both enablement and containment require literal true. Mandatory trusted admission is scoped as native-import. The factory exposes fetch, stop, activeRequests and pendingHostWork. It does not mount itself in a public Worker or provision a Git process host.

Routes:

- GET /git-import
- GET /native-import.js and /native-import.css
- POST /api/native-import

The POST content type is exactly application/vnd.veyrost.git-import. The binary body is a big-endian32-bit metadata length, that many strictly decoded UTF-8 JSON bytes, then the unmodified bundle. Every metadata shape rejects additional fields:

- list: action only; no trailing bytes.
- inspect: action only; one full bundle.
- create: action,requestId,expectedSubject,name,digest,confirmation; one full bundle.

check is an internal server-only store operation and is rejected by HTTP envelope admission. The HTTP boundary requires the exact Studio origin, current private cookie session, no Authorization header, no cross-site request, no URL query and no content encoding. No web request can select a SQL function, actor, role, provider, URL, filesystem path or Git command. expectedSubject is only compared with the server actor and is never used as an ownership argument.

Client state uses memory only. There are no localStorage, sessionStorage, IndexedDB or external requests. DOM text rendering handles names/refs safely. File bytes and private receipts are cleared on pagehide and authentication failure. Inputs are locked while work is in progress; an uncertain submitted payload cannot silently change before retry. Streamed response limits and finite browser deadlines cancel rejected bodies and suppress stale delivery.

## Validation

The dedicated workflow uses only disposable synthetic data, a PostgreSQL17 container with loopback TLS/SCRAM, actual Git and Chromium, external network disabled, read-only source mount, CPU/RAM/PID limits and no production credentials. Coverage includes:

- Complete original bundle bytes, multiple refs, binary objects, original author identity and merge history; actual HTTPS native clone/fetch/push.
- Three Account subjects/two organizations; personal privacy, original one-ref-create denial, subsequent organization adoption/revocation and no replay-based access restoration. Actual browser A-inspection/B-cookie-switch denial requires fresh explicit B inspection before any B persistence.
- Duplicate concurrent request, changed-payload replay, actor-scoped UUIDs, lost HTTP response recovery and replay after a later native push.
- Final live-proof rollback, stop during a held final proof, immutable receipts and direct SQL/catalog drift denial.
- Corruption, truncation, unsupported tags/prerequisites/version3/refs, wrong digest, forged actor, revoked session and expired MFA.
- A genuine large binary bundle quota race between import and existing native creation, with one durable winner and atomic budget/audit/receipt accounting.
- Real TG/RU/EN upload/inspect/confirm/retry interface, literal XSS names, keyboard/mobile/axe, bounded/oversized response streams, actual65-second task deadline, page restoration, privacy clearing and real navigation into the existing /git-repositories UI.
- Stop/drain/NOLOGIN rollback preserving original bundles and immutable evidence.

Actual PASS evidence must name the immutable commit and workflow result. Source construction or an open PR alone is not acceptance.

## Rollback and recovery

Before production, include this receipt ledger and existing native bundles/audit/budgets in the approved private backup/restore inventory. A real customer restore is still required; synthetic acceptance does not substitute for it.

Rollback stops new import admissions, drains active work and retained callbacks, closes the private pools and disables the approved backend login when taking the entire native service down. It retains repositories, original bundle bytes, receipts and audit. It does not drop the schema, delete customer history or enable an owner-only fallback for adopted repositories. The extra helper grant is only to an existing NOLOGIN definer; it is not a new login or public entrypoint.

Any later receipt deletion, repository erasure or quota reclamation needs an approved retention/recovery process. No such real deletion is performed here.
