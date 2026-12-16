# VEYROST AI Bridge

Source candidate for the existing Codex broker Worker. It shares the authenticated Cloudflare AI Gateway, BYOK aliases, Quota class, global-v1 object and attempts ledger. Deploy only worker.mjs and its imports. client.mjs is for trusted Node servers. acceptance.mjs is a local test. This directory is outside the corporate release artifact. There is no deployment workflow here.

The shipped model registry is empty. Protected metadata and policy rejection can be tested without provider calls. A successful status, populated model catalog or stored key does not establish inference access. Only the two fixed synthetic advice tasks in policy.mjs and a fixed smoke challenge are permitted. Customer inputs, private code, personal information, browser calls, tools, streaming and unreviewed variants are out of scope.

## Server integration

Use createBridgeClient with a trusted canonical HTTPS origin in VEYROST_BRIDGE_ORIGIN and an existing vault runtime reference in VEYROST_BRIDGE_ACCESS. Never accept the origin or credential from the browser. The client sets a Bearer credential, refuses redirects and performs one attempt. Running node ai-bridge/client.mjs issues only a protected status GET and prints HTTP status and validated version. The legacy status response can lack a request ID.

| Method and path | Required scope | Result |
| --- | --- | --- |
| GET /v1/status | read | Version and policy, no credential or quota details |
| GET /v1/capabilities | read | Limits and support flags |
| GET /v1/providers | diagnostics | Granted providers, configuration and passive model health |
| GET /v1/models | diagnostics | Reviewed entries, limits, capabilities, price state, verification window and health |
| GET /v1/usage | usage | Current principal's attempts over a rolling 30 days |
| GET /v1/quota | usage | Personal daily usage, limit, rolling attempts and reserved token budget |
| POST /v1/advice | infer | One bounded request, with a required UUID v4 Idempotency-Key |

Send UTF-8 application/json up to 4096 bytes. Supply exactly `{"profile":"fast","mode":"smoke"}` or `{"profile":"fast","mode":"advice","classification":"public_or_synthetic","task":"Explain stable sorting using three integers."}`. The example profile requires an explicit grant, reviewed registry entry and profile activation. The other profile mappings are in PROFILES. A successful smoke for that provider and model since verification is required for advice. Auto can choose among the granted eligible providers before submission. The broker prefers healthy routes, lower latency and more remaining requests. No redispatch, hedging or post-dispatch fallback is permitted.

Responses contain ok and requestId. Advice also returns provider, model, profile, advice, untrusted, tokens and usage with input, output and total counts. Missing counts are null. Treat the answer as inert untrusted text, escape at rendering, never execute it or grant it repository, database or MCP privileges. Errors contain a fixed error code. HTTP 400/413 indicate rejected inputs, 401/403 identity or policy denial, 409 duplicate, 429 exhausted admission or upstream limit, 502 invalid or unavailable upstream, 503 disabled or ledger failure and 504 timeout. Check usage before considering a new operation after uncertainty. Reusing a key within 30 days rejects the duplicate without replaying private output. The same normalized request is suppressed for ten minutes even with another key.

## Identity and bindings

