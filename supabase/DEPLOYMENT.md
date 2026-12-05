# Supabase Edge Functions deployment

VEYROST uses two Supabase Edge Functions:

- `veyrost-auth` is the public authentication bootstrap for sign-up, sign-in, refresh and sign-out. The Supabase gateway must not require a user JWT for this function (`verify_jwt = false`).
- `veyrost-proxy` requires a valid Supabase user JWT at the gateway (`verify_jwt = true`) and routes only allowlisted external APIs. The handler also validates the authenticated role and subject.

The project reference is `ausqyjwouxfkbnzbyogf`, matching `supabase/config.toml`.

## Customer order portal

The customer portal is published at https://veyrost.is-a.dev/orders.html. The database migration creates public.orders, public.order_events and public.order_staff with Row Level Security. Each new submission creates a veyrost_ops.work_items item with task_type=customer, source_system=customer_portal, priority 95 and assigned_agent=GPT-01. The queue contains identifiers and the order reference only; customer details remain in the protected order tables.

Email/password registration supports Gmail addresses. Google OAuth requires a Google OAuth Client ID and Client Secret in Supabase Authentication → Providers → Google; follow GOOGLE-AUTH.md. No Gmail mailbox or Drive access is requested.

## Required Edge Function secrets

Set provider secrets in Supabase Dashboard → Edge Functions → Secrets, or with the Supabase CLI. Never commit secret values to this repository.

- `DEEPSEEK_API_KEY`
- `SILICONFLOW_API_KEY`
- `GOOGLE_API_KEY`
- `GOOGLE_CX`
- Optional override: `VEYROST_ALLOWED_ORIGINS=https://veyrost.is-a.dev,https://khayom1.github.io` (the same allowlist is the code default).

Supabase supplies `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEYS` automatically; the auth function reads the default publishable key and falls back to `SUPABASE_ANON_KEY` for legacy projects. The publishable key is intentionally embedded in the browser client because Supabase classifies it as safe for browser use. It is not a provider secret or service-role key.

**GitHub is deliberately not an Edge Function secret.** The current proxy supports public repository reads only and never reads or forwards a shared `GITHUB_TOKEN`. If a legacy `GITHUB_TOKEN` is still configured in Supabase, leave it in place until the new proxy has deployed successfully, then remove it from Dashboard → Edge Functions → Secrets. The current code no longer reads it; do not replace it with another shared personal token.

## Guarded GitHub Actions deployment

The repository includes a manual-only workflow: [Supabase Edge Functions production deploy](../.github/workflows/supabase-edge-functions.yml).

Before using it:

1. Restore the Supabase project in the Supabase Dashboard if it is paused.
2. In GitHub repository Settings → Environments, create an environment named `production`.
3. Configure required reviewers for that environment and restrict deployment branches to `main`.
4. Add `SUPABASE_ACCESS_TOKEN` as a secret on the `production` environment. This is a Supabase personal access token used by the CLI; it is **not** an Edge Function secret, service-role key, or GitHub token.
5. Keep provider API keys in Supabase Edge Function Secrets, not GitHub Actions.
6. Open Actions → Supabase Edge Functions production deploy, select the `main` branch, and explicitly choose `DEPLOY`. The default `NO` choice skips the deployment job.

The workflow checks out `main` without persisting a repository write token, runs `node scripts/supabase-release-check.mjs`, installs Supabase CLI `3.5.0` through `supabase/setup-cli@v3.2.0`, deploys only the two named functions, and lists the deployed functions afterward. It is not triggered by pushes or pull requests. The production environment's reviewers provide the approval gate; the workflow itself has read-only repository permissions and does not print the access token.

Deployment policy is intentional:

