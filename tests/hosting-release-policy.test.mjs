import test from "node:test";
import assert from "node:assert/strict";
import { checkSubdomainRelease, releaseHostname } from "../hosting/release-policy.mjs";

const now = 1797000000000;
const digest = "b".repeat(64);
const project = "veyrost-p-0123456789abcdef";
const evidence = () => ({
  slug: "customer-demo", stage: "approved", ownerApproved: true,
  customerApproved: true, version: 1, approvedVersion: 1,
  commit: "a".repeat(40), artifactSha256: digest, approvedArtifactSha256: digest,
  provider: "cloudflare-pages", project, providerUrl: `https://${project}.pages.dev/`,
  isolated: true, deploymentId: "fixture-deployment",
  production: true, syntheticDemo: false, testsPassed: true, authPassed: true,
  securityPassed: true, rollbackVerified: true, backendIsolated: true,
  quotaVerified: true, verifiedAt: now, hostnameAvailable: true
});

test("platform Studio hostname is reserved even with otherwise valid evidence", () => {
  assert.throws(() => releaseHostname("studio"), /invalid_or_reserved_project_slug/);
  const result = checkSubdomainRelease({ ...evidence(), slug: "studio" }, now);
  assert.deepEqual(result, { allowed: false, hostname: null, reasons: ["invalid_or_reserved_project_slug"] });
});

test("release evidence rejects coercible non-string identities", () => {
  for (const override of [
    { commit: ["a".repeat(40)] },
    { artifactSha256: [digest], approvedArtifactSha256: null },
    { project: [project] }
  ]) {
    if (Array.isArray(override.artifactSha256)) override.approvedArtifactSha256 = override.artifactSha256;
    const result = checkSubdomainRelease({ ...evidence(), ...override }, now);
    assert.equal(result.allowed, false);
    assert.ok(result.reasons.includes("artifact_mismatch") || result.reasons.includes("isolated_provider_deployment_required"));
  }
  const hostile = { toString() { throw Error("must not coerce"); } };
  assert.equal(checkSubdomainRelease({ ...evidence(), commit: hostile }, now).allowed, false);
  assert.equal(checkSubdomainRelease({ ...evidence(), project: hostile }, now).allowed, false);
});

test("valid isolated customer evidence remains eligible without activation", () => {
  assert.deepEqual(checkSubdomainRelease(evidence(), now), {
    allowed: true, hostname: "customer-demo.veyrost.com", reasons: []
  });
  assert.equal(checkSubdomainRelease({ ...evidence(), hostnameAvailable: false }, now).allowed, false);
  assert.equal(checkSubdomainRelease({ ...evidence(), ownerApproved: false }, now).allowed, false);
  assert.equal(checkSubdomainRelease(evidence(), now + 86400001).allowed, false);
});
