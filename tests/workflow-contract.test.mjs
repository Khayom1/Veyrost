import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync,readdirSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const site = read("../.github/workflows/site-validation.yml");
const aura = read("../.github/workflows/aura-engine-tests.yml");
const matter = read("../.github/workflows/matter-engine-tests.yml");
const threeD = read("../.github/workflows/veyrost-3d.yml");
const deployment = read("../.github/workflows/deployment-smoke.yml");
const supabase = read("../.github/workflows/supabase-edge-functions.yml");
const supabaseDocs = read("../supabase/DEPLOYMENT.md");
const releaseChecklist = read("../supabase/RELEASE-CHECKLIST.md");
const coordination = read("../aiagent_Veyrost.md");
const fullSuite = "node --test tests/*.test.cjs tests/*.test.mjs";

function pullRequestBlock(workflow) {
  const start = workflow.indexOf("  pull_request:");
  const end = workflow.indexOf("  workflow_dispatch:", start);
  assert.notEqual(start, -1, "pull_request trigger must remain present");
  assert.notEqual(end, -1, "workflow_dispatch must follow pull_request");
  return workflow.slice(start, end);
}

test("site validation owns the complete Node suite, static audit and Supabase release preflight", () => {
  assert.ok(site.includes("node scripts/site-integrity.mjs"));
  assert.ok(site.includes("node scripts/supabase-release-check.mjs"));
  assert.ok(site.includes(fullSuite));
  assert.ok(site.includes("node scripts/project-status.mjs"));
  assert.ok(site.includes("pull_request:"));
});

test("site validation runs checksum-verified actionlint over every workflow", () => {
  assert.ok(site.includes("actionlint_1.7.12_linux_amd64.tar.gz"));
  assert.ok(site.includes("8aca8db96f1b94770f1b0d72b6dddcb1ebb8123cb3712530b08cc387b349a3d8"));
  assert.ok(site.includes("sha256sum --check"));
  assert.ok(site.includes("/tmp/actionlint -color .github/workflows/*.yml"));
});

test("AURA specialist checks stay focused while remaining active on every main PR", () => {
  assert.ok(aura.includes("'aura-engine.mjs'"));
  assert.ok(aura.includes("paths:"));
  assert.ok(!pullRequestBlock(aura).includes("paths:"));
  assert.ok(aura.includes("tests/aura-engine.test.cjs"));
  assert.ok(aura.includes("tests/aura-site-integration.test.cjs"));
  assert.ok(!aura.includes(fullSuite));
});

test("Matter specialist checks retain backend, release and generator validation without duplicating the full suite", () => {
  assert.ok(matter.includes("'matter-engine.js'"));
  assert.ok(matter.includes("'supabase/**'"));
  assert.ok(matter.includes("'tests/test_generate_safety.py'"));
  assert.ok(!pullRequestBlock(matter).includes("paths:"));
  assert.ok(matter.includes("node scripts/supabase-release-check.mjs"));
  assert.ok(matter.includes("deno check supabase/functions/veyrost-auth/index.ts supabase/functions/veyrost-proxy/index.ts"));
  assert.ok(matter.includes("supabase/functions/_shared/request-body_test.ts"));
  assert.ok(matter.includes("supabase/functions/_shared/rate-limit_test.ts"));
  assert.ok(matter.includes("supabase/functions/veyrost-proxy/index_test.ts"));
  assert.ok(matter.includes("python -m unittest discover -s tests"));
  assert.ok(matter.includes("tests/matter-engine.test.cjs"));
  assert.ok(!matter.includes(fullSuite));
});

test("3D specialist validation remains path-scoped and checks deterministic model transports", () => {
  assert.ok(threeD.includes('cmp "/tmp/veyrost-3d-assets/$name.glb" "3d/assets/$name.glb"'));
});

test("Supabase production deployment is manual, main-only, protected and least-privilege", () => {
  const triggerBlock = supabase.split("\npermissions:")[0];
  assert.ok(triggerBlock.includes("workflow_dispatch:"));
  assert.doesNotMatch(triggerBlock, /^\s*(push|pull_request):/m);
  assert.ok(supabase.includes("default: NO"));
  assert.ok(supabase.includes("inputs.confirm_production == 'DEPLOY'"));
  assert.ok(supabase.includes("github.ref == 'refs/heads/main'"));
  assert.ok(supabase.includes("environment:\n      name: production"));
  assert.ok(supabase.includes("secrets.SUPABASE_ACCESS_TOKEN"));
  assert.ok(!supabase.includes("secrets.GITHUB_TOKEN"));
  assert.ok(supabase.includes("supabase/setup-cli@689adcfb80d947100a1eab127289b97d1fb07b13 # v3.2.0"));
  assert.ok(supabase.includes("version: 3.5.0"));
  assert.ok(supabase.includes("persist-credentials: false"));
  assert.ok(supabase.includes('supabase functions deploy veyrost-auth --remote="$SUPABASE_PROJECT_REF" --no-verify-jwt --yes'));
  assert.ok(supabase.includes('supabase functions deploy veyrost-proxy --remote="$SUPABASE_PROJECT_REF" --yes'));
  assert.ok(supabase.includes("supabase functions list --remote=\"$SUPABASE_PROJECT_REF\""));
  assert.ok(supabase.includes("cancel-in-progress: false"));
  assert.match(supabase, /permissions:\n  contents: read/);
  assert.doesNotMatch(supabase, /write-all|contents:\s*write/);
});

