// Fail-closed preflight; caller must obtain evidence from trusted provider and backend APIs.
// This function does not create DNS, authenticate the caller, or attest a deployment.
const reserved = new Set(["www","studio","api","auth","account","admin","moderator","dashboard","orders","mail","smtp","notify","assets","cdn","preview","status","support","dev","staging","veyrost"]);
const isCommit = value => typeof value === "string" && /^[a-f0-9]{40}$/.test(value);
const isDigest = value => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const isProviderProject = value => typeof value === "string" && /^veyrost-p-[a-z0-9]{16}$/.test(value);
export function releaseHostname(slug) {
  if (typeof slug !== "string" || !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(slug) || reserved.has(slug)) throw Error("invalid_or_reserved_project_slug");
  return slug + ".veyrost.com";
}
export function checkSubdomainRelease(e, now = Date.now()) {
  const reasons = [];
  let hostname = null;
  try { hostname = releaseHostname(e?.slug); } catch { reasons.push("invalid_or_reserved_project_slug"); }
  if (e?.stage !== "approved" || e?.ownerApproved !== true || e?.customerApproved !== true) reasons.push("approval_required");
  if (!Number.isInteger(e?.version) || e.version < 1 || e.version > 100 || e.approvedVersion !== e.version) reasons.push("approved_version_mismatch");
  if (!isCommit(e?.commit) || !isDigest(e?.artifactSha256) || e.approvedArtifactSha256 !== e.artifactSha256) reasons.push("artifact_mismatch");
  if (e?.provider !== "cloudflare-pages" || !isProviderProject(e?.project) || e?.providerUrl !== "https://" + e?.project + ".pages.dev/" || e?.isolated !== true || typeof e?.deploymentId !== "string" || e.deploymentId.length < 8) reasons.push("isolated_provider_deployment_required");
  if (e?.production !== true || e?.syntheticDemo !== false || e?.testsPassed !== true || e?.authPassed !== true || e?.securityPassed !== true || e?.rollbackVerified !== true || e?.backendIsolated !== true || e?.quotaVerified !== true) reasons.push("production_readiness_required");
  if (!Number.isFinite(now) || !Number.isFinite(e?.verifiedAt) || e.verifiedAt > now || now - e.verifiedAt > 86400000) reasons.push("fresh_verification_required");
  if (e?.hostnameAvailable !== true) reasons.push("hostname_not_verified_available");
  return { allowed: reasons.length === 0, hostname, reasons };
}
