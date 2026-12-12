# Workers Builds: validate and upload, never publish

Cloudflare connects only to `Khayom1/Veyrost` on `main`. Builds for other branches and public version previews must stay disabled.

| Setting | Value |
| --- | --- |
| Worker | `veyrost-production` |
| Root | Repository root |
| Build | `sh scripts/cloudflare-checked-version.sh build` |
| Upload | `sh scripts/cloudflare-checked-version.sh upload` |

The build checks the exact checked-out Git commit, constructs the allowlisted static artifact outside the checkout, and packages only the Worker entry point and required modules. Before build completion and again before upload or dry-run, the verifier independently reconstructs the static artifact from the exact Git commit and checks all asset bytes, Worker modules, source marker, configuration and package inventory. Modified files, unexpected files, symlinks, shared file links and preview-enabled configuration are rejected. The upload uses `wrangler versions upload`. It does not activate a deployment or route any normal traffic to the resulting version.

Treat the build as failed unless the release checks pass and a non-active version tagged with the exact Git SHA appears in Cloudflare. Do not substitute `wrangler deploy`, enable public preview URLs, or serve the repository directory as static assets.

A human-approved release is separate: verify the current live version and the candidate, test the candidate before shifting traffic, and retain the last known good version for rollback. Confirm production traffic, the canonical HTTPS routes, and account and order functions after promotion. Do not test restore against production data.

## Local configuration inventory

The root `.env.example` documents the existing environment names without real values. It is not a shared deployment configuration. Keep Studio Worker secrets, Supabase Edge Function secrets and GitHub production-environment credentials in their separate stores. Never pass the entire example to a provider; copy only the keys appropriate for an isolated environment. The `ASSETS` static asset binding and optional `STUDIO_MARKETPLACE_DB` D1 binding are provider bindings, not dotenv values. No feature or paid resource is activated by the example.
