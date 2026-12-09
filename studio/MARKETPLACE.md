# VEYROST Studio — GitHub Marketplace release dossier

**Status: not registered, not submitted.** This document is preparation, not a published listing. Do not claim that installation, private source browsing, or GitHub Marketplace availability is live before the release checks pass.

## Listing draft (English)

**Name:** VEYROST Studio

**Short description:** A browser-based developer workspace for organizing and editing source files.

**Proposed category:** Developer tools (choose the corresponding category offered by GitHub).

**Pricing:** Free with resource limits; no paid plan currently offered.

**Description:** VEYROST Studio brings a file editor, project templates, search and replace, local diagnostics and ZIP/JSON export into one workspace. The public GitHub App is designed to let a developer authorize selected repositories using GitHub's standard installation and authorization flow. Authorized repository browsing is read-only in this implementation. It does not execute repository code. Private cloud projects use a separate VEYROST account with MFA; the public app does not use the company's private repository credentials.

**Website:** https://studio.veyrost.com

**Privacy, support, terms:** verify the official VEYROST privacy, support and terms pages cover Studio's GitHub authorization, source-file handling, deletion, retention and data transfers before submission. Use valid contact details approved by the owner.

## Registration and release
- Public App manifest: github-public-app.manifest.json. Register on the owner's GitHub account, not on a customer's account. App names must be available.
- Registration form: https://github.com/settings/apps/new?name=VEYROST%20Studio&description=Browser-based%20developer%20workspace%20for%20authorized%20GitHub%20repositories&url=https%3A%2F%2Fstudio.veyrost.com&callback_urls%5B%5D=https%3A%2F%2Fstudio.veyrost.com%2Fgithub%2Fcallback&setup_url=https%3A%2F%2Fstudio.veyrost.com%2Fgithub&setup_on_update=true&public=true&webhook_active=false&contents=read
- Keep the company-managed private App separate. No organization administration, workflow, billing or all-repository access is requested by this public implementation.
- Configure only server-side bindings: STUDIO_PUBLIC_GITHUB_CLIENT_ID, STUDIO_PUBLIC_GITHUB_CLIENT_SECRET, STUDIO_PUBLIC_GITHUB_SLUG, STUDIO_PUBLIC_SESSION_KEY (random 32-byte base64url AES key). Never send secrets in chat or commit them.
- Verify an authorized user's selected repositories, unauthorized repository denial, OAuth state/PKCE, session expiration, logout, revoked access, and read-only file access in an isolated deployment. Keep public writing disabled until branch/PR permission checks, concurrent writes and authorization tests are implemented.
- Prepare the actual app logo, feature card and screenshots from a verified working installation. Do not use mock screenshots to imply that an unavailable feature is live.
- Complete the Marketplace plan-change webhook (HMAC verification, replay/idempotency handling, event persistence) and free-plan lifecycle tests. The public registration template deliberately leaves webhooks disabled until that receiver exists; it is not a Marketplace submission configuration.
- Obtain the owner's approval of the listing and submit it only after successful installation and end-to-end testing. GitHub controls publication and search visibility.

Official references:
https://docs.github.com/en/apps/github-marketplace/creating-apps-for-github-marketplace/requirements-for-listing-an-app
https://docs.github.com/en/apps/github-marketplace/listing-an-app-on-github-marketplace/drafting-a-listing-for-your-app
https://docs.github.com/en/apps/sharing-github-apps/registering-a-github-app-from-a-manifest
