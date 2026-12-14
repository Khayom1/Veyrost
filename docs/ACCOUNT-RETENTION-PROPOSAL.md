# VEYROST Account — retention, backup, restore and deletion proposal

Status: PROPOSED — owner and applicable legal review required. Not an effective customer policy, not a production change, and not permission to delete data. No paid service is assumed. Dates below are proposed targets rather than statutory obligations or verified provider settings.

## Decisions requiring approval

| Data category | Proposed retention / action | Required exception or evidence |
| --- | --- | --- |
| Active account profile and credentials | While account remains active; remove through Auth after reviewed deletion | Preserve necessary legal holds; no credential export; revoke sessions and grants first |
| OTP, reset links, tokens, secrets | Shortest technical validity; never retain in application logs or privacy exports | Confirm provider configuration and expiry; no raw secrets in case evidence |
| Studio projects, listings, private files | Until user deletion or account erasure; target reviewed active-copy deletion within 30 days of verified request | Freeze every writer, review shared ownership and publication, confirm all objects absent |
| Orders, releases, replies and contract records | Active contract lifetime; after closure retain only legally necessary fields | Owner/legal reviewer must set a justified duration; no blanket deletion or forced FK removal |
| Credit wallets/events and anti-abuse claims | Until account deletion unless independently justified retention applies | Separate accounting/abuse need, retention duration and access restrictions; remove unnecessary identifiers |
| Support correspondence and Brevo contact/log data | Proposed 90 days after resolution for ordinary support/transactional metadata; shorter for previews; erase earlier on approved request where possible | Verify actual plan, provider settings, identity/recipient history, suppression obligations, backup and other processors |
| Cloudflare/application diagnostics | Minimize at source; use provider's free-tier expiry, proposed at most 3 days for Workers Logs if supported and confirmed | No per-person purge capability assumed; verify actual settings, exports and destinations; no sensitive request contents |
| Privacy request evidence | Proposed 180 days after closure, subject to justified exceptions | Store digest, request/subject binding, status and expiry; private encrypted evidence outside repository; review legal needs |
| Encrypted logical backup copies | Proposed rolling 30 days, daily or before sensitive changes, if existing approved private storage can support it | Confirm capacity, ownership, independent recovery key, file/object coverage, restore drill and expiry; no public GitHub artifacts |
| Public records and third-party material | Separate review for attribution, licenses, shared records and rights | Unpublish/anonymize only where authorized; external caches and processor copies require separate evidence |

## Provider capability and constraints

- Supabase Free does not include native leaked-password rejection or automatic downloadable backup guarantees. The current supplemental HIBP gate covers controlled creation/change routes only; direct Auth remains a release blocker. Isolated native open-source Auth proof is not authorization to change production hosting. Source: https://supabase.com/docs/guides/auth/password-security and https://supabase.com/docs/guides/platform/backups.
- Brevo documents GET contacts by identifier, GET SMTP events with explicit windows of at most 90 days, DELETE contact, and DELETE SMTP logs scoped to recipient/message and optional date range. The candidate adapter provides only reviewed contact fields and delivery metadata; custom attributes, campaign histories, message previews, historical aliases, retention/suppression and provider backups require independent review. Never export active OTP/password reset content. No production API key or live deletion is used. Sources: https://developers.brevo.com/reference/get-contact-info ; https://developers.brevo.com/reference/get-email-event-report ; https://developers.brevo.com/reference/delete-contact ; https://developers.brevo.com/reference/delete-an-smtp-transactional-log ; https://help.brevo.com/hc/en-us/articles/4415743225746-Configure-a-custom-retention-period-for-your-transactional-logs-and-email-previews.
- Cloudflare's pricing and observability documentation must be checked against the actual plan and all configured sinks before relying on any retention period. Settings metadata for four named corporate Workers was inspected on 13 December 2026; retention/observability fields were not returned, so actual retention is not verified. Do not invent a targeted purge API or switch off security monitoring to hide data. Record approved expiry/processor evidence; independently inspect any KV, D1, Durable Object, R2 or other product stores before declaring coverage. Source: https://developers.cloudflare.com/workers/platform/pricing/ and https://developers.cloudflare.com/workers/observability/logs/workers-logs/.
- Supabase database logical dump does not itself capture Storage object bytes or every provider configuration. Use separate verified inventory, encrypted files and documented recovery of credentials/configuration; never put live secrets in Git, CI artifacts or export bundles. No new backup storage or paid feature is provisioned here.