- `veyrost-auth`: deploy with `--no-verify-jwt` because users must be able to create a session before they have a JWT.
- `veyrost-proxy`: deploy without `--no-verify-jwt`; `supabase/config.toml` keeps gateway JWT verification enabled.
- The release preflight rejects a project-reference mismatch, changed gateway policy, missing entrypoints/tests, a shared GitHub credential in deployed runtime source, or a weakened deployment workflow.

After a successful workflow, verify sign-up/sign-in, refresh/sign-out, proxy health, configured provider calls, public GitHub repository reads, and explicit denial of private account listings and GitHub mutations. Only after the new proxy deployment succeeds should the obsolete Supabase `GITHUB_TOKEN` secret be removed.

See [the release checklist](RELEASE-CHECKLIST.md) for the operational sequence and rollback procedure.

## CLI fallback

If the GitHub Actions environment is not configured, an operator can deploy from a trusted local machine:

1. Install Supabase CLI `3.5.0` and authenticate with `supabase login`.
2. Link the project: `supabase link --project-ref ausqyjwouxfkbnzbyogf`.
3. Set the provider secrets listed above in the Supabase Dashboard or with a local gitignored `.env` file and `supabase secrets set --env-file .env`. Never commit that file or paste secret values into chat.
4. From the repository root, run `node scripts/supabase-release-check.mjs`.
5. Deploy auth: `supabase functions deploy veyrost-auth --remote=ausqyjwouxfkbnzbyogf --no-verify-jwt --yes`.
6. Deploy proxy: `supabase functions deploy veyrost-proxy --remote=ausqyjwouxfkbnzbyogf --yes`.
7. Confirm both names with `supabase functions list --remote=ausqyjwouxfkbnzbyogf` and complete the post-deployment checks above.

Do not run the proxy deployment with `--no-verify-jwt`.

## Runtime protections

Request bodies are bounded while streaming (16 KiB for auth bootstrap; 1 MiB for the proxy). Each Edge Function isolate uses a bounded 10,000-identity rate-limit map with expiry cleanup. Auth allows eight requests per minute per observed client IP; the proxy defaults to 90 requests per minute per authenticated subject. These are per-isolate abuse controls, not global quotas; provider-side limits and Supabase platform limits remain necessary. When the limiter reaches its memory cap it fails closed with HTTP 503 rather than evicting active identities and silently bypassing limits.

## GitHub access boundary

The proxy intentionally supports **public repository reads only**. It does not read or forward a shared `GITHUB_TOKEN`, does not expose `/user/repos`, and rejects GitHub write/delete methods. This prevents one Supabase-authenticated user from using a server-wide credential to read private repositories or mutate repositories on behalf of every other user. The advanced workspace labels these actions as unavailable until a real per-user GitHub OAuth flow is implemented.

## Browser behavior

The browser stores no provider API key, GitHub token, Google key, Supabase secret/service-role key, or auth password. The Supabase publishable key is public by design and is embedded in the client; the user access/refresh token exists only in page memory for the current tab. Reloading the page signs the user out and requires sign-in again.

Custom provider hosts are disabled until an explicit server-side route and secret are reviewed and added to the proxy allowlist. Gmail and Google Drive remain unavailable until OAuth consent and scopes are implemented; they are not routed through a fake API-key path.


## Customer-order table privilege acceptance

Row-level security does not replace PostgreSQL table privileges. Before accepting the customer-order release, apply migration `20261205010000_harden_customer_order_table_privileges.sql` through the guarded production migration path. It revokes broad grants from `anon` and `authenticated`, then restores only the portal operations: authenticated SELECT on `order_staff` and `order_events`, plus SELECT/INSERT/UPDATE on `orders`. It explicitly denies TRUNCATE, TRIGGER, REFERENCES and MAINTAIN.

After migration, run `supabase/verification/customer_order_privileges.sql` against the production project. It must return zero rows across 48 role/table/privilege cases. Then smoke-test customer submission, customer-owned reads, staff review and status updates. Do not widen grants to compensate for an application error; revise the explicit contract and verifier together if a genuine requirement changes.
