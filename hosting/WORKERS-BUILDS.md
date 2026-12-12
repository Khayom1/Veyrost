# Workers Builds: validate and upload, never publish

Cloudflare connects only to `Khayom1/Veyrost` on `main`. Builds for other branches and public version previews must stay disabled.

| Setting | Value |
| --- | --- |
| Worker | `veyrost-production` |
| Root | Repository root |
| Build | `sh scripts/cloudflare-checked-version.sh build` |
| Upload | `sh scripts/cloudflare-checked-version.sh upload` |

The build checks the exact checked-out Git commit, constructs the allowlisted static artifact outside the checkout, and packages only the Worker entry point and required modules. The upload uses `wrangler versions upload`. It does not activate a deployment or route any normal traffic to the resulting version.

Treat the build as failed unless the release checks pass and a non-active version tagged with the exact Git SHA appears in Cloudflare. Do not substitute `wrangler deploy`, enable public preview URLs, or serve the repository directory as static assets.

A human-approved release is separate: verify the current live version and the candidate, test the candidate before shifting traffic, and retain the last known good version for rollback. Confirm production traffic, the canonical HTTPS routes, and account and order functions after promotion. Do not test restore against production data.

## Independent product registration

Keep one private JSON array for all product environments. Run `node scripts/product-registration.mjs < "$INVENTORY"` before registering a client or deploying. Never commit the populated inventory. The synthetic example in tests/product-registration.test.mjs demonstrates two independent products. Use these fields for each environment.

| Field | Meaning |
| --- | --- |
| product | Stable product label shared by its two environments |
| environment | development or production |
| client | Distinct public OAuth client UUID issued for that environment |
| redirect | Exact HTTPS callback on its own VEYROST subdomain with a fixed path |
| data | Unique logical name for the isolated data namespace |
| deploy | Unique logical name for a deployment identity restricted to that target |
| scopes | openid by default, openid email only with explicit consent |
| rollback | Full Git SHA of a tested fallback for that environment |

Use separate host-only cookies, storage and credentials per registration. Bind the labels to actual resources in private configuration. Compare the callback and client with the Auth registry. The checker validates declarations only. It cannot inspect privileges, external state or the existence of a backup.

1. Assign an owner. Review data purpose, retention and deletion. Check quotas and disable billable upgrades. Establish an inert fallback for an initial release.
2. Require authorization code with S256 PKCE, single-use server-side state and nonce, verified issuer, signature, audience and expiry. Bind ownership to issuer and subject. Keep browser session handles opaque and never transfer corporate credentials. Block onboarding until Account has passed its release gates.
3. Test two owners and an unrelated identity against read and write policies. Test revoked grants, replay denial, rate limits, translations, keyboard and mobile flows, migrations and restoration with synthetic data. Verify existing clients continue to work.
4. Package the reviewed SHA once. Record its digest, bindings, rollback SHA and compatible provider version privately. Rehearse rollback in development. Require a single release owner and approval before live cutover.
5. Verify TLS, callback, sign-in, sign-out and authorization after release. Monitor failures and quotas. Halt on identity or isolation failure. Revoke the affected grant and follow [recovery procedures](../docs/ROLLBACK.md).
