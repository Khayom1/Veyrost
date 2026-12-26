# VEYROST Services and Studio — proposed product boundary

Status: proposed for owner review; no runtime or production change.
Date: 2026-12-10.

## Decision

Keep the public company and development-request experience on https://veyrost.com. Retain the established /orders route and existing request records. Keep independent coding in https://studio.veyrost.com. Do not require Studio knowledge to request development. Do not create an additional orders subdomain at this stage. One brand and a shared account experience are goals; actual cross-origin sign-in must be validated before claiming it works.

## Public experience

- Home: two primary routes — Request development and Open VEYROST Studio. Explain the difference using plain language in Tajik, Russian and English.
- Services: describe eligible work, scope review, free accepted development within available capacity, and separately agreed third-party costs. No active paid services or automatic acceptance claims.
- Orders: guided request, draft, review, submission, status, communication, delivery and revision. Keep the established URL, form contracts, identifiers and history. Distinguish customer orders from Studio projects.
- Account: one profile and navigation to My orders and My Studio projects. Do not display projects from another account. Keep personal pages out of search results.
- Workspace: retain existing browser preference functionality while clearly distinguishing the existing workspace page from the separate coding product. Move navigation only after equivalent controls and links have been verified.
- Projects, Company, Research and Help: consistent navigation, verified claims, localized wording, public canonical links and accessible layouts.
- Studio: offer an explicit Request help / Request development link to the existing order flow. A future project handoff should be opt-in, show selected files or a summary, and require final confirmation. Never automatically copy project data, credentials or private files.

## Order lifecycle requirements

Draft (no credit use) -> submitted -> review -> scope agreed -> in progress -> delivery -> completed. Clarification, rejection, withdrawal and revision must have explicit rules and understandable notifications. These are conceptual states; reconcile against existing state names and transitions before changing code or data. Preserve the existing 20 VRC submission rule and current account-credit policy; VRC is not money. Deduct at most once per successful request. Clarify cancellation and any credit adjustment policy before release. No automatic payments or third-party purchases.

Provide optional attachments under the established approved size policy (confirm whether 10 MB is per file or aggregate; prefer a clearly disclosed aggregate limit for the first release). Do not execute uploads. Require permission checks, content validation and private-by-default access. No public customer files. Avoid collecting credentials or unnecessary personal data.

## Implementation and release gates

1. Compare deployed pages against current main and the approved release; resolve conflicting pricing and product wording before deployment. A source change does not prove publication.
2. Inventory open PRs and coordination-board ownership. Reuse existing implementation and avoid duplicate changes.
3. Harmonize public navigation and localization without removing existing working routes or user settings. Keep redirect compatibility if a route eventually moves.
4. Validate account/session boundaries before enabling shared sign-in or cross-product handoff. A common account must not imply shared access to files.
5. Test anonymous and signed-in order flows, insufficient credits, retry/double submission, validation failures, customer isolation, attachment permissions, language switching, responsive layouts and keyboard accessibility.
6. Check canonical URLs, metadata, sitemap, indexing exclusions, and live HTTPS routes. Preserve existing legal disclosures; review any new data use before launch.
7. Use a reviewed PR, passing required CI and a verified deployment preflight. Retain a rollback option. Never overwrite customer records, weaken authorization, bypass branch protection or publish unverified features.

## Scope of this proposal

No source, auth, data, credit, domain, or deployment changes are included. Proposed route and UX changes are incremental; a new subdomain or full order migration is not justified unless measured operational needs establish it later.
