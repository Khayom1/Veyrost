# VEYROST isolated hosting — P0 boundary

Status: control-plane gate is implemented; external hosting provider account is NOT connected. The pilot artifact is an offline demo, not a production release or the live Add Cars marketplace.

## Architecture

* VEYROST portal remains a developer beta. Do not operate a commercial hosting service on GitHub Pages or is-a.dev.
* Each hosted application gets a distinct Cloudflare Pages project/origin (proposed format `veyrost-p-<random 16 lowercase alphanumeric characters>.pages.dev`). Production commercial custom domains require a separate eligible domain and the owner's authorization. Never share the portal browser origin, auth storage, publishable key, or service-role key with a customer app.
* Offline preview contains synthetic data only. The initial packaging profile builds Add Cars demo with network access forbidden by CSP. Private previews require an authenticated separate preview host; the current pilot is public synthetic demo only.
* After the owner approves the exact preview version, the operator reviews and deploys an isolated production bundle. Dynamic apps require independent backend resources, authorization, quotas and recovery; no shared Supabase backend is automatically provisioned by this static pilot.
* Record a real provider deployment ID, exact source commit, artifact digest, actual URL, approved version and source path in the private hosting deployment registry using a trusted server-side operation. No client or moderator browser can create that evidence. Only attest after checking provider identity, live response, artifact, isolation, access control and quotas. Evidence expires for publication after 24 hours. A fabricated or demo-only record must never be used as production evidence.
* The moderator can then complete the order; only approved reports with customer consent are public. Existing completed Add Cars is legacy; do not reclassify it as isolated hosting.

## Package (no provider credentials needed)

Run from repo root: `node scripts/hosting-package.mjs add-cars-demo /tmp/veyrost-demo <40-character-git-commit>`. Use a fresh output directory outside the repo. The output is a minimal offline static site, not the portal tree. The release.json includes SHA-256 per file and a deterministic manifest digest. It is safe to use as a demo; it must NOT be attested as live product.

## Provider activation (blocked until authorized account connection)

An authorized account owner must provision a separate Cloudflare Pages project, confirm provider terms and capacity, and arrange a scoped deployment credential through a trusted secret store, not chat or GitHub files. See https://developers.cloudflare.com/pages/how-to/use-direct-upload-with-continuous-integration/ . Test an isolated non-commercial pilot before changing DNS. No paid resources are enabled by this repo. Do not move the existing domain or disable the current site until the replacement is verified. For commercial operation use a domain whose terms allow it.

## Outstanding

Provider provisioning, verified live isolated pilot, private preview access, automated provider attestation, production backend isolation and billing/egress safeguards, suspension/rollback and independent recovery. The SQL release guard is a fail-closed control, not a hosting provider.
