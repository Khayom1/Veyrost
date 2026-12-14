# VEYROST isolated hosting — P0 boundary

> Historical isolated hosting pilot / engineering runbook. This is not the corporate website architecture or an active customer-hosting offer. New custom orders remain paused. The corporate host and independent Account/product boundaries are defined in [company status](../PROJECT-STATUS.md). No pilot provisioning or DNS change is authorized by this record. Freshness note (14 December 2026): pilot details and provider availability below are historical and may have changed. Current approved architecture and independently verified provider/deployment evidence can clarify the applicable boundary. This runbook does not assign work.

Status: the Cloudflare account and an isolated Pages pilot exist. The pilot artifact is an offline demo, not a production release or the live Add Cars marketplace. No verified customer production deployment exists. The provider-independent gate is in `release-policy.mjs`; it is a preflight, not a DNS provisioner or an attestation.

## Architecture

* The VEYROST portal is served by Cloudflare at https://veyrost.com; GitHub is source/version control, not a commercial hosting provider. Do not re-enable retired hosting or publish new projects on retired domains. Preserve existing corporate account access during the verified migration.
* Each hosted application gets a distinct Cloudflare Pages project/origin (proposed format `veyrost-p-<random 16 lowercase alphanumeric characters>.pages.dev`). The earlier pilot proposed commercial customer sites under veyrost.com; that proposal is superseded. The approved company boundary reserves veyrost.com for the corporate site and company-controlled product subdomains. Customer-hosted content requires a separately verified namespace isolated from the company and Account cookies; no customer hostname or production hosting offer is authorized here. Any future commercial deployment depends on its own verified isolation, provider terms, recovery, quotas and explicit owner approval. Keep reserved platform names and DNS unallocated. Never bind the portal Worker to a project hostname. Never share the portal browser origin, auth storage, publishable key, or service-role key with a customer app.
* Offline preview contains synthetic data only. The initial packaging profile builds Add Cars demo with network access forbidden by CSP. Private previews require an authenticated separate preview host; the current pilot is public synthetic demo only.
* After the owner approves the exact preview version, the operator reviews and deploys an isolated production bundle. Dynamic apps require independent backend resources, authorization, quotas and recovery; no shared Supabase backend is automatically provisioned by this static pilot.
* Record a real provider deployment ID, exact source commit, artifact digest, actual URL, approved version and source path in the private hosting deployment registry using a trusted server-side operation. No client or moderator browser can create that evidence. Only attest after checking provider identity, live response, artifact, isolation, access control and quotas. Evidence expires for publication after 24 hours. A fabricated or demo-only record must never be used as production evidence.
* The moderator can then complete the order; only approved reports with customer consent are public. Existing completed Add Cars is legacy; do not reclassify it as isolated hosting.

## Package (no provider credentials needed)

Run from repo root: `node scripts/hosting-package.mjs add-cars-demo /tmp/veyrost-demo <40-character-git-commit>`. Use a fresh output directory outside the repo. The output is a minimal offline static site, not the portal tree. The release.json includes SHA-256 per file and a deterministic manifest digest. It is safe to use as a demo; it must NOT be attested as live product.

## Provider activation (blocked until production readiness)

The existing authorized Cloudflare account has an isolated pilot. A production project must be separate from the portal and pilot, with scoped deployment credentials in a trusted secret store, not chat or GitHub files. A trusted backend/operator must verify provider evidence and enforce the preflight before adding the exact custom domain. The existing database gate still accepts only verified Pages origins; custom-domain completion must remain blocked until the database attestation contract is explicitly extended and verified. See https://developers.cloudflare.com/pages/how-to/use-direct-upload-with-continuous-integration/ . Test an isolated non-commercial pilot before changing DNS. No paid resources are enabled by this repo. Do not move the existing domain or disable the current site until the replacement is verified. For commercial operation use a domain whose terms allow it.

## Outstanding

Provider provisioning, verified live isolated pilot, private preview access, automated provider attestation, production backend isolation and billing/egress safeguards, suspension/rollback and independent recovery. The SQL release guard is a fail-closed control, not a hosting provider.
