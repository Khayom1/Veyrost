# VEYROST Studio — External resource platform foundation

## Source-level metadata workspace scope
The Resources workspace defines provider templates and environment variable reference names in the current project's .veyrost/resources.json file. It supports development, staging and production configurations. Exports contain blank values only. A resource definition is not an active connection. Users must never paste actual credentials into aliases, source files, project manifests, browser storage or chats.

## Security architecture and release gates

1. **Identity and tenancy.** Issue a server-generated immutable project UUID; bind it to the verified VEYROST user and enforce ownership for every credential operation. Reusable cloud slot numbers must not identify secrets. Require MFA and recent authentication for credential changes. Delete/recreate a project with a different UUID; revoke access and erase its credentials. Verify concurrency, transfer, deletion and account removal behavior.
2. **Vault.** Use a dedicated server-side service and database, independent of the public editor, company project database and GitHub repository. The candidate encryption module uses AES-256-GCM with random 96-bit nonces and authenticated context (owner, project, environment, reference name, version and key ID). Use a KMS-managed or separately protected key hierarchy, per-tenant data encryption keys and documented rotation/recovery. No raw key or plaintext in database, logs, URLs, browser cache, analytics, exports or support systems. Store only encrypted envelopes; never return saved values to clients. Encryption alone does not provide authorization.
3. **Provider adapters.** Every adapter uses a fixed documented API host, minimal OAuth scope or narrow token, limited allowed operation and tenant-scoped resource identity. Prefer OAuth authorization and revocation; never use company credentials as a customer's identity. Never send credentials to user-supplied URLs. No arbitrary server fetch, SSH, SQL, MCP proxy or unrestricted HTTP tunnel.
4. **Runtime separation.** User code must execute only in an isolated sandbox, not the Studio control plane. Deny network by default; enforce resource/time limits, outbound destination restrictions, DNS/IP validation and redirect handling. Credentials may only be injected into a specific authorized operation, not exposed to the editor or unrelated services. A malicious dependency or user code could exfiltrate injected secrets; use scoped service identities and operation brokers rather than environment-wide injection where possible.
5. **Operations.** Quotas, rate limits, replay protection, independent security audit, secret rotation/revocation, redacted audit logs, incident response, backup/restore and delete verification are mandatory before activation. Separate environments and require explicit consent before actions with cost, write access or public deployment. Do not auto-provision external resources.
6. **Release order.** Validate metadata UI and exports; implement stable project ownership; provision isolated vault and key management; test with synthetic credentials; authorize one provider read-only end-to-end; extend individual adapters; independently audit runtime and egress policy; enable only approved features. Each stage fails closed.

## Not verified as live
Vault encryption primitives and database schema are candidates only. There is no secret input endpoint, no active vault database, no arbitrary external network connection, no SSH, no SQL runner, no compute runtime, no AI agent and no automatic deployment. See [resource admission](RESOURCE-ADMISSION.md) and [acceptance](ACCEPTANCE.md) for later isolated work; no provider activation follows from this document.

References:
https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html
https://developers.cloudflare.com/workers/configuration/secrets/
https://developers.cloudflare.com/secrets-store/
