# veyrost.com release and rollback

The Worker serves the allowlisted static release built from main. The URL table is in `portal-routes.mjs`. Build with `node scripts/portal-release.mjs ../veyrost-portal-release "$(git rev-parse HEAD)"` in a clean checkout. Upload only this directory. Bundle both Worker modules, set the ASSETS binding, run the Worker first, use HTML handling `none` and not-found handling `404-page`.

Before shifting production traffic, stage the version, test the same artifact, and record the deployment currently receiving traffic. On 6 December 2026 the pre-migration version of `veyrost-portal-preview` was `5a6aae15-4819-489f-b84c-c313c3fb91c9` at 100% (deployment `e4081803-b56f-4c51-96a3-8b6d6293b403`). To roll back this migration, redeploy that existing version at 100% in Workers → Deployments, then verify the apex and its four account routes. It restores the matching script and assets. Before any later release, capture its own rollback target.

Ordinary old page addresses redirect permanently. Keep the old account callback available at its original origin while issued links and PKCE verifiers are in use. Signup, resend, recovery and Google must pass with a dedicated test account before retiring the legacy origin. Keep the previous host operational until that point. Site URL and provider allowlists must be verified in the provider consoles. Run `node scripts/new-domain-smoke.mjs` after traffic shifts.

## Legacy entry points

Every ordinary published HTML page on the legacy GitHub Pages hostname has a fixed-origin browser migration guard. It forwards only an allowed language and a simple anchor; never forwards credentials or arbitrary redirect parameters. This is a transitional client-side redirect, not an HTTP redirect or DNS retirement. Account callbacks with query/fragment credentials remain at their original origin until the verified Auth cutover. Do not create new links to that origin. The GitHub Pages site must not be disabled until old callback compatibility and the new Auth flow have been validated. GitHub remains source control, not the destination for customer-facing hosting.

## Browser security gate

The sensitive account, orders, dashboard and moderator HTML responses use a restrictive CSP with SHA-256 hashes computed from trusted static inline scripts, an explicit network allowlist, disabled inline event attributes, and device permission restrictions. The general portal retains its baseline CSP until its lab and third-party dependencies are separately audited. Never calculate hashes from customer-supplied HTML. Static asset changes require the CSP browser test and public HTTPS checkpoint. A CSP is defense in depth, not a substitute for server authorization.

## Private source cutover

The production Worker is direct-uploaded with an explicit static asset binding and custom domains veyrost.com and www.veyrost.com. The production workers.dev hostname and public preview URLs must stay disabled. GitHub source control is not the production host. The public smoke checks deny internal source paths. CI checkouts should not persist credentials.

Before changing GitHub visibility or disabling Pages, confirm provider Site URL and redirect allowlists, then exercise signup, resend, recovery, Google OAuth and existing callback compatibility using a dedicated test account. Record the verified production version and rollback target. Do not disable legacy Pages or change DNS until that gate passes. Change repository visibility in GitHub Settings using an authorized administrator; existing public copies are not made private retroactively. Review public documentation links and keep independently licensed open-source projects separate. Do not store deployment secrets in Git or public CI logs. Recheck primary HTTPS, Auth and VRC after the cutover.

Production checks run against veyrost.com by default, independent of the old hostname. Legacy compatibility remains an explicit manual workflow (or use `node scripts/new-domain-smoke.mjs --include-legacy`). The production gate also checks anonymous VRC denial. This separates CI from GitHub Pages without disabling old callback handling or modifying DNS. It is not evidence that real-account Auth cutover has passed.

## Isolated build and rollback checkpoint (2026-12-06)

CI builds a fresh allowlisted artifact outside the checkout and exercises the actual Worker against that local artifact. No public staging URL or production credentials are used, and the temporary artifact is removed on exit. This is an isolated release test, not an authenticated hosted staging environment. A tracked-source credential scan reports paths and categories only; it is not a historical secret audit. Rotate any confirmed exposed credentials in their provider console, not in Git.

Observed production deployment: 6d3c7d06-7cc5-4e1e-90cd-fb2deaa117c3; active version bd787a21-f25c-4a2f-bbcd-dbb5586b633e (100%). Prior version 36d92ccf-fb27-4761-aaaf-982dac27f1c2 predates the VRC UI; **do not blindly roll back to it** while the VRC database charge trigger remains enabled. Choose a version compatible with the live schema, and coordinate any VRC suspension with an authorized migration that retains the ledger. Inspect actual current deployment before every change. Never roll back live just to test rollback. Verify new-domain HTTPS and real Auth after any rollback. Hosted private staging, historical secret scanning and independent review remain open.
