# veyrost.com release and rollback

The Worker serves the allowlisted static release built from main. The URL table is in `portal-routes.mjs`. Build with `node scripts/portal-release.mjs ../veyrost-portal-release "$(git rev-parse HEAD)"` in a clean checkout. Upload only this directory. Bundle portal-worker.mjs with portal-routes.mjs, portal-assets.mjs and portal-security.mjs, set the ASSETS binding, run the Worker first, use HTML handling `none` and not-found handling `404-page`.

Keep GitHub public. Use only the corporate host for corporate releases. Do not re-enable retired hosting or forward authentication parameters. Preserve existing account callbacks on veyrost.com and access to historical orders. The independent Account service requires its own reviewed release. Never redirect an in-flight login across origins.

## Browser security gate

The sensitive account, orders, dashboard and moderator HTML responses use a restrictive CSP with SHA-256 hashes computed from trusted static inline scripts, an explicit network allowlist, disabled inline event attributes, and device permission restrictions. The general portal retains its baseline CSP until its lab and third-party dependencies are separately audited. Never calculate hashes from customer-supplied HTML. Static asset changes require the CSP browser test and public HTTPS checkpoint. A CSP is defense in depth, not a substitute for server authorization.

Protected GET and HEAD requests fetch the complete HTML asset without range or conditional headers, cookies, authorization or callback parameters. Both methods return the same computed CSP; HEAD has no response body. Unexpected partial, conditional, failed or non-HTML provider responses stop with a generic no-store 503. Public assets retain ordinary range and conditional behavior. Unknown routes remain 404 even when their error-page asset is unavailable.

## Release controls

The production Worker is direct-uploaded with an explicit static asset binding and custom domains veyrost.com and www.veyrost.com. The production workers.dev hostname and public preview URLs must stay disabled. GitHub source control is not the production host. The public smoke checks deny internal source paths. CI checkouts should not persist credentials.

Verify the source SHA, package digest, isolated Worker and customer journey. Run the credential audits and site validation. Recheck the version actually receiving traffic immediately before rollout. Test signup, confirmation, recovery, provider callbacks, MFA and order history using dedicated test identities in isolation before any production change. Keep the order pause and data protections intact.

Require explicit approval for a production switch. Verify the public HTTPS routes and run node scripts/new-domain-smoke.mjs after activation. Follow [the recovery procedure](../docs/ROLLBACK.md) using a compatible, freshly verified target. Never select a rollback by a date in a historical report.
