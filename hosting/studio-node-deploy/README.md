# VEYROST Studio: single dedicated Node host

This package runs the existing authenticated Studio team runtime as an internal Node service. It does not own the public guest origin, publish profiles or grant Git access. It does not create or deploy a host, migrate a database, enable OAuth, or advertise production readiness.

## Release gates

- A reviewed, active Account registration for the exact redirect `https://studio.veyrost.com/auth/callback`, verified sessions and private revocation/entitlement wiring. The existing Account pilot intentionally does not authorize the live project. Do not weaken it, set a local issuer, or translate a cookie manually.
- A current, pinned Node 24 release. Use the locked dependency at `hosting/studio-synthetic-runtime`: run `npm ci --ignore-scripts --omit=dev --prefix hosting/studio-synthetic-runtime` at build time. The launch does not download dependencies. Copy the reviewed tree to the protected, root-managed application directory on the target. Do not give the service user source write access.
- One Linux instance running under a dedicated non-root `veyrost-studio` account. Prepare `/var/lib/veyrost-studio-node` as a private persistent, encrypted local volume with `0700` protection, plus protected swap and backed-up state. Validate the actual mount and restore; the application does not encrypt SQLite or prove the host is encrypted. Use a single writer; no shared filesystem, replicas or scale-to-zero. If continuity after restoring an older snapshot is doubtful, invalidate Account approvals before routing; never restore grants or active sessions blindly.
- An isolated Studio PostgreSQL 17 instance with the reviewed schemas applied and two restricted logins explicitly activated: `studio_collab_runtime_backend` and `studio_identity_login_backend`. The original Git backend remains NOLOGIN. Both use TLS with a trusted CA and explicit pg channel binding; PgBouncer/other proxies must preserve actual peer identity and compatibly support the protocol. No DB owner credential goes into this service. The optional personal feature needs its independently reviewed SQL migration and release gate.
- Private edge routing for the exact paths in `studio/team-runtime.mjs`, forwarding the canonical Host and preserving cookies separately. Loopback HTTPS is not the public TLS endpoint. Do not route root, monitor, private revocation or operator paths from the internet. Preserve the preexisting public worker/guest path for everything else. Bind neither service to a publicly reachable socket.

## Operator wiring

