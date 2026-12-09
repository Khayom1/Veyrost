# VEYROST Studio — GitHub connection and release gates

Studio uses a dedicated private repository, never the public VEYROST repository. The Git API must remain disabled until a dedicated installation is provisioned and an authenticated end-to-end test passes.

## Owner provisioning

1. In the GitHub account, create an initialized private repository named Veyrost-Studio-Projects. Keep the main branch protected. Do not enable Actions or Pages for customer code in this repository.
2. Register a private GitHub App named VEYROST Studio, with repository Contents read/write and Metadata read only. Do not grant administration, Actions, workflows, organization or account access. Disable webhooks if unused. Install the app on the dedicated repository only.
3. In the Studio Worker settings configure the following bindings: STUDIO_GITHUB_APP_ID, STUDIO_GITHUB_INSTALLATION_ID, STUDIO_GITHUB_REPO_ID, STUDIO_GITHUB_REPO (owner/repository). Set STUDIO_GITHUB_PKCS8_BASE64 as a secret, containing the base64 body of the app's PKCS#8 RSA private key. Never commit the key or send it in a chat. Convert the generated key locally if it is not already PKCS#8. 
4. Verify the configured repository is private and the installation is limited to that repository. Use a dedicated test account and harmless source files to confirm MFA, cloud save, Git commit, branch isolation, no writes to default branch, and rejection of unauthenticated requests.

## Current limits

- Private cloud projects: ten slots per authenticated user; 512 KiB per project at database level, 30 files at application level.
- Studio is not a general database administration console. The company database must never be exposed. Separate customer-owned databases, AI/MCP and hosting/terminal are not connected.
- Deleting a cloud project does not erase historical Git snapshots.
- No customer-supplied code executes on the application origin.
- Do not mark Studio fully released until the complete browser, CI, MFA, cloud storage and real Git integration checks have passed.