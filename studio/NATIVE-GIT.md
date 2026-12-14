# Canonical private Git repositories

This is an opt-in source implementation. It does not enable a production route,
database login, provider binding or hosting service. Both HTTP factories return
503 unless explicitly enabled. Production requires the existing private
backup/restore, security, quota, provider, rollback and owner release gates.

## Implemented behavior

The dedicated Node service accepts ordinary Git smart HTTPS clone, fetch and
single-branch push. Accepted commits, merge parents, authors, signatures and
binary blobs retain their original Git object IDs. Each accepted revision is
stored as a complete SHA-1 Git bundle in PostgreSQL. A new process reconstructs
the same objects from the stored bundle; a broker restart invalidates grants.

This is a separate native Git repository namespace. Existing UUID snapshot
repositories and the review remote helper are unchanged. There is no automatic
migration, silent history conversion or simultaneous browser snapshot writer.

Owners can create, list, search, rename, archive and export private Git repositories at
`/git-repositories`, select a branch and issue/revoke temporary credentials. The page supports
Tajik, Russian and English. Passwords expire, disappear after authentication
denial and are cleared when leaving the page. Responses from a previous page
lifetime cannot restore private panels or credentials.

The private [canonical web workspace](../docs/GIT-WORKSPACE.md) adds original file/tree browsing, safe README preview, binary download, commit/file history and literal content search. It is read-only and shares the same live owner/session and native resource boundaries.

Only repository owners have access. The backend stores real Git history and
persisted pull requests for protected `main`. This increment does not implement
public access, shared membership, independent reviewer requirements, tags, ref
deletion, force push, Git LFS or SSH. `main` is initialized with a README and
cannot be pushed directly. A push may create another branch from main or fast-forward an existing
branch, including a merge commit. One HTTP push contains exactly one ref update.
Do not describe this bounded increment as the entire Studio Git platform.

## Private server integration

1. Review and apply `native-git-storage.sql` only to the dedicated Studio
   PostgreSQL 17 database after identity enrollment exists. Then review and apply
   `native-git-review.sql`, which adds the fifth FORCE RLS table and the explicit
   protected-main review functions. Apply `native-git-lifecycle.sql` next for
   archive guards, metadata mutation and audit columns. The adapter rejects an
   incomplete catalog, disabled archive triggers and missing RLS protection.
   It creates a separate schema and roles. The backend role is initially `NOLOGIN`; the files contain
   no password. Existing identity and snapshot schemas are not changed.
2. Privately provision `studio_git_runtime_backend` with a distinct credential
   and a small TLS/SCRAM pool. Do not use the database owner, a pooler that loses
   session settings, HTTP-supplied SQL, a customer DSN or an identity-writer pool.
   The native adapter checks the login/active role, TLS, table RLS, membership and
   direct mutation privileges on each transaction.
3. Construct `createNativeGitStore({pool, verifyLiveSession})`. Reuse the existing
   Studio gateway's live Account proof verifier. Every operation verifies the
   session before accessing data and again before commit. Reads and writes
   require an unrevoked AAL2 session with MFA within five minutes.
4. Construct one `createNativeGitGrants({store})` broker. Run
   `createNativeGitService({enabled:true, isolated:true, origin, store, broker,
   admit})` in a dedicated patched Linux Node/Git process. The Git origin must
   differ from Account, Studio and the corporate domain. The `admit` function
   must enforce trusted ingress limits. Do not expose broker methods or SQL over
   the public Git host.
5. Mount `createNativeGitApp({enabled:true, origin, store, broker,
   verifyBrowserSession, admit})` only behind the Studio gateway. Its HTML/script
   routes contain no private data; `/api/native-git` requires the exact Studio
   origin, a verified host-only cookie session and admission. A private service
   binding must reach the same broker/store as the Git service. A second
   independent in-memory broker will not share credentials.

The factories are deliberately not imported by the current serving Workers.
No free production Node/Git execution host is established by this change. Do
not activate a paid runner or weaken process isolation to expose these routes.
No per-request credential, authorization header, body, bundle or customer source
logging is allowed. Never copy a Git password into the remote URL or git config.

## Client operation after separately approved activation

From the authenticated Studio page, obtain a read password and clone the shown
URL using username `studio`. Disable persistent credential helpers for this
temporary credential:

```bash
git -c credential.helper= clone HTTPS_CLONE_URL
cd REPOSITORY_DIRECTORY
git switch -c work
```