Install the service definition only after a reviewed host and deployment approval. The unit references credential files; it contains none. Use systemd encrypted credentials for passwords and the HTTPS private key, managed by the operator, and supply the canonical, protected Account bridge module outside the repo. Unit references and StateDirectory semantics follow [systemd.exec](https://www.freedesktop.org/software/systemd/man/latest/systemd.exec.html); see [Node v24 SQLite docs](https://nodejs.org/download/release/latest-v24.x/docs/api/sqlite.html) for the library used by the local durable flow store. Review filesystem journal/backup access as part of the storage boundary.

Required standard credentials:

| Name | Contents |
| --- | --- |
| `registration.json` | Exactly `clientId` (registered UUID), `issuer` (public HTTPS Auth origin plus `/auth/v1`), `dbHost`, `dbPort`, `appPort`, `healthPort`, `bridgeModule` (protected absolute path), `enablePersonal` (boolean, prefer false until ready) |
| `pg-ca.pem`, `https-cert.pem`, `https-key.pem` | Independently approved trust root and private upstream HTTPS certificate/key |
| `identity-password`, `team-password` | Distinct secrets for the two fixed restricted logins |

The bridge is an **operator-installed trusted capability**, never selected by a network client or ordinary user. The package now includes a [typed private mTLS transport and operator adapter](../studio-authority/README.md); the verified Account authority, registry, policy and private trust material must still come from the operator. Its factory `createStudioAuthorityBridge({issuer,clientId,origin})` must bind the reviewed registration and return:

- `readyToServe({signal})`: an explicit release assertion for this registration, transport and storage boundary, not a magic dev/test flag.
- `ready({signal})`: current non-mutating private Account control plane check; receives no private app data. Honor its deadline; never cache user/session/entitlement results.
- `verify(request)`: reviewed private Account receipt verification. Accept the fixed, typed server call only. No generic forwarding; never pass a browser cookie or DB credentials; no public verifier service.
- `attach({revoke},{signal})`: attach strict trusted revocation binding only; detach callback must stop/drain accepted operations. No internet-accessible control routes or grants from app users.
- `workspaceEligibility({issuer,clientId,subject})`: return literal true only after the reviewed product eligibility decision for that Account. The actual gateway requires verified OAuth, live recent MFA and consent before assigning only the workspace permission. The deployment provides no administrative grant method and no repository fallback.
- `admit(request,scope)`, `requestIdentity(request)`, `consume(budget)`: use trusted ingress context and bounded budgets, never a claimed user ID/IP header. If no trusted per-client signal is available, impose a conservative global budget, not arbitrary client attribution.

If any bridge capability, readiness, DB role or volume is unavailable, leave public guest behavior unchanged. The supplied launcher cannot satisfy production Account from a local fixture.

## Readiness, deployment and rollback

- Private health listener: `http://127.0.0.1:<configured healthPort>/livez` (process) and `/readyz` (recent restricted database, private Account and store checks; empty `204` or `503`). Send the matching loopback Host. Web and monitor ports are separate. Do not route until readiness plus actual two-account end-to-end operator acceptance pass. Liveness does not prove the site can sign someone in.
- During release, keep a reversible edge rule, exact source fingerprint and protected backup. On rollback, remove the edge rule **first**, stop the app orderly, verify its drain and retain all data. Rotate or deactivate restricted connections only after verified drain. Never automatically drop a database, directory, grant, organization, or project. Keep service secrets out of logs at both edge and host.
- Offline checks: `node --test tests/studio-node-deploy.test.mjs`; then `bash scripts/studio-node-deploy-smoke.sh` with PostgreSQL 17/openssl and the locked pg driver installed. The latter starts a new temporary database, proves real TLS transport and actual subprocess startup, confirms durable flow storage and extends no authenticated trust to any synthetic fixture. It neither simulates a successful production login nor proves encrypted disks or provider readiness.

### Optional company journey on the actual operator launcher (disposable only)

In a reviewed test checkout, with the smoke prerequisites above plus Playwright and Chromium, run:

```sh
STUDIO_QA_OPERATOR_COMPANY=1 STUDIO_QA_OPERATOR_READING_TIME=1 \
STUDIO_QA_TEAM_HELP=1 STUDIO_QA_EXPECT_LIVE_CHAT=1 \
  bash scripts/studio-node-deploy-smoke.sh
```

Set `STUDIO_CHROMIUM_PATH` if the local Chromium executable is not at the default path. The test includes the signed write/restart proof below. It then signs in separate synthetic founder, teammate and unrelated accounts, passing the browser requests through the canonical edge and the actual restarted Node child. It exercises private organization creation, an invitation, project/task assignment, Help and group chat, and checks that the guest home is unchanged and non-team private routes are not mounted. The reading-time option pauses for 15 seconds between four simulated user decisions; omit it for the unpaced stress case. It does not change application request limits, timers or authentication. The independent baseline `tests/account-product-client.test.mjs` checks that over-limit requests fail closed. Personal projects stay off. This is not a systemd host test, a hosted Account login, or the release-required two-real-account operator qualification.

### Verify a live write before restarting an isolated candidate

Run `STUDIO_QA_GRACEFUL_WRITE=1 bash scripts/studio-node-deploy-smoke.sh` with the same locked Node/pg/OpenSSL/PostgreSQL requirements. Only the ephemeral restricted database receives a write. The real launcher, private edge and Account mTLS transport perform a signed synthetic OAuth flow; a fixture pauses the second live Account receipt after the restricted SQL INSERT. SIGTERM must hold new ingress immediately, let that admitted command reach COMMIT and return HTTP 200, and stop cleanly. A fresh process then proves the original private session and exactly one matching authorized organization persisted. No hosted Account or provider is contacted.

On a real rollout, stop new protected ingress first. Accept successful drain only after the process exit and drain evidence, then change credentials or release its protected storage according to the approved plan. This check proves normal SIGTERM with a responding client, not SIGKILL, an exceeded supervisor stop limit, power loss, an indefinitely blocked downstream, or a lost acknowledgement. Treat interrupted or unacknowledged operations as unknown and reconcile from current private state before retrying. Keep guest traffic unchanged.