test("deployment documentation separates provider secrets from the GitHub deploy credential", () => {
  const start = supabaseDocs.indexOf("## Required Edge Function secrets");
  const end = supabaseDocs.indexOf("\n## ", start + 3);
  assert.notEqual(start, -1);
  const required = supabaseDocs.slice(start, end < 0 ? undefined : end);
  assert.doesNotMatch(required, /^\s*-\s*GITHUB_TOKEN\b/m);
  assert.ok(supabaseDocs.includes("SUPABASE_ACCESS_TOKEN"));
  assert.ok(supabaseDocs.includes("GitHub Actions environment"));
  assert.ok(supabaseDocs.includes("remove it from Dashboard"));
  assert.ok(supabaseDocs.includes("public repository reads only"));
  assert.ok(releaseChecklist.includes("## Rollback"));
  assert.ok(releaseChecklist.includes("repair forward"));
});

test("all repository workflows use Node 24-compatible official action releases", () => {
  for (const [name, workflow] of Object.entries({ site, aura, matter, threeD, deployment, supabase })) {
    assert.match(workflow, /actions\/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7/, name + " must use checkout v7");
    assert.match(workflow, /actions\/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7/, name + " must use setup-node v7");
    assert.doesNotMatch(workflow, /actions\/checkout@v4|actions\/setup-node@v4|actions\/setup-python@v5|denoland\/setup-deno@v2(?:\s|$)/, name + " contains a deprecated action major");
  }
  assert.match(matter, /actions\/setup-python@6d4fd22b20465ccc0f7354476588e8df7c9ca0e0 # v7/);
  assert.match(threeD, /actions\/setup-python@6d4fd22b20465ccc0f7354476588e8df7c9ca0e0 # v7/);
  assert.match(matter, /denoland\/setup-deno@22d081ff2d3a40755e97629de92e3bcbfa7cf2ed # v2\.0\.5/);
});

test("all repository workflows use read-only permissions, bounded jobs and explicit concurrency", () => {
  for (const [name, workflow] of Object.entries({ site, aura, matter, threeD, deployment, supabase })) {
    assert.match(workflow, /permissions:\n  contents: read/, name + " must be read-only");
    assert.match(workflow, /concurrency:/, name + " must define concurrency");
    assert.match(workflow, /timeout-minutes:/, name + " must have a job timeout");
    assert.doesNotMatch(workflow, /permissions:\s*write-all|contents:\s*write/);
  }
});

test("deployment smoke verifies the live site after the source-level verifier tests", () => {
  assert.ok(deployment.includes("node --test tests/deployment-smoke.test.mjs"));
  assert.ok(deployment.includes("node scripts/new-domain-smoke.mjs"));
  assert.doesNotMatch(deployment, /veyrost\.is-a\.dev/);
  assert.ok(deployment.includes("timeout-minutes: 10"));
});

test("shared AI-agent coordination retains its registry and chronological handoff history", () => {
  assert.ok(coordination.length > 10000, "coordination history was unexpectedly truncated");
  for (const heading of [
    "# VEYROST AI-Agent Coordination",
    "## Current agent registry",
    "## Active ownership and coordination",
    "## Completed-run history"
  ]) assert.ok(coordination.includes(heading), "missing coordination section: " + heading);

  const registryStart = coordination.indexOf("## Current agent registry");
  const ownershipStart = coordination.indexOf("## Active ownership and coordination", registryStart);
  assert.ok(registryStart >= 0 && ownershipStart > registryStart, "agent registry boundaries are missing");
  const registry = coordination.slice(registryStart, ownershipStart);
  for (const agent of ["VEYROST Deep Builder", "VEYROST Bug Hunter", "VEYROST Global Growth"]) {
    assert.ok(registry.includes(agent), "agent registry lost " + agent);
  }
  assert.ok((coordination.match(/^### /gm) || []).length >= 10, "chronological agent handoff history is missing");
  assert.notEqual(coordination.trim(), "PLACEHOLDER_FULL_CONTENT_TOO_LARGE_FOR_THIS_CALL_SEE_LOCAL");
});

test("every external GitHub Action is pinned to a full immutable commit",()=>{
 for(const name of readdirSync(new URL("../.github/workflows/",import.meta.url)).filter(name=>/\.ya?ml$/.test(name)).map(name=>name.replace(/\.ya?ml$/,""))){
  const workflow=read("../.github/workflows/"+name+".yml");
  const uses=[...workflow.matchAll(/^\s*(?:-\s*)?uses:\s*(\S+)/gm)];
  assert.ok(uses.length,name);
  for(const [,action] of uses)assert.match(action,/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_./-]+@[a-f0-9]{40}$/,name+" "+action);
 }
});

test("candidate PRs verify the packaged Worker closure without publishing artifacts or deploying",()=>{
 const packageStart=site.indexOf("      - name: Package verified release evidence without deployment credentials");
 const uploadStart=site.indexOf("      - name: Retain release evidence in private GitHub Actions");
 assert.ok(packageStart>=0&&uploadStart>packageStart);
 const packaging=site.slice(packageStart,uploadStart),upload=site.slice(uploadStart);
 assert.doesNotMatch(packaging,/^\s+if:/m);
 assert.match(packaging,/git show "\$GITHUB_SHA:\$path"/);
 assert.match(packaging,/node "\$RELEASE_DIR\/worker\/portal-worker\.mjs"/);
 assert.match(packaging,/sha256sum --check veyrost-release\.tar\.gz\.sha256/);
 assert.match(upload,/github\.ref == 'refs\/heads\/main' && github\.event_name != 'pull_request' && github\.event\.repository\.private == true/);
 assert.doesNotMatch(packaging,/\bwrangler\b|secrets\./);
});
