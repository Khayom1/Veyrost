import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inspectSupabaseRelease, SUPABASE_PROJECT_ID } from "../scripts/supabase-release-check.mjs";

function fixture() {
  const root = mkdtempSync(join(tmpdir(), "veyrost-supabase-release-"));
  const put = (path, content) => {
    const target = join(root, path);
    mkdirSync(join(target, ".."), { recursive: true });
    writeFileSync(target, content);
  };
  put("supabase/config.toml", 'project_id = "' + SUPABASE_PROJECT_ID + '"\n\n[functions.veyrost-auth]\nverify_jwt = false\n\n[functions.veyrost-proxy]\nverify_jwt = true\n');
  put("supabase/functions/veyrost-auth/index.ts", 'import { createAuthHandler } from "./auth-core.ts"; Deno.serve(createAuthHandler({}));');
  put("supabase/functions/veyrost-auth/auth-core.ts", "export function createAuthHandler() {}");
  put("supabase/functions/veyrost-auth/index_test.ts", 'Deno.test("sign-in calls Supabase Auth"); Deno.test("public auth endpoint has per-IP rate limit");');
  put("supabase/functions/veyrost-proxy/index.ts", 'import { createProxyHandler } from "./proxy-core.ts"; Deno.serve(createProxyHandler({}));');
  put("supabase/functions/veyrost-proxy/proxy-core.ts", "export function createProxyHandler() {}");
  put("supabase/functions/veyrost-proxy/index_test.ts", [
    'Deno.test("GitHub proxy permits public repository reads without forwarding a shared token");',
    'Deno.test("GitHub proxy rejects account-private listings and every mutation method");',
    'Deno.test("GitHub proxy denies sensitive repository routes even for GET");'
  ].join("\n"));
  put("supabase/functions/_shared/request-body_test.ts", 'Deno.test("bounded body reader rejects an oversized declared length"); Deno.test("bounded body reader cancels a chunked stream");');
  put("supabase/functions/_shared/rate-limit_test.ts", 'Deno.test("window limiter fails closed at capacity and never grows beyond its cap");');
  put(".github/workflows/supabase-edge-functions.yml", [
    "name: Supabase Edge Functions production deploy",
    "on:",
    "  workflow_dispatch:",
    "    inputs:",
    "      confirm_production:",
    "        type: choice",
    "        options: [NO, DEPLOY]",
    "        default: NO",
    "      release_evidence_confirmed:",
    "        type: boolean",
    "        default: false",
    "permissions:",
    "  contents: read",
    "concurrency:",
    "  group: supabase-production",
    "  cancel-in-progress: false",
    "jobs:",
    "  deploy:",
    "    if: " + "$" + "{{ github.ref == 'refs/heads/main' && inputs.confirm_production == 'DEPLOY' && inputs.release_evidence_confirmed }}",
    "    environment:",
    "      name: production",
    "    steps:",
    "      - uses: actions/checkout@v7",
    "        with:",
    "          ref: ${{ github.sha }}",
    "      - run: |",
    '          [[ "$REVIEWED_SHA" != "$GITHUB_SHA" ]]',
    '          [[ "$(git rev-parse HEAD)" != "$GITHUB_SHA" ]]',
    '          [[ "$current_main" != "$GITHUB_SHA" ]]',
    "      - uses: supabase/setup-cli@v3.2.0",
    "        with:",
    "          version: 3.5.0",
    "      - env:",
    "          SUPABASE_ACCESS_TOKEN: " + "$" + "{{ secrets.SUPABASE_ACCESS_TOKEN }}",
    "        run: supabase functions deploy veyrost-auth --remote=\"$SUPABASE_PROJECT_REF\" --no-verify-jwt --yes",
    "      - env:",
    "          SUPABASE_ACCESS_TOKEN: " + "$" + "{{ secrets.SUPABASE_ACCESS_TOKEN }}",
    "        run: supabase functions deploy veyrost-proxy --remote=\"$SUPABASE_PROJECT_REF\" --yes",
    "      - run: supabase functions list --remote=\"$SUPABASE_PROJECT_REF\""
  ].join("\n"));
  put("supabase/DEPLOYMENT.md", [
    "## Required Edge Function secrets",
    "- DEEPSEEK_API_KEY",
    "- SILICONFLOW_API_KEY",
    "- GOOGLE_API_KEY",
    "- GOOGLE_CX",
    "",
    "The current code no longer reads it; remove the legacy GITHUB_TOKEN secret after deployment.",
    "SUPABASE_ACCESS_TOKEN is a GitHub Actions environment secret, not an Edge Function secret."
  ].join("\n"));
  put("supabase/RELEASE-CHECKLIST.md", "## Rollback\nRevert the main commit and redeploy.\n");
  put(".gitignore", ".env\n.env.*\n!.env.example\nsupabase/.temp/\n");
  return root;
}