## Execution and recovery gates

1. Verify requester identity and subject binding with recent reauthentication. Record a private request identifier. Inventory every product, processor, aliases, shared records, holds and backups. Stop if unknown dependencies remain.
2. Assemble the private repeatable-read structured snapshot and approved Storage/processor exports. Bound size, redact secrets and third-party content, deliver privately only after review.
3. Approve holds and justified retention per resource. Freeze all writes (including service-role, queued jobs, signed URLs and background writers), revoke sessions and product grants; independently verify deny paths. Preserve legitimate order/contract records; no deletion merely to work around a foreign key.
4. Execute only approved adapters against the exact resource inventory. Record failed/pending separately. Verify absence or approved restricted retention. A successful HTTP status or evidence digest is not proof of global completion. Do not remove necessary suppression records without a reviewed alternative.
5. Only after every required precondition is met use the supported Auth admin operation and independently verify login/refresh/product denial and other users' integrity. Do not assume JWT expiry or provider responses alone ensure isolation.
6. Maintain an access-restricted erasure suppression inventory separately from each backup. During restore keep network, email, hooks, jobs and public traffic disabled; restore to an isolated environment, reapply every completed erasure/hold/revocation since the backup timestamp, verify no deleted identity can regain access, verify unrelated owners and restore integrity, then request separate release approval. If suppression inventory is incomplete or a restore would resurrect erased data, block publication. Review backup expiry and provider attestations before closure.
7. Proposed for owner approval: RPO <= 24 hours and RTO <= 48 hours, subject to successful timed restore and available free private storage. These are unverified objectives, not service guarantees. Record drill date, schema/runtime versions, checksums, actual RPO/RTO, isolated results and rollback decision. Expire old copies through the approved process; no automated production purge enabled.

## Owner approval checklist

- [ ] Approve or revise category-specific periods, contract/financial holds and privacy-case evidence duration with appropriate legal review.
- [ ] Confirm existing free private encrypted backup destination, custody of recovery key, recovery owner and restore targets.
- [ ] Confirm Brevo API permissions, retention and preview settings, suppression handling and historical recipient ownership; authorize a separate disposable provider test if supported.
- [ ] Confirm all external stores and logging destinations, actual retention/expiry, and evidence channels; approve every processor's data handling.
- [ ] Decide how to resolve hosted Auth direct API residual risk without unapproved infrastructure or expenditure. Do not release while required protection remains unavailable.
- [ ] Approve merged candidate, reviewed data changes and deployment/rollback separately; no implicit approval by this document.

## Encrypted PostgreSQL operator procedure

Run `scripts/account-postgres-recovery.sh` under Bash on a private Linux operator host with PostgreSQL 17 clients, coreutils and age. Keep production data, connection secrets and recovery material off public CI and outside the checkout. The logical archive covers the connected database including Auth, application tables, access policies and Storage metadata. It excludes cluster roles, external services, provider keys and object bytes. The command refuses to issue a successful backup if the same database snapshot contains Storage objects. If that happens, coordinate a separate immutable file copy and recovery test before reconsidering the release.