Commit the intended files, select `work` on the Studio page and obtain the
single-push password. Use the ordinary Git command with interactive credentials:

```bash
git -c credential.helper= push origin HEAD:refs/heads/work
```

The write grant expires after at most two minutes and binds the owner, session,
repository, branch and expected repository revision. It is consumed once before
native processing. Obtain a new grant after reviewing the repository if a push
fails. Read credentials cannot write. A revoke cancels both outstanding and
in-progress grants before the database commit. If a connection is lost near
commit, read the current ref before retrying; no response can undo an already
committed database transaction.

## Owner review and protected-main merge

After pushing a source branch, open **Pull requests** on the repository page.
Create a request against `main`, inspect the complete bounded comparison, and
approve those exact source and target object IDs. The same live MFA session can
merge the approval for up to five minutes, ending earlier if that session or
its recent MFA expires. This is an owner's explicit review and
confirmation; it is not an approval from an independent collaborator.

Each request persists its title, number, source ref, source/target IDs and state
in PostgreSQL. Comparison includes the result of the actual clean merge against
the pinned target, so unrelated files already on `main` are not shown as deleted.
Text is rendered literally. Binary changes use Git's binary summary; inspect
binary contents with the Git client before approval. Invalid UTF-8 or output
above 128 KiB is not silently replaced or truncated. Split large changes before
opening a browser review.

Approval cannot be submitted for different IDs. Changing either ref invalidates
the existing request, including an approved one. Close it and open a new review.
A revoked session, expired MFA, another session or a consumed approval cannot
merge. The first merge wins concurrent requests; a stale attempt does not change
refs or consume its review. A fast-forward retains the exact source commit ID.
A clean divergent merge creates a native commit with the target and source as
its two parents, attributed to the Studio merge service. All submitted commits
remain unchanged.

Conflicting changes return a conflict without altering the stored bundle, refs,
review state or quotas. Merge current `main` into the source branch with a Git
client, resolve conflicts there, push the source update, and open a new review.
There is no automatic conflict resolution or public direct push to `main`.

The approved inputs are checked again while locking the repository and review.
Bundle replacement, quota adjustment, revision audit and review consumption
commit atomically only after the final live-session check. A lost response after
commit requires refreshing the current refs and review state before a retry.

## Repository names, search and reversible archive

Names are persisted metadata, limited to 60 characters. Renaming keeps the same
repository UUID, clone URL, Git object IDs, refs and bundle bytes. Search runs
only over the current owner's bounded repository list; it compares literal,
Unicode-normalized case-insensitive names. SQL wildcard and regular-expression
characters have no special meaning. Archived repositories remain searchable.

Archiving preserves clone/fetch and comparison access while blocking pushes,
renames and review mutations. It clears all outstanding owner approvals and
revokes temporary Git passwords, including in-flight writes before their final
database check. A freshly issued read password can fetch an archived repository.
Unarchiving restores write eligibility; it does not restore a prior approval or
password. The owner must obtain new credentials and explicitly approve a review
again. Archiving is reversible and does not delete repository data.

Rename, archive and unarchive require the same live, recent-MFA owner session as
Git operations. Each action locks the repository and compares the displayed
revision. Concurrent edits have one winner; stale edits require a refresh. The
name/archive state, new revision, approval invalidation and audit entry commit
in one transaction after the final session check. SQL triggers also enforce
archived read-only behavior independently of the HTTP checks. Metadata edits
use the existing bounded revision budget without changing stored bundle quota.
Repeating an unchanged name or archive state does not consume a revision.

## Offline Git bundle export

**Download Git bundle** exports the original complete native bundle at the
displayed repository revision. The same owner and recent MFA checks apply to an
archived repository. A second live database read immediately before the response
rejects revocation or a changed revision. The service returns at most 4 MiB with
private/no-store headers, a fixed UUID/revision filename and SHA-256 checksum.
The browser bounds its read, verifies the exact length/revision/checksum, and
creates a download only after all checks succeed. Leaving the page cancels the
export and prevents a late response from creating a download.

The file contains complete reachable Git objects and all stored branches, with
their original object IDs, binary files and merge parents. It is not an export
of Studio names, permissions, owner identity, settings, reviews, approval state
or audit rows. Store the downloaded source privately. A file the owner has
already downloaded cannot be recalled by later session revocation.

Use ordinary Git without any server connection to reconstruct it:

```bash
git clone --branch main -- VEYROST_BUNDLE_FILE repository
git -C repository fsck --strict
```

