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