Run `bash scripts/account-postgres-recovery.sh --check-clients 17` before supplying connection settings. `pg_dump`, `pg_restore` and `psql` must all report the reviewed source major. Backup also reads the real source major and rejects any mismatch before dumping. Restore checks the encrypted source-major receipt against both its clients and target server before executing restored SQL. A newer `pg_dump` is not an acceptable substitute: [PostgreSQL does not guarantee that its output can restore to an older server](https://www.postgresql.org/docs/17/app-pgdump.html), even when that older server was the source. Do not weaken this gate or upgrade the restore target merely to accept an incompatible archive.

1. Verify the source project, snapshot window, storage inventory, destination, recovery owner and retention decision. Use a dedicated private directory with mode 0700 on approved off-site storage. Pin the SHA-256 of the recipient file independently with the recovery owner. This file must contain one native age public recipient. The recovery identity stays offline.
2. Supply PGHOST, PGPORT, PGUSER, PGDATABASE, PGPASSFILE, PGSSLMODE=verify-full and the trusted CA through the protected operator environment. Use a direct or session-mode endpoint with full dump rights. Set BACKUP_RECIPIENT_SHA256 to the approved file digest. Run `bash scripts/account-postgres-recovery.sh backup "$PRIVATE_DIRECTORY" "$PUBLIC_RECIPIENT_FILE"`. Record the SHA-256 of SHA256SUMS independently in a trusted private register, along with source, time and archive coverage. Reject any incomplete directory. Use a new directory on retry.
3. Provision a fresh network-isolated recovery cluster with matching versions, required roles, extension binaries, empty database account_restore_fixture and cluster_name set to veyrost-account-recovery. Disable network egress, hooks, jobs and external delivery at the infrastructure level. The name check alone cannot guarantee isolation. Remove the original connection configuration. Use a local socket or loopback with separate target credentials. On this host only, set RECOVERY_MANIFEST_SHA256 from the independent register and run `bash scripts/account-postgres-recovery.sh restore "$PRIVATE_DIRECTORY" "$OFFLINE_IDENTITY_FILE"`. The recovery identity must have mode 0600. Never run an untrusted dump.
Before unlocking the recovery key, run `bash scripts/account-postgres-recovery.sh --check-target` using only the private target connection settings. The read-only check rejects nonlocal listeners, a non-superuser restore role, residual schemas or public objects, preinstalled SQL extensions other than plpgsql, event triggers, foreign servers, subscriptions, publications, replication slots, prepared transactions and other client sessions in the target. It does not prove network egress isolation. Compare the source's private extension/version and role inventory with the available extension binaries, target role setup and archive provenance. Do not omit an extension or fabricate privileges to force a restore to pass. Managed PostgreSQL may require provider-specific extension binaries; a plain PostgreSQL package is not necessarily sufficient. The restore operator repeats the catalog gate and drains the complete decrypted archive during TOC validation before executing SQL. The archive format is unchanged; previously created rows-access-v2 archives remain compatible.

4. A match covers archive integrity, PostgreSQL major version, selected counts for identities, credentials, factors, Storage, orders, RLS and policies. Separately check restored UUIDs, password and factor usability with designated test identities, owner boundaries, provider secrets, grants, erased-record suppression and rollback. Never point live traffic at the restore. The script does not change production or authorize cutover.

### Verify restored row contents

New archives require a `rows-access-v2` entry inside the encrypted coverage receipt. Backup reads the same exported snapshot as pg_dump. Restore compares a SHA-256 fingerprint of ordered row digests and table names for ordinary tables in auth, public and storage, including partition leaves. The check refuses silent RLS filtering. It requires additional full table reads and sorting, so check available resources and transfer allowances first. A failure after restore leaves an unverified database. Keep it isolated and start any retry on a new empty target.

The encrypted rows-access-v2 receipt binds row contents, identity mappings and order ownership to the same snapshot as the dump. It also compares table owners, table and column grants, RLS enablement and FORCE flags, and policy roles, expressions, commands and modes on regular and partitioned tables in public, auth and storage. The comparison uses role names across clusters. Verify role membership, role attributes, schema privileges and function definitions independently. Never downgrade the comparison to make an older archive pass. It excludes object bytes, sequences, external stores, provider configuration, and independent tests of access controls. Keep the independently trusted manifest pin. Older archives lack this evidence and require their original recovery procedure in isolation. Never treat count-only verification as equivalent.

Run `bash scripts/account-recovery-acceptance.sh` on Linux as a non-root user with PostgreSQL server and client binaries, pg_config, age and coreutils. It creates a temporary local socket cluster with no TCP listener and disposable keys. It exercises a managed-reader role, UUID and MFA changes, an owner change with identical counts, policy and grant changes, FORCE RLS, allowed and denied column access, a damaged archive, a clean restore, an occupied target and nonempty Storage. No credentials are needed.

### Compatible, disposable recovery container

The `recovery/Dockerfile` and `scripts/account-recovery-container.sh` provide a
separate Linux recovery environment. They do not access the owner's device or
activate a hosted service. Build and rehearse on a trusted private Linux host
with an already available local Docker engine; a PRoot userland is insufficient.
No paid host, external Docker context, or customer-data CI job is supported.

The image pins Debian's multi-architecture base digest, PostgreSQL 17.12 packages,
Vault 0.3.2 source commit and age 1.4.0 release checksums for amd64/arm64. The image
contains binaries for plpgsql 1.0, pg_stat_statements 1.11, pgcrypto 1.3,
uuid-ossp 1.1 and supabase_vault 0.3.2. Build happens before any private mount.
The launcher records the immutable local image ID and source commit; subsequent
runs never pull a replacement. Host preparation and image build are not proof
of restore. A failed build or missing capability is a stop, not an invitation
to use ordinary PostgreSQL with missing extensions.

Every execution uses no network, no published port, no added Linux capability,
no privilege escalation, a read-only image and read-only selected inputs. It has
2 CPU, 2 GiB RAM (no additional swap allowance), 96 processes, 256 file descriptors,
a 1 GiB temporary recovery filesystem, and a 15-minute deadline. The launcher
checks Docker's effective settings, and the entrypoint checks network interfaces,
routes, capabilities and no-new-privileges again. It starts only PostgreSQL over
a local socket. Database roles are recreated from password-free metadata;
provider logins remain NOLOGIN and no provider password is imported. Only the
local bootstrap role connects. Preloads, replication, archiving and autovacuum
are disabled; event_triggers is off (including ALWAYS/REPLICA/login events),
session_replication_role is replica, and restored event triggers
are disabled after their metadata comparison. Container logs are disabled.
The container and restored database are removed on success or failure.

Use the exact reviewed source commit and run these preparation/rehearsal steps
before moving any private recovery material:

```bash
bash scripts/account-recovery-container.sh --build "$PRIVATE_IMAGE_RECORD"
bash scripts/account-recovery-container.sh --check "$PRIVATE_IMAGE_RECORD"
bash scripts/account-recovery-container.sh --fixture "$PRIVATE_IMAGE_RECORD"
```

The image record must be outside the repository. The synthetic rehearsal uses
real extension binaries, six event triggers, two synthetic owners, UUIDs, MFA
markers, grants and FORCE RLS. It also runs the existing damaged/truncated-archive
and metadata-fingerprint rejection tests. It never downloads a production dump.

Collect `scripts/account-recovery-metadata.sql` through an authorized **read-only**
source connection into a private JSON file, mode 0600. It exports role attributes,
memberships, extension versions, schema owners/grants, function definition hashes
(not function bodies), function/default privileges and event metadata. It reads
no passwords or customer rows. Reconcile its time with the existing archive:
metadata taken after schema/permission changes must not be silently accepted as
the archive's historical state. The launcher fails on incompatible metadata.
No new backup is needed solely to run this procedure.

The owner's single final local command is:

```bash
bash scripts/account-recovery-container.sh --restore "$PRIVATE_IMAGE_RECORD" \
  "$PRIVATE_METADATA_JSON" "$PRIVATE_ARCHIVE_DIRECTORY" \
  "$PROTECTED_IDENTITY_AGE" "$PRIVATE_MANIFEST_PIN_FILE"
```

The archive directory must have mode 0700; the three input files must have mode
0600. The manifest pin file contains only the independently retained 64-character
SHA-256 digest plus a newline. The passphrase is entered at age's hidden terminal
prompt inside the isolated container. No token or database password is required.
Do not send any of these materials to chat, GitHub, CI, or an unapproved host.

The existing rows-access-v2 archive format is unchanged. The receipt must match
before restoration; table/column grants, RLS/FORCE RLS, policies and row contents
are compared by the existing operator. Additional metadata and validated
constraints/indexes are checked after restore. Empty **restored** Vault is required:
Vault's root encryption key is outside a logical dump, so a nonempty vault stops
the run rather than generating a replacement key. An empty live Vault observed
later cannot establish that an earlier archive was empty.

PostgreSQL logical dumps do not restore extension ownership. The isolated
bootstrap superuser owns newly installed extensions; the comparison explicitly
requires that constrained owner while preserving application table/schema/function
ownership. Do not rewrite pg_extension to conceal this difference. Provider
extension ownership and managed extension privileges require review before any
hosted recovery/cutover. Extension-managed object ACLs and external Vault key
usability are not covered by the metadata comparison.

Success verifies a private logical recovery rehearsal. It does **not** approve
production, restore the original provider's secrets/configuration, establish
live password/MFA usability, or complete erased-record suppression. The separate
suppression/hold gate in `scripts/account-restore-gate.mjs` remains mandatory,
including a complete independently verified zero-case inventory when applicable.
Never infer an empty suppression inventory from the absence of a file. Stop and
discard the temporary database if suppression or metadata is incomplete.

### Private Android backup operator

Only the recovery owner should run `bash scripts/account-termux-backup.sh` on a trusted, updated device. Use Termux private storage with Bash, PostgreSQL clients, age, jq, curl, CA certificates and coreutils. Verify the exact script hashes independently before running. Do not run this on CI, a shared device, in shared storage or under screen recording. No hosted backup takes place during repository tests.

1. In Supabase prepare a short-lived scoped token for the single Veyrost project. It needs project listing, pooler configuration read and database write. The last permission is required by the [temporary CLI login endpoint](https://supabase.com/docs/reference/api/v1-create-login-role) even for a read-only login. The token itself can change the database. Avoid full account tokens. Coordinate with any other CLI sessions before issuing a temporary login.
2. Save a new strong recovery passphrase separately. The program encrypts a fresh recovery identity under that passphrase and verifies decryption before prompting for the temporary token. Paste the token only at the hidden prompt. Clear clipboard history and revoke the token immediately after the attempt, including on errors. A temporary provider-managed database login can outlive token revocation until it expires.
3. The operator requires a single healthy project, a session pooler, the pinned Supabase CA with hostname verification, a read-only login request, the managed reader role, a read-only transaction, readable tables and empty Storage objects. An incompatible platform or provider response should stop the run. Keep the TLS and role checks intact.
4. Store the protected key separately from the encrypted archive and record the manifest pin independently. A copy only on the phone is vulnerable to device loss. Never send these files or credentials to chat. A successful checksum only confirms local file integrity. Follow the private isolated restore procedure above with compatible dump tools, PostgreSQL version, extensions and roles. Unlock the identity on the isolated host only, into a protected temporary file with mode 0600. No publication or registration is authorized by this procedure.

Run `bash scripts/account-termux-backup.sh --check` in an interactive terminal before generating any access token. It verifies dependencies, the operator file, PostgreSQL 17 clients and the public CA, exercises a throwaway recipient, and prints client versions. The client check runs before generating a recovery key or prompting for a token. READY covers only the local preflight. It does not access a database. A STOP message names the failing step. Keys generated with the age 1.4 hybrid default require a compatible recovery binary. Verify that capability on the recovery host before using the archive.

### Android with PostgreSQL 17 clients

The [Termux PostgreSQL recipe](https://github.com/termux/termux-packages/blob/master/packages/postgresql/build.sh) currently provides major 18. A default `pkg install postgresql` can therefore stop at `postgres-clients`. Keep that refusal. The following client-only route uses [PRoot-Distro's documented OCI installation](https://github.com/termux/proot-distro) and Debian 13's [PostgreSQL 17 client package](https://packages.debian.org/trixie/postgresql-client-17). It does not establish a network-isolated restore environment.

1. In Termux, install a separate Debian userland; use a new name and leave existing environments intact:

   ```bash
   pkg update
   pkg install proot-distro
   proot-distro install debian:trixie --name veyrost-backup
   proot-distro login veyrost-backup
   ```

2. Inside that userland, install the clients and encryption tools from the distribution repositories. The PostgreSQL server package is unnecessary for backup:

   ```bash
   apt-get update
   apt-get install --no-install-recommends bash curl jq age postgresql-client-17 coreutils ca-certificates
   ```

3. Download `account-termux-backup.sh` and `account-postgres-recovery.sh` from the same full, independently reviewed Git commit into a new private `scripts` directory. Verify both SHA-256 hashes against the release record before execution. Then run `bash scripts/account-termux-backup.sh --check`. Only after this passes should the owner prepare the temporary token and run the same script without `--check`.

4. Keep the protected identity and encrypted archive in private device storage and copy them to separate approved private locations. PRoot is a compatibility environment, not a security boundary or proof of isolation. Complete restore on the separately prepared private host above, with network egress disabled. Do not place customer archives in GitHub Actions, this chat, shared Android storage or the repository.
