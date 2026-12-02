import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const site = read("../.github/workflows/site-validation.yml");
const aura = read("../.github/workflows/aura-engine-tests.yml");
const matter = read("../.github/workflows/matter-engine-tests.yml");
const threeD = read("../.github/workflows/veyrost-3d.yml");
const deployment = read("../.github/workflows/deployment-smoke.yml");
const fullSuite = "node --test tests/*.test.cjs tests/*.test.mjs";

function pullRequestBlock(workflow) {
  const start = workflow.indexOf("  pull_request:");
  const end = workflow.indexOf("  workflow_dispatch:", start);
  assert.notEqual(start, -1, "pull_request trigger must remain present");
  assert.notEqual(end, -1, "workflow_dispatch must follow pull_request");
  return workflow.slice(start, end);
}

test("site validation owns the complete Node regression suite and static reference audit", () => {
  assert.ok(site.includes("node scripts/site-integrity.mjs"));
  assert.ok(site.includes(fullSuite));
  assert.ok(site.includes("node scripts/project-status.mjs"));
  assert.ok(site.includes("pull_request:"));
});

test("AURA specialist checks stay focused while remaining active on every main PR", () => {
  assert.ok(aura.includes("'aura-engine.mjs'"));
  assert.ok(aura.includes("paths:"));
  assert.ok(!pullRequestBlock(aura).includes("paths:"));
  assert.ok(aura.includes("tests/aura-engine.test.cjs"));
  assert.ok(aura.includes("tests/aura-site-integration.test.cjs"));
  assert.ok(!aura.includes(fullSuite));
});

test("Matter specialist checks retain backend and generator validation without duplicating the full suite", () => {
  assert.ok(matter.includes("'matter-engine.js'"));
  assert.ok(matter.includes("'supabase/**'"));
  assert.ok(matter.includes("'tests/test_generate_safety.py'"));
  assert.ok(!pullRequestBlock(matter).includes("paths:"));
  assert.ok(matter.includes("supabase/functions/_shared/request-body_test.ts"));
  assert.ok(matter.includes("supabase/functions/_shared/rate-limit_test.ts"));
  assert.ok(matter.includes("supabase/functions/veyrost-proxy/index_test.ts"));
  assert.ok(matter.includes("python -m unittest discover -s tests"));
  assert.ok(matter.includes("tests/matter-engine.test.cjs"));
  assert.ok(!matter.includes(fullSuite));
});

test("3D specialist validation remains path-scoped and checks deterministic model transports", () => {
  assert.ok(threeD.includes('"3d/**"'));
  assert.ok(threeD.includes("cmp \"/tmp/veyrost-3d-assets/$name.glb\" \"3d/assets/$name.glb\""));
  assert.ok(threeD.includes("gzip.decompress(packed)==raw"));
  assert.ok(threeD.includes("concurrency:"));
  assert.ok(threeD.includes("timeout-minutes: 20"));
});

test("all repository workflows use read-only permissions, bounded jobs and stale-run cancellation", () => {
  for (const [name, workflow] of Object.entries({ site, aura, matter, threeD, deployment })) {
    assert.match(workflow, /permissions:\n  contents: read/, name + " must be read-only");
    assert.match(workflow, /concurrency:/, name + " must cancel stale runs");
    assert.match(workflow, /timeout-minutes:/, name + " must have a job timeout");
    assert.doesNotMatch(workflow, /permissions:\s*write-all|contents:\s*write/);
  }
});

test("deployment smoke verifies the live site after the source-level verifier tests", () => {
  assert.ok(deployment.includes("node --test tests/deployment-smoke.test.mjs"));
  assert.ok(deployment.includes("node scripts/deployment-smoke.mjs"));
  assert.ok(deployment.includes("SITE_SMOKE_ATTEMPTS: 20"));
  assert.ok(deployment.includes("timeout-minutes: 10"));
});