test("release preflight accepts the guarded production deployment contract", (t) => {
  const root = fixture();
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const report = inspectSupabaseRelease({ rootDir: root, projectRef: SUPABASE_PROJECT_ID });
  assert.equal(report.ok, true, report.errors.join("\n"));
  assert.ok(report.checks.length >= 20);
});

test("release preflight rejects a project-ref mismatch", (t) => {
  const root = fixture();
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const report = inspectSupabaseRelease({ rootDir: root, projectRef: "another-project" });
  assert.equal(report.ok, false);
  assert.ok(report.errors.some((error) => error.startsWith("requested project ref")));
});

test("release preflight rejects weakening proxy gateway JWT verification", (t) => {
  const root = fixture();
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const path = join(root, "supabase/config.toml");
  writeFileSync(path, readFileSync(path, "utf8").replace("verify_jwt = true", "verify_jwt = false"));
  const report = inspectSupabaseRelease({ rootDir: root });
  assert.equal(report.ok, false);
  assert.ok(report.errors.some((error) => error.startsWith("proxy gateway policy")));
});

test("release preflight rejects shared GitHub credentials in deployed function source", (t) => {
  const root = fixture();
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(join(root, "supabase/functions/veyrost-proxy/proxy-core.ts"), 'const token = env.get("GITHUB_TOKEN");');
  const report = inspectSupabaseRelease({ rootDir: root });
  assert.equal(report.ok, false);
  assert.ok(report.errors.some((error) => error.startsWith("no shared GitHub credential in proxy runtime")));
});

test("release preflight rejects automatic and unprotected production deployment", (t) => {
  const root = fixture();
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const path = join(root, ".github/workflows/supabase-edge-functions.yml");
  const source = readFileSync(path, "utf8").replace("  workflow_dispatch:", "  push:\n    branches: [main]\n  workflow_dispatch:").replace("name: production", "name: preview");
  writeFileSync(path, source);
  const report = inspectSupabaseRelease({ rootDir: root });
  assert.equal(report.ok, false);
  assert.ok(report.errors.some((error) => error.startsWith("manual-only deployment trigger")));
  assert.ok(report.errors.some((error) => error.startsWith("protected production environment")));
});

test("release preflight rejects a legacy shared GitHub token as a required Edge Function secret", (t) => {
  const root = fixture();
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const path = join(root, "supabase/DEPLOYMENT.md");
  const source = readFileSync(path, "utf8").replace("- GOOGLE_API_KEY", "- GOOGLE_API_KEY\n- GITHUB_TOKEN");
  writeFileSync(path, source);
  const report = inspectSupabaseRelease({ rootDir: root });
  assert.equal(report.ok, false);
  assert.ok(report.errors.some((error) => error.startsWith("no obsolete GitHub token requirement")));
});

test("release preflight requires local Supabase state and secret files to remain ignored", (t) => {
  const root = fixture();
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(join(root, ".gitignore"), ".env\n");
  const report = inspectSupabaseRelease({ rootDir: root });
  assert.equal(report.ok, false);
  assert.ok(report.errors.some((error) => error.startsWith("local Supabase state is ignored")));
});

test("release preflight rejects a moving checkout or missing evidence gate", (t) => {
  const root = fixture();
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const path = join(root, ".github/workflows/supabase-edge-functions.yml");
  const safe = readFileSync(path, "utf8");
  writeFileSync(path, safe.replace("ref: ${{ github.sha }}", "ref: main"));
  assert.ok(inspectSupabaseRelease({ rootDir: root }).errors.includes("immutable reviewed checkout"));
  writeFileSync(path, safe.replace(" && inputs.release_evidence_confirmed", ""));
  assert.ok(inspectSupabaseRelease({ rootDir: root }).errors.includes("release evidence attestation"));
});
