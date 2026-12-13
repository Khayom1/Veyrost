# VEYROST Studio — GitHub connection and release gates

> Product engineering reference. Studio is an independent product; Account is the designated identity service. See [current acceptance](ACCEPTANCE.md), [standalone development database](STANDALONE-POSTGRES.md), [native repository](NATIVE-REPOSITORY.md) and [cloud repository](CLOUD-REPOSITORY.md). The GitHub App procedure below is an optional historical integration proposal, not Studio's entire architecture, an active connection or an instruction to provision resources. Production remains gated.

The proposed company-managed GitHub integration uses a dedicated private repository, never the public VEYROST repository. The Git API must remain disabled until a dedicated installation is provisioned and an authenticated end-to-end test passes.

## Historical GitHub integration provisioning proposal (not authorized)

1. In the GitHub account, create an initialized private repository named Veyrost-Studio-Projects. Keep the main branch protected. Do not enable Actions or Pages for customer code in this repository.
2. [Open the official prefilled GitHub registration form](https://github.com/settings/apps/new?name=VEYROST%20Studio&description=Private%20source-control%20snapshots%20for%20VEYROST%20Studio%20workspaces&url=https%3A%2F%2Fstudio.veyrost.com&public=false&webhook_active=false&contents=write). Register a private GitHub App named VEYROST Studio, with repository Contents read/write and Metadata read only. Do not grant administration, Actions, workflows, organization or account access. Disable webhooks if unused. Install the app on the dedicated repository only.
3. In the Studio Worker settings configure the following bindings: STUDIO_GITHUB_APP_ID, STUDIO_GITHUB_INSTALLATION_ID, STUDIO_GITHUB_REPO_ID, STUDIO_GITHUB_REPO (owner/repository). Set STUDIO_GITHUB_PKCS8_BASE64 as a secret, containing the base64 body of the app's PKCS#8 RSA private key. Never commit the key or send it in a chat. Convert the generated key locally if it is not already PKCS#8. 
4. Verify the configured repository is private and the installation is limited to that repository. Use a dedicated test account and harmless source files to confirm MFA, cloud save, Git commit, branch isolation, no writes to default branch, and rejection of unauthenticated requests.

## Historical GitHub-backed candidate limits

- Private cloud projects: ten slots per authenticated user; 512 KiB per project at database level, 30 files at application level.
- Studio is not a general database administration console. The company database must never be exposed. Separate customer-owned databases, AI/MCP and hosting/terminal are not connected.
- Deleting a cloud project does not erase historical Git snapshots.
- No customer-supplied code executes on the application origin.
- Do not mark Studio fully released until the complete browser, CI, MFA, cloud storage and real Git integration checks have passed.

## Proposed one-click GitHub connection

After owner provisioning, the Studio user clicks Connect GitHub. If necessary, Studio opens VEYROST sign-in and resumes after MFA. The server authenticates the Studio user, verifies the GitHub App installation using a short-lived scoped installation token, checks the dedicated repository's identity, privacy and default branch, and enables the commit action only after successful verification. Users never enter GitHub tokens or choose a shared repository. This is a company-managed repository integration, not authorization to a user's own GitHub account. The GitHub App remains unregistered until the owner confirms registration in GitHub. See https://docs.github.com/en/apps/sharing-github-apps/registering-a-github-app-using-url-parameters.