The file's SHA-256 should match the checksum shown after download. This checks
copy integrity; it is not a separate signature or replacement for the full
private database recovery procedure. Export does not mutate the repository,
spend a Git revision or change database quota. The existing snapshot namespace's
fast-import export remains separate and unchanged.

## Persistence and resource contract

| Boundary | Enforced limit |
| --- | --- |
| Stored bundle / incoming PACK | 4 MiB |
| HTTP receive input including commands | 4 MiB + 8 KiB |
| Upload negotiation input | 128 KiB |
| Single expanded object | 1 MiB |
| Total expanded object contents | 16 MiB |
| Cumulative inflated delta instructions and ordinary objects | 16 MiB per pack |
| Objects / branch refs | 2,048 / 16 |
| Accepted Git or metadata revisions per repository | 128 |
| Pull requests per repository, including closed/merged requests | 64 |
| Complete textual comparison | 128 KiB |
| Per-owner repositories / active bundle bytes | 8 / 16 MiB |
| Global pilot repositories / active bundle bytes | 100 / 64 MiB |
| Native operations across Git and control API in one Node process | 2 concurrently |
| HTTP body deadline / chunk count | 5 seconds / 8,192 chunks |
| Native operation / subprocess deadlines | 30 seconds total / 10 seconds each |
| Native subprocess address space / CPU / individual file | 512 MiB / 8 seconds / 32 MiB |
| Captured native output | 8 MiB |

Logical SQL quotas are protective pilot limits, not provider billing meters.
Confirm real database storage, compute and egress headroom before activation.
The operator must still isolate the native process and temporary disk from
Account, customer jobs and other services. User code is never checked out or
executed; hooks, prompts, user Git config and external Git protocols are disabled.
Subprocess timeouts kill the private process group, including Git's pack helpers.

The pack gate verifies the checksum and object-count header, bounds each
inflation and delta result, and caps cumulative inflation before invoking Git.
Native Git performs object/connectivity validation. A candidate is prepared in
private temporary storage. Strict fsck, the branch manifest and ancestry must
pass. PostgreSQL then reserves quota and compares the old revision/ref under a
lock. Only a committed transaction releases the successful receive-pack response.
Rejected writes preserve both refs and quotas. The audit table stores revision,
bundle digest and ref manifests, with operation/name/archive values for metadata
edits; the current full bundle retains reachable Git
history. It is not a backup of every historical server ref state.

## Executable isolated acceptance

```bash
node --test tests/studio-native-git.test.mjs tests/studio-native-git-review.test.mjs tests/studio-native-git-lifecycle.test.mjs tests/studio-native-git-bundle-export.test.mjs
bash scripts/studio-native-git-postgres.sh
node scripts/studio-native-git-browser.mjs
```

The PostgreSQL command needs PostgreSQL 17 binaries, OpenSSL, Python and
`pg@8.23.1`; it creates a fresh TLS/SCRAM loopback cluster and destroys only that
fixture on exit. The browser command uses Playwright with fully intercepted
synthetic routes. `STUDIO_PG_BINDIR` and `STUDIO_PG_SHAREDIR` can identify an
installed runtime; `STUDIO_CHROMIUM_PATH` can identify a local Chromium executable.

The dedicated CI job executes the PostgreSQL acceptance inside a container with
external networking disabled. It uses two independent fixture subjects and real
Git clients to verify binary and merge history, exact object IDs, clone/push/fetch,
fsck, owner isolation, a one-winner concurrent CAS race, revoked sessions,
in-flight revoke, force/delete/protected-main denial, expansion limits, restart
persistence, final-check SQL rollback, shrinking budget accounting and privilege
drift. Protected-main acceptance also verifies exact comparison pins, mandatory
approval, session binding, final-check rollback, stale source/target denial,
one-winner merges, clean divergent two-parent history, retained target files,
closed requests and conflicts without mutation. Lifecycle acceptance verifies
stable clone URLs and object bytes, owner-scoped Unicode search, concurrent/stale
renames, transactional rollback, archived SQL write denial, approval/password
invalidation, reversible unarchive and archive-trigger drift. Export acceptance
downloads an archived repository, rejects foreign/revoked/expired sessions and
stale revision pins, then clones the exported file entirely offline and verifies
every branch, original commit bytes, binary file, merge history and strict fsck.
The browser verifies a real download, denies corrupted or late export responses
and covers the same
controls, literal source rendering, mobile overflow and private-state cleanup.
These are isolated fixtures, not evidence of active production Account or
Git services.
