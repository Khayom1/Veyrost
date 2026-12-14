# Disposable Studio runtime acceptance

This is a one-shot packaging candidate for the existing native Git acceptance.
It does not serve Studio, enroll an Account identity, connect to Neon, accept
customer input, or activate a production login. All database credentials and
Git content are generated synthetic fixtures. Completion is not evidence of a
production host, a durable free allocation, or recovery of an owner backup.

## Image and isolated local execution

Build only from a clean reviewed commit. Do not add a secret, database URL,
archive, volume or customer file to the build or run. The Dockerfile copies only
public source and locks its JavaScript dependency. Its base image,
PostgreSQL 17.12 package and official Node 22.23.5 archive are pinned. The Node
archive is verified against the release's SHA-256 for amd64 or arm64 before
extraction; unsupported architectures fail. Record the resulting image ID, source
inventory digest and installed package versions with the source commit.

```bash
git diff --exit-code HEAD
git rev-parse HEAD
docker build --file hosting/studio-synthetic-runtime/Dockerfile \
  --tag veyrost-studio-synthetic .
docker image inspect --format '{{.Id}}' veyrost-studio-synthetic
docker run --rm --network none --read-only --cap-drop ALL \
  --security-opt no-new-privileges --pids-limit 128 --cpus 1 --memory 1g --memory-swap 1g \
  --tmpfs /tmp:rw,noexec,nosuid,nodev,size=384m \
  veyrost-studio-synthetic
```

The five-minute PID 1 deadline bounds startup, PostgreSQL and real Git clients.
The runtime runs as `postgres`, rejects inherited Node injection settings before
preflight, clears inherited configuration, uses no-new-privs,
and prints only runtime versions, a source digest and test assertions. The
existing fixture verifies TLS/SCRAM, canonical object IDs and binary history,
two-owner isolation, live session denial, quotas, CAS rollback and privilege
drift. A timeout or missing process control is failure, never a skipped test.

## Conditional Railway execution

Before **any** provider creation, read current billing, actual allowance,
workspace limits and service inventory. A trial is temporary. An advertised
Free plan is not proof that this account can create another isolated project.
The 2026-12-14 attempt to create a separate private project was rejected by
automatic approval review because its compute hard limit was unset and the
review did not accept the available no-overage evidence. Nothing was created.
Do not retry through another tool or the Dashboard to bypass that rejection.
Proceed only after the stated cost-control requirement is actually resolved.

Once the provider and approval gates pass, these are the exact supported
connector operations, with IDs taken from their returned metadata:

1. `create_project`: a new private project, `isPublic:false`,
   `prDeploys:false`, `defaultEnvironmentName:"synthetic-acceptance"`. Never
   copy the unrelated existing project or its variables.
2. `create_service`: create an **empty** service scoped to that environment.
   Do not attach an image or repository until its controls are set.
3. `update_service`: set this Dockerfile path,
   `limits:{memoryGB:1,vCPUs:1}`, `restartPolicyType:"NEVER"`,
   `restartPolicyMaxRetries:0`, `sleepApplication:true`, and one replica.
   Do not set a health-check path, cron schedule, custom domain or TCP proxy.
4. `describe_service`, `list_domains`, `list_tcp_proxies`: confirm the exact
   environment, no volumes, no provider variables, one replica, configured
   limits, no restart, no domains/proxies and no pending changes.
5. `connect_service_source`: use `repo:"Khayom1/Veyrost"`, the reviewed
   candidate branch and its full **reviewed commitSha**. Commit pinning disables
   push deployment. Never connect a moving `main` without `commitSha`.
6. Inspect that deployment's exact commit and test logs. Require the genuine
   PostgreSQL/Git acceptance PASS, not merely successful image building.
   A running service that exceeds the bounded test is a failure: delete this
   disposable service immediately.
7. Record aggregate pre/post usage and credits. `delete_service` only the new
   disposable service and verify it is absent, with no volumes or public
   endpoints. The empty private project is harmless metadata; remove it in
   the Dashboard only when that deletion is authorized. Keep a private receipt
   identifying the tested commit, deployment, result, usage and cleanup.

The current connector cannot set network-none, read-only root or container
capabilities for Railway. Even a passing trial run would therefore establish
only synthetic runtime compatibility. It cannot authorize production Git,
customer source, restore data or secrets. Production also requires an approved
private ingress, process and disk isolation, live Account proofs, TLS/SCRAM
persistence, recovery, quotas and rollback from `studio/NATIVE-GIT.md`.

## Other connected candidates

- Render Free supports public web services, not private services; Free web
  services cannot receive private network traffic. Its shared bandwidth/build
  limits can incur overage when a payment method exists. No deployment was made.
- Netlify Free is connected with no projects. Its new Server runtime offers a
  single 1 GB instance and 512 MB temporary disk, requires Node 24+, and pauses
  projects when free credits are exhausted. Private visibility is supported,
  but the Dashboard session required sign-in, and native Git/prlimit execution
  has not been verified. No project or Agent Runner was created. Functions are
  not a substitute for the shared in-memory native Git broker.

Official provider references, checked on 2026-12-14:

- https://docs.railway.com/pricing/free-plan
- https://docs.railway.com/pricing/cost-control
- https://docs.railway.com/networking/private-networking/how-it-works
- https://render.com/docs/free
- https://docs.netlify.com/build/server/
- https://docs.netlify.com/build/server/configuration/
- https://docs.netlify.com/manage/security/secure-access-to-sites/project-visibility/
- https://nodejs.org/en/blog/release/v22.23.5
