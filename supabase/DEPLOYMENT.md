# Supabase Edge Functions deployment

This deployment uses two functions:

- veyrost-auth: public authentication bootstrap only (sign-up, sign-in, refresh, sign-out). It does not read provider secrets.
- veyrost-proxy: requires a valid Supabase user JWT (verify_jwt = true) and routes only allowlisted external APIs.

## Required Edge Function secrets

Set these in Supabase Dashboard → Edge Functions → Secrets, or with the Supabase CLI. Never commit values to this repository.

- DEEPSEEK_API_KEY
- SILICONFLOW_API_KEY
- GITHUB_TOKEN — use a fine-grained token restricted to only the repositories and permissions Veyrost needs.
- GOOGLE_API_KEY
- GOOGLE_CX
- Optional override: VEYROST_ALLOWED_ORIGINS=https://veyrost.is-a.dev,https://khayom1.github.io (the same allowlist is the code default).

Supabase supplies SUPABASE_URL and SUPABASE_PUBLISHABLE_KEYS automatically; the auth function reads the default publishable key and falls back to SUPABASE_ANON_KEY for legacy projects. The publishable key is intentionally embedded in the browser client because Supabase classifies it as safe for browser use. It is not a provider secret or service-role key.

## CLI deployment

1. Restore the paused Supabase project in the Supabase Dashboard.
2. Install the current Supabase CLI and authenticate: supabase login.
3. Link the project: supabase link --project-ref bgfcpnlxztziigrsyuqp.
4. Add the secrets above in Dashboard → Edge Functions → Secrets, or create a local gitignored .env file and run supabase secrets set --env-file .env. Never commit that file or paste secret values into chat.
5. Deploy auth without gateway JWT validation: supabase functions deploy veyrost-auth --no-verify-jwt.
6. Deploy the proxy with JWT validation enabled: supabase functions deploy veyrost-proxy.
7. Confirm both functions are deployed and test sign-up/sign-in, proxy health, DeepSeek, SiliconFlow, GitHub, Google Search and Jina Reader.

veyrost-proxy validates the user role and subject again inside the handler. Request bodies are bounded while streaming (16 KiB for auth bootstrap; 1 MiB for the proxy), and each Edge Function isolate uses a bounded 10,000-identity rate-limit map with expiry cleanup. Auth allows eight requests per minute per observed client IP; the proxy defaults to 90 requests per minute per authenticated subject. These are per-isolate abuse controls, not global quotas; provider-side limits and Supabase platform limits remain necessary. When the limiter reaches its memory cap it fails closed with HTTP 503 rather than evicting active identities and silently bypassing limits.

## GitHub access boundary

The proxy intentionally supports **public repository reads only**. It does not read or forward a shared `GITHUB_TOKEN`, does not expose `/user/repos`, and rejects all GitHub write/delete methods. This prevents one Supabase-authenticated user from using a server-wide credential to read private repositories or mutate repositories on behalf of every other user. The advanced workspace labels these actions as unavailable until a real per-user GitHub OAuth flow is implemented.

If a legacy `GITHUB_TOKEN` was previously configured in Supabase Edge Function Secrets, remove it from the Supabase Dashboard: the current code no longer reads it. Do not replace it with another shared personal token.

## Browser behavior

The browser stores no provider API key, GitHub token, Google key, Supabase secret/service-role key, or auth password. The Supabase publishable key is public by design and is embedded in the client; the user access/refresh token exists only in page memory for the current tab. Reloading the page signs the user out and requires sign-in again.

Custom provider hosts are disabled until an explicit server-side route and secret are reviewed and added to the proxy allowlist. Gmail and Google Drive remain unavailable until OAuth consent and scopes are implemented; they are not routed through a fake API-key path.
