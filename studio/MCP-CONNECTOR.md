# VEYROST Studio MCP connector — candidate, not connected

Goal: allow a user to connect ChatGPT or another compatible MCP client to their explicitly selected Studio cloud project, independently of GitHub. Proposed resource URL: https://studio.veyrost.com/mcp (not deployed by this PR).

## Implemented candidate
- Isolated HTTP JSON-RPC resource-server factory for supported 2025 MCP versions, tool discovery, OAuth protected-resource metadata, token verification delegation and six tools: project metadata, file listing, bounded file reads, literal code search and non-persisting single-file and atomic multi-file change validation.
- The broker contract requires independently authenticated, audience-bound, short-lived, revocable MFA grants and one immutable project identity. No tool accepts arbitrary owner/project IDs or forwards arbitrary network requests. Every data response verifies the returned project belongs to that grant. All tools are read-only; preview does not save a proposed file.
- No credentials, database migrations, new service, live routes or account connections are installed. Device-only data cannot be accessed remotely. Conservative preflight does not detect every secret; the user must explicitly consent to sharing source.

## Required before deployment
1. Provision an OAuth 2.1 authorization server that supports PKCE S256, resource/audience binding, exact client registration and redirect validation, per-project consent and revocation. Publish authorization server metadata; test with the actual ChatGPT connection settings. Never reuse a broad VEYROST account token as an MCP grant.
2. Implement the separate broker with server-side revocation and live ownership/MFA checks on every operation. Use a narrowly scoped project data interface with RLS and no broad service-role exposure; confirm the immutable project ID migration and deletion/recreation behavior. Add rate limits, audit metadata without source/tokens, body quotas, and cross-tenant/revocation tests.
3. Independently review transport compatibility using MCP Inspector and a staging ChatGPT connection. Deploy only after authorization, privacy review, negative tests, abuse protection and rollback verification.
4. Add durable change proposals, user-visible diffs and explicit approval, with atomic revision comparison, version history and rollback. Then implement branches, commits, pull requests and issues against real cloud-native repository state. None of these write capabilities are currently active.
5. Full GitHub-style capabilities, collaboration, shell execution and deployments remain future gated work. Never grant a model unrestricted company access or execute user code in the control plane.

References: https://developers.openai.com/plugins/build/auth ; https://developers.openai.com/plugins/deploy/connect-chatgpt ; https://modelcontextprotocol.io/specification/2025-11-25 .

## ChatGPT custom MCP compatibility
The candidate supports mixed authentication discovery: initialization, ping and tool schemas disclose no project data and require no token; every tool invocation requires OAuth with the declared scope. Missing/invalid grants and insufficient scope return tool-level authentication challenges with `resource_metadata`, `error`, `error_description` and scope. Atomic proposal preview supports create/replace for up to ten files and 64 KiB total proposed source, without saving or deleting anything. The source and all workspace limits are validated before success. Still requires a real issuer and broker. Do not configure a no-auth connection to private data. References: https://developers.openai.com/api/docs/guides/custom-mcp-server ; https://developers.openai.com/plugins/build/auth .

## Live grant broker candidate
`mcp-grant-broker.mjs` binds a verified access token to an immutable project through a separate, explicit consent record. It rejects wrong issuer/audience/client/session, unknown scopes, expired grants, revoked sessions/tokens, deleted or foreign projects and copied/forged in-process grant objects. A data read rechecks the authorization within the storage adapter's required transaction; it does not trust a prior consent check alone. The trusted token signature verifier and database-backed authorization adapter still must be implemented and verified; this module does not issue tokens or create consent by itself. Use a separate reviewed authorization implementation, not broad account tokens. Supabase's documented OAuth scopes are currently limited; no native OAuth configuration or hook has been changed. Never log tokens or source.
