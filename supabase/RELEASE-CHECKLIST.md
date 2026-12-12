# Supabase production release checklist

Use this checklist for the two Edge Functions only. The canonical public website is served by Cloudflare Workers at https://veyrost.com. Legacy GitHub Pages remains transitional until the real-account Auth cutover passes. Neither website deployment proves that Supabase functions were deployed.

## Customer order portal

- [ ] Reconcile the customer-order migration by name and schema, not filename alone: the tracked file is `20261204230000_create_customer_order_portal.sql`, while the live migration history reports `20261204183130 create_customer_order_portal`. Verify the actual schema and migration history before any migration push; do not automatically replay, rename or repair applied migrations.
- [ ] Confirm RLS is enabled on public.orders, public.order_events and public.order_staff.
- [ ] Confirm customers can read only their own orders and event history.
- [ ] Confirm only order_staff users can read all orders or update order status.
- [ ] Before publishing the order-pause website, apply the reviewed `ORDER-INTAKE-PAUSE.sql` to an isolated database and verify the insert guard for anonymous, authenticated and privileged roles, with existing reads, updates, replies and records preserved. Production application requires separate approval; confirm the guard is active before declaring order intake closed.
- [ ] Verify email signup/confirmation and Google OAuth after provider credentials are configured.

## Before deployment

- [ ] Confirm the intended release is committed to `main`.
- [ ] Review the source diff for `supabase/functions/veyrost-auth/`, `supabase/functions/veyrost-proxy/`, shared helpers, and `supabase/config.toml`.
- [ ] Confirm `veyrost-auth` has `verify_jwt = false` and `veyrost-proxy` has `verify_jwt = true`.
- [ ] Confirm the proxy contains no shared GitHub token or app private key and that public-read-only GitHub behavior remains covered by Deno tests.
- [ ] Restore the Supabase project in the Dashboard if it is paused.
- [ ] Confirm the GitHub `production` environment restricts deployments to `main` and has required reviewers configured.
- [ ] Confirm the environment contains `SUPABASE_ACCESS_TOKEN`. Never print or copy its value into workflow logs.
- [ ] Confirm provider secrets are configured in Supabase Edge Function Secrets: `DEEPSEEK_API_KEY`, `SILICONFLOW_API_KEY`, `GOOGLE_API_KEY`, and `GOOGLE_CX` as required by the enabled providers.

## Deploy

1. Open Actions → **Supabase Edge Functions production deploy**.
2. Select `main`.
3. Select `DEPLOY` (the default `NO` choice skips the job).
4. Approve the `production` environment deployment when GitHub requests reviewer approval.
5. Confirm the preflight passes before the CLI deployment steps run.
6. Confirm both deploy steps and the final function-list verification pass.

The workflow pins Supabase CLI `3.5.0`. It deploys `veyrost-auth` with `--no-verify-jwt` and deploys `veyrost-proxy` with gateway JWT verification enabled by `supabase/config.toml`. Do not add `--no-verify-jwt` to the proxy command.

## After deployment

- [ ] Confirm `veyrost-auth` and `veyrost-proxy` both appear in the Supabase function list.
- [ ] Test sign-up and sign-in with a non-production test account.
- [ ] Test refresh and sign-out; confirm no password is returned to the browser.
- [ ] Test proxy health with a valid authenticated session.
- [ ] Test each configured provider route without exposing provider keys in browser requests or logs.
- [ ] Confirm public GitHub repository GET requests work without an Authorization header being forwarded.
- [ ] Confirm `/user/repos`, private-account access, GitHub mutations and sensitive repository routes are denied.
- [ ] Confirm disallowed origins, unsupported methods, oversized request bodies and rate-limit responses fail closed.
- [ ] Only after the new proxy deployment succeeds, remove any legacy Supabase `GITHUB_TOKEN` secret. The current source does not read it; do not replace it with a shared personal token.
- [ ] Record the workflow URL, deployed main SHA, reviewer approval and smoke-test outcome in the release record.

## Partial deployment or failure

Supabase deploys the two functions separately; the workflow is not an atomic transaction. If auth deploys but proxy deployment or function listing fails:

- Do not remove the legacy Supabase `GITHUB_TOKEN` secret yet.
- Inspect the failed workflow step and Supabase function logs.
- Correct the issue on `main`, rerun the preflight and dispatch the workflow again.
- Do not assume that a successful auth step means the proxy has been updated.

## Rollback

Rollback is a forward-only source change on `main`, followed by the same guarded deployment workflow:

1. Identify the exact main commit that introduced the faulty deployment behavior.
2. Inspect the proposed revert diff before committing it.
3. Verify the resulting source still keeps `veyrost-proxy` JWT verification enabled, the public-read-only GitHub boundary, bounded request bodies, and bounded rate limiting.
4. Never restore a shared `GITHUB_TOKEN` or any other credential shared across users. If a safe revert would reintroduce that design, do not deploy it; repair forward instead.
5. Commit the reviewed rollback to `main`, run all CI checks, and dispatch the production workflow with `DEPLOY`.
6. Repeat the post-deployment checks. Keep the legacy token removed once the secure proxy is confirmed deployed.

A workflow failure or a successful GitHub Pages deployment is not evidence that Supabase production functions have been updated.

## Production evidence and remaining release gates

Recorded 2026-12-07 from the linked production project and GitHub public smoke checks, not from a real customer session:

- Both Edge Functions are active: `veyrost-auth` (gateway JWT verification disabled by design) and `veyrost-proxy` (gateway JWT verification enabled).
- Production public smoke passed; it does not substitute for authenticated browser and email delivery tests.
- Migration history differs from some tracked filenames. Reconcile all differences in an isolated database before any blanket migration push.
- Keep production credentials, customer data and database exports out of GitHub and CI artifacts. Obtain an encrypted, access-controlled backup and prove restoration in a separate environment before a destructive change or public commercial launch.
- Real-account gate remains open: email registration, OTP/resend, recovery, Google OAuth, customer order lifecycle and two-account ownership isolation. Use dedicated test identities; record pass/fail only, never codes or session tokens.
- Do not retire the legacy callback or change GitHub visibility until the real-account gate and deployment rollback evidence are confirmed.
