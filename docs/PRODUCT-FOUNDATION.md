# VEYROST product integration contract

Status: isolated development. No real user, route, provider or customer dataset is part of this contract.

## Register a product

Assign one public UUID per product and environment in the Auth server. Use authorization code, a single exact HTTPS redirect and no dynamic registration. Store the same values in the Account Worker server configuration. Each approved registration has a unique host. Use the JSON string variable `ACCOUNT_TEST_CLIENTS` instead of the single-client settings for multiple products. This example is synthetic.

```json
[
 {"id":"11111111-1111-4111-8111-111111111111","redirect":"https://one.example.invalid/callback","email":false},
 {"id":"22222222-2222-4222-8222-222222222222","redirect":"https://two.example.invalid/callback","email":true}
]
```

Require explicit consent for email. On decommissioning, first revoke grants at Auth, then remove the registration and invalidate product sessions. Previously issued access tokens can survive until expiry. Check access independently on every sensitive request.

## Server integration

Use the bundled `account-product-client.mjs` on the product server. The issuer must come from trusted configuration, never request data. The local test flag is for disposable CI only.

1. Build `productClient({issuer,clientId,redirect,allowEmail:false})`. On an exact-origin POST call `start()`. Store the transaction server-side for at most five minutes. Index it with a separate random 256-bit handle in a host-only Secure HttpOnly SameSite=Lax cookie with Path=/ and a __Host- prefix. Redirect to the returned URL. Keep the verifier and raw transaction private.
2. At the registered callback call `finish(request.url, take)`. The product supplies an atomic read-and-delete function bound to that browser handle. Do not use query state as a storage key. Reject absent, expired, duplicate and mismatched transactions. On failure start over. Never log callbacks or token responses.
3. Use the verified pair of issuer and subject as identity. Preserve the existing UUID, including after password changes. Email, display name and mutable metadata cannot confer ownership. Issue a fresh product-specific opaque session. Delete the transaction cookie and return 303 to a fixed clean route. The adapter deliberately returns no upstream token.
4. Use short sessions with server-side revocation, explicit expiry and fresh authentication for security changes. Product logout clears only its own session. For company-wide termination require a tested revocation path to all relying parties before promising instant global logout.

## Wire the product API

Validate the private inventory with `node product-registration.mjs < "$INVENTORY"` from the bundle. Map client to id and scopes to the email boolean for the selected environment only. Use one private SQLite Durable Object per registration and a separate deployment credential. Keep the same registration and compatible schema on rollback.

- Inside the object construct `store = productSessionStore(state.storage,{limit:60})` and `api = adapter.sessions({store,permissions:["read","write"]})`. The limit is per subject per minute. Apply separate ingress limits before login. Only the trusted grant coordinator calls `store.grant(subject,["read"])` after verifying consent and product entitlement. Never grant on login or from browser fields. Changing a grant invalidates old sessions.
- In step 2 use `api.login(request.url,take)` in place of finish. Set only its handle as the opaque session cookie until expiresAt, at most five minutes. For each route call `await api.authorize(handle,"read")` with the operation fixed by server code. Only status 200 permits access. Derive database predicates exclusively from the returned owner. Never accept a client or owner override. Apply the same predicates to export and erasure and validate the resource manifest with product-privacy-contract.mjs.
- Call `await api.logout(handle)` and expire the cookie on logout. On grant removal or company termination, the coordinator must call `store.revoke(subject)` on each affected registration, verify denial and retry unacknowledged events. Disable admission during synchronization failures. Bind the private service returned by `productRevocationService(clientId,store)` to Account as `PRODUCT_` followed by the uppercase client UUID without hyphens. Never route this service publicly. Account requires a 204 acknowledgement before deleting the Auth grant. A failed acknowledgement returns 503 and requires retry. External changes in Auth still require separate event delivery. Block live onboarding until delivery is verified. Purge expired records during maintenance and include the grant store in restore suppression.

## Data and API boundaries

Keep the existing portal API first-party only. The accompanying SQL is an unapplied candidate for a reviewed isolated environment. It installs a PostgREST hook before table and RPC dispatch and restrictive policies on RLS-enabled public tables and Storage objects. It does not cover external services, direct privileged SQL, public bucket URLs, non-RLS tables or new tables created later. Supabase gateway JWT verification must remain enabled for the proxy. Reject delegated tokens in Edge handlers too.

For each new resource, document the owner, exact client ID, audience, allowed operations, retention and deletion rules. Deny by default. Check an authenticated subject, tenant, client and scope at the server and with RLS USING and WITH CHECK. Recheck administrative membership and MFA inside privileged RPCs. Never expose a service key or a customer database connection in the browser. Use private buckets with owner-scoped paths and short-lived signed URLs. Require A/B read and write isolation tests before adding a policy.

Version JSON APIs under /api/v1. Validate bounded bodies and exact origins on browser mutations. Return structured errors without internal messages. Use 400 for invalid input, 401 for absent sessions, 403 for denied operations, 409 for conflicts, 429 with Retry-After for limits and 503 for dependencies. Set private, no-store on identity responses. Require idempotency keys on operations with durable side effects.

## Design and delivery

Use the Account stylesheet tokens for surface, ink, muted, line, field, brand and soft colors. Keep visible focus, native labeled controls and a minimum 44px control height. Support English, Tajik and Russian with keyboard access, live status messages, narrow layouts and dark mode. Never hide the test warning in an isolated build.

Every launch must include a product owner, an API contract, threat review, data map, accessible interaction tests, localization review, performance budget, deployment instructions and an independently rehearsed rollback. Verify exact commit archives and required CI checks. Exercise a fresh namespace, stale cookies, token rotation, grant removal, denied scopes and failed dependencies. Never use a real mailbox or restore an old password on rollback.

Monitor aggregate route class, status, latency, dependency errors, rejected grants, rate limits and alarm failures. No passwords, OTPs, user identifiers, IPs, headers, request bodies, full URLs, grant codes or email addresses in application logs. A release owner reviews sustained 5xx errors or unusual denials, closes the affected gate, revokes affected grants and verifies the last approved build. Keep provider dashboards and traces private. Free-tier quotas are ceilings. Stop rollout rather than enabling billing.
