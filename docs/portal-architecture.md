# Portal architecture contract

The public portal and the separate Studio product are distinct surfaces.

| Surface | Purpose | Indexing |
| --- | --- | --- |
| Home, services, brief, help, company, portfolio, research, legal and published projects | Public discovery and service guidance | Included in sitemap |
| Account, orders, dashboard, moderator, legacy workspace | Account entry and private operational UI | Excluded from sitemap; noindex |
| Add Cars demo | Demonstration | Excluded from sitemap; noindex |
| VEYROST Studio | Separate product at https://studio.veyrost.com | Governed by its own release contract |

`hosting/portal-routes.mjs` is the source of truth for published page files, canonical routes, visibility classification and localized groups. `hosting/portal-assets.mjs` is the explicit asset allowlist. The release builder validates the actual artifact before it can be deployed.

Visibility and indexing are not authorization. The existing account guard, server-side privileges, row-level security and authenticated API boundaries protect customer data. No secrets or customer records belong in a static release. A new route needs an explicit classification, navigation and indexing decision, localized metadata when applicable, and regression coverage.

Changes must pass architecture, site integrity, SEO, security and browser checks. Keep compatibility aliases until an explicit migration is verified. Do not expose internal tools or experimental source through the public release.
