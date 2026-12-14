import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const SUPABASE_PROJECT_ID = "ausqyjwouxfkbnzbyogf";
export const SUPABASE_CLI_VERSION = "3.5.0";
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function sectionValue(config, name, key) {
  const header = "[functions." + name + "]";
  const start = config.indexOf(header);
  if (start < 0) return null;
  const tail = config.slice(start + header.length);
  const next = tail.search(/^\s*\[/m);
  const section = next < 0 ? tail : tail.slice(0, next);
  const match = section.match(new RegExp("^\\s*" + key + "\\s*=\\s*(true|false)\\s*$", "m"));
  return match ? match[1] === "true" : null;
}

export function inspectSupabaseRelease({ rootDir = ROOT, projectRef = process.env.SUPABASE_PROJECT_REF } = {}) {
  const checks = [];
  const errors = [];
  const record = (name, ok, detail = "") => {
    checks.push({ name, ok, detail });
    if (!ok) errors.push(name + (detail ? ": " + detail : ""));
  };
  const read = (path) => {
    try {
      return readFileSync(join(rootDir, path), "utf8");
    } catch {
      record("file " + path, false, "required release file is missing or unreadable");
      return "";
    }
  };

  const config = read("supabase/config.toml");
  const project = config.match(/^\s*project_id\s*=\s*"([^"]+)"\s*$/m)?.[1] || "";
  record("project ID", project === SUPABASE_PROJECT_ID, project ? "configured " + project : "project_id is missing");
  if (projectRef) record("requested project ref", projectRef === project, "workflow ref must match supabase/config.toml");

  const authJwt = sectionValue(config, "veyrost-auth", "verify_jwt");
  const proxyJwt = sectionValue(config, "veyrost-proxy", "verify_jwt");
  record("auth gateway policy", authJwt === false, "veyrost-auth must keep verify_jwt = false for sign-up/sign-in/refresh");
  record("proxy gateway policy", proxyJwt === true, "veyrost-proxy must keep verify_jwt = true");

  const authEntry = read("supabase/functions/veyrost-auth/index.ts");
  const proxyEntry = read("supabase/functions/veyrost-proxy/index.ts");
  record("auth entrypoint", authEntry.includes("./auth-core.ts") && authEntry.includes("Deno.serve(createAuthHandler("));
  record("proxy entrypoint", proxyEntry.includes("./proxy-core.ts") && proxyEntry.includes("Deno.serve(createProxyHandler("));

  const authCore = read("supabase/functions/veyrost-auth/auth-core.ts");
  const proxyCore = read("supabase/functions/veyrost-proxy/proxy-core.ts");
  const sharedCredentialPattern = /\b(?:GITHUB_TOKEN|GITHUB_APP_PRIVATE_KEY)\b/;
  record("no shared GitHub credential in auth runtime", !sharedCredentialPattern.test(authCore));
  record("no shared GitHub credential in proxy runtime", !sharedCredentialPattern.test(proxyCore));

  const authTests = read("supabase/functions/veyrost-auth/index_test.ts");
  const proxyTests = read("supabase/functions/veyrost-proxy/index_test.ts");
  const bodyTests = read("supabase/functions/_shared/request-body_test.ts");
  const limiterTests = read("supabase/functions/_shared/rate-limit_test.ts");
  record("auth regression coverage", authTests.includes("sign-in calls Supabase Auth") && authTests.includes("public auth endpoint has per-IP rate limit"));
  record("GitHub public-read-only regression coverage",
    proxyTests.includes("GitHub proxy permits public repository reads without forwarding a shared token") &&
    proxyTests.includes("GitHub proxy rejects account-private listings and every mutation method") &&
    proxyTests.includes("GitHub proxy denies sensitive repository routes even for GET"));
  record("bounded request regression coverage", bodyTests.includes("bounded body reader rejects an oversized declared length") && bodyTests.includes("bounded body reader cancels a chunked stream"));
  record("bounded limiter regression coverage", limiterTests.includes("window limiter fails closed at capacity"));

  const workflow = read(".github/workflows/supabase-edge-functions.yml");
  const triggerBlock = workflow.split("\npermissions:")[0];
  const manualOnly = /(^|\n)\s*workflow_dispatch:\s*(\n|$)/.test(triggerBlock) &&
    !/^\s*(push|pull_request):/m.test(triggerBlock);
  record("manual-only deployment trigger", manualOnly, "production deployment must not run on push or pull_request");
  record("main-only deployment gate", workflow.includes("github.ref == 'refs/heads/main'") && workflow.includes("inputs.confirm_production == 'DEPLOY'"));
  record("immutable reviewed checkout", workflow.includes("ref: ${{ github.sha }}") &&
    !/^\s*ref:\s*main\s*$/m.test(workflow) &&
    workflow.includes('[[ "$REVIEWED_SHA" != "$GITHUB_SHA" ]]') &&
    workflow.includes('[[ "$(git rev-parse HEAD)" != "$GITHUB_SHA" ]]') &&
    workflow.includes('[[ "$current_main" != "$GITHUB_SHA" ]]'));
  record("release evidence attestation", /^\s*if:.*&& inputs\.release_evidence_confirmed\s*}}\s*$/m.test(workflow) &&
    /^\s*release_evidence_confirmed:\s*$[\s\S]*?^\s*default:\s*false\s*$/m.test(triggerBlock));
  record("protected production environment", /environment:\s*\n\s+name:\s*production/m.test(workflow));
  record("least-privilege workflow token", /permissions:\s*\n\s+contents:\s*read/m.test(workflow) && !/write-all|contents:\s*write/.test(workflow));
  record("deployment concurrency", workflow.includes("cancel-in-progress: false") && workflow.includes("supabase-production"));
  record("Supabase CLI action pin", workflow.includes("supabase/setup-cli@v3.2.0") && workflow.includes("version: " + SUPABASE_CLI_VERSION));
  record("environment-scoped access token", workflow.includes("secrets.SUPABASE_ACCESS_TOKEN") && !workflow.includes("secrets.GITHUB_TOKEN"));
  record("auth deploy preserves public auth gateway", workflow.includes("supabase functions deploy veyrost-auth --remote=\"$SUPABASE_PROJECT_REF\" --no-verify-jwt --yes"));
  record("proxy deploy preserves JWT verification", workflow.includes("supabase functions deploy veyrost-proxy --remote=\"$SUPABASE_PROJECT_REF\" --yes") && proxyJwt === true);
  record("post-deploy function listing", workflow.includes("supabase functions list --remote=\"$SUPABASE_PROJECT_REF\"") && workflow.includes("veyrost-auth") && workflow.includes("veyrost-proxy"));

  const docs = read("supabase/DEPLOYMENT.md");
  const requiredStart = docs.indexOf("## Required Edge Function secrets");
  const nextSection = requiredStart < 0 ? -1 : docs.indexOf("\n## ", requiredStart + 3);
  const requiredSecrets = requiredStart < 0 ? "" : docs.slice(requiredStart, nextSection < 0 ? undefined : nextSection);
  record("no obsolete GitHub token requirement", requiredSecrets.length > 0 && !/^\s*-\s*GITHUB_TOKEN\b/m.test(requiredSecrets));
  record("legacy shared token removal documented", docs.includes("remove") && docs.includes("GITHUB_TOKEN") && docs.includes("no longer reads it"));
  record("GitHub deployment secret documented separately", docs.includes("SUPABASE_ACCESS_TOKEN") && docs.includes("GitHub Actions environment"));

  const checklist = read("supabase/RELEASE-CHECKLIST.md");
  record("release checklist includes rollback", checklist.includes("## Rollback") && /revert/i.test(checklist));
  const ignore = read(".gitignore");
  record("local Supabase state is ignored",
    /^\s*\.env\s*$/m.test(ignore) && /^\s*\.env\.\*\s*$/m.test(ignore) &&
    /^\s*!\.env\.example\s*$/m.test(ignore) && /^\s*supabase\/\.temp\/\s*$/m.test(ignore));

  return { ok: errors.length === 0, projectRef: project || null, checks, errors };
}

function main() {
  const report = inspectSupabaseRelease();
  for (const item of report.checks) {
    console.log((item.ok ? "PASS " : "FAIL ") + item.name + (item.detail ? " — " + item.detail : ""));
  }
  console.log("Supabase release preflight: " + (report.ok ? "READY" : "BLOCKED") +
    " (" + report.checks.filter((item) => item.ok).length + "/" + report.checks.length + " checks)");
  if (!report.ok) process.exitCode = 1;
}

const invokedPath = process.argv[1] ? pathToFileURL(resolve(process.argv[1])).href : "";
if (import.meta.url === invokedPath) main();