- Use separate private bindings per environment. BRIDGE_ENABLED must equal yes. BRIDGE_TOKEN_SHA256 is the lowercase digest of the high-entropy service token. Store BRIDGE_GRANT as a private JSON binding with matching digest, aud equal to veyrost-ai, tenant, sub, exp in Unix milliseconds, revoked false, daily from 1 to 12, scopes and providers arrays. ENABLED_PROFILES is an explicit comma-separated allowlist. Never use a production grant in tests.
- Service-only mode has one principal. For delegated requests set delegated true and bind IDENTITY to a private verifier. Supply an opaque X-Veyrost-Assertion from a trusted backend. POST /verify receives assertion, audience, scope and service. Require active true after checking current session revocation, matching tenant, service, aud, valid exp, sub and scopes. Missing assertions or verification failures deny. The Node client is service-only. No Account session, cookie, MFA or registration changes are required.
- Preserve the SQLite QUOTA binding. A synchronous transaction reserves the full approved input and output bounds. Limits include one pending request for 90 seconds, three admissions per minute, 12 per rolling day and 120 per 30 days, with provider and principal caps. Failures stay charged against local admission. The usage view reports reservations separately from upstream token counts. Pending attempts can survive disconnects. Storage retains the most recent bounded history and prunes expired rows on subsequent writes. There are no prompt, output or raw identity logs.
- External adapters require GATEWAY_ACCOUNT_ID and a scoped GATEWAY_RUN_TOKEN. Keep provider keys in Gateway only. Workers AI requires a separate AI binding and verified free plan. The configured account and AI_POLICY_REVISION must match the private bindingPin. The latter hashes the account, revision, route and run credential. Advance the revision before changing a provider key, Gateway route, alias, plan or billing setting. It cannot detect remote configuration drift automatically.
- To revoke, disable dispatch and invalidate the grant or verifier session. For an approved rotation, replace references in the private environment, update the digest, grant, revision and pins together, verify status and prior-token denial, then retire superseded access. Never print a token or digest. Avoid build variables, client bundles, terminal arguments and CI artifacts.

## Verification and release

1. Confirm the active version, permissions, free resource caps, egress, private bindings and rollback target in the intended isolated environment. Do not provision resources or change production. Verify the client runtime variable is ready on the current published instance. Its readiness is independent of the outbound network secret list. Confirm the exact Worker hostname is allowed by the proxy.
2. Use discover from providers.mjs only in an authorized metadata job. It reads a bounded first page, filters IDs and cannot approve models. Review the [provider contracts](PROVIDERS.md) and confirm the exact ID, endpoint, privacy, entitlement, remaining allowance, token bounds, rate, account restrictions and hard stop. Reject dynamic model aliases, chargeable features, shared logs, paid failover, retries and unknown terms. Verify Gateway retries are disabled, BYOK-only is enforced and custom roots and alias mappings match. Do not rely on a positive spending cap.
3. In a private reviewed build populate APPROVED only with independently attested records matching eligibility in policy.mjs. Pin each record via bindingPin. See the synthetic schema in acceptance.mjs. Keep private identifiers and evidence out of Git. Use a maximum 24-hour verification interval, shorter than any approaching quota reset or authorization expiry. Set requests, tokens and rpm conservatively across the entire provider account. Prove the input bound including template overhead and all output or reasoning tokens. If no vendor hard stop exists keep disabled. These checks rely on operator evidence and cannot guarantee an account's future terms.
4. Confirm unauthorized status is rejected, authorized status succeeds and paid rejection never reaches Gateway. Only then perform a permitted synthetic smoke, at most 16 output tokens. Record request ID, model, latency, upstream status, usage and cost evidence separately. Verify no content was cached or logged. Require independent review and approved release gates before changing live traffic.
5. Roll back by disabling admission first, preserving the ledger, restoring the recorded compatible Worker version and its bindings under a closed inference gate. Confirm 401, authorized status, ledger continuity and zero upstream calls on denial. Never restore an older permissive allowlist. Do not reset the object or rotate shared credentials during rollback.

## Local acceptance

Use Node 22 or newer. No account or provider credential is required. Existing site validation includes all three AI test files.

```sh
env -u VEYROST_BRIDGE_ACCESS node --test tests/ai-bridge*.test.mjs
tmp=$(mktemp -d)
npm install --ignore-scripts --no-audit --no-fund --prefix "$tmp" miniflare@4.20260730.0
cp ai-bridge/acceptance.mjs "$tmp/"
env -u VEYROST_BRIDGE_ACCESS node "$tmp/acceptance.mjs"
```

The second check runs the actual module locally with SQLite and closed outbound transport. A separate synthetic runtime intercepts a concurrent request batch. Neither result verifies live inference.
