import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, realpath, writeFile } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { routes } from "../hosting/portal-routes.mjs";
import { portalAssets } from "../hosting/portal-assets.mjs";
import { auditSeo } from "./seo-integrity.mjs";
import { auditSite } from "./site-integrity.mjs";
import { auditArtifactBudget } from "./portal-resource-budget.mjs";

export const PRIMARY_ORIGIN = "https://veyrost.com";
const LEGACY_ORIGIN = "https://veyrost.is-a.dev";
const MAX_BYTES = 24 * 1024 * 1024;
const ROUTES = portalAssets;
const textAsset = /\.(?:html|xml|m?js|txt)$/i;
const oldOrigin = /https:\/\/veyrost\.is-a\.dev(?=$|[\s"'<>)\/#?])/g;
const legacyNavigation = /<script\s+id="(?:veyrost-legacy-migration|addcars-domain-migration)">[\s\S]*?<\/script>/g;
// Only match URL literals at their beginning. External origins keep their own paths.
const pageLink = /(^|[\s"'`(=>])((?:https:\/\/veyrost\.com)?(?:\.\.?\/|\/)?(?:[a-z0-9_-]+\/)*[a-z0-9_-]+\.html)(?=$|[\s"'`<#?)&])/gim;

export const publishedPaths = () => [...ROUTES];
export function transformPublicFile(path, bytes) {
  if (!textAsset.test(path)) return bytes;
  const base = PRIMARY_ORIGIN + "/" + (path.endsWith(".html") ? path : "index.html");
  // The route helper intentionally contains legacy aliases and must retain its literals.
  // It canonicalizes runtime destinations itself; blanket replacement breaks its fallback.
  if (path === "assets/veyrost-account-flow.mjs") return bytes;
  let source = bytes.toString("utf8");
  if (path.endsWith(".html")) source = source.replace(legacyNavigation, "");
  source = source.replace(oldOrigin, PRIMARY_ORIGIN);
  source = source.replace(pageLink, (original, prefix, link) => {
    const url = new URL(link, base);
    const clean = routes.get(url.pathname);
    if (!clean) return original;
    return prefix + (link.startsWith(PRIMARY_ORIGIN) ? PRIMARY_ORIGIN : "") + clean;
  });
  source = source.replace(/([?&]next=)(%2F[\w%.-]+\.html)(?=%23|[#&"'\s<]|$)/gi,
    (match, prefix, value) => {
      const clean = routes.get(decodeURIComponent(value));
      return clean ? prefix + encodeURIComponent(clean) : match;
    });
  if (path.startsWith("project-") && path.endsWith(".html")) {
    source = source.replace(/(\b(?:src|href)=["'])assets\//g, "$1/assets/");
  }
  return Buffer.from(source);
}

export async function buildPortalRelease({ root, destination, commit }) {
  const src = await realpath(root);
  const out = resolve(destination);
  const outParent = await realpath(dirname(out));
  if (resolve(outParent, basename(out)) !== out) {
    throw new Error("Use a real output parent directory, not a symlink");
  }
  const local = relative(src, out);
  if (!local || (!(local === ".." || local.startsWith(".." + sep)) && !isAbsolute(local)) || existsSync(out)) {
    throw new Error("Use a new output directory outside the repository");
  }
  if (!/^[0-9a-f]{40}$/.test(commit)) throw new Error("Use an exact Git commit SHA");
  const git = (...args) => execFileSync("git", args, { cwd: src, maxBuffer: MAX_BYTES, env:{...process.env,GIT_NO_REPLACE_OBJECTS:"1"} });
  git("cat-file", "-e", commit + "^{commit}");
  const released = new Map();
  let bytes = 0;
  for (const path of ROUTES) {
    const entry = git("ls-tree", commit, "--", path).toString("utf8");
    if (!/^100644 blob [a-f0-9]{40}\t/.test(entry)) throw new Error("Missing or non-regular release file: " + path);
    const data = transformPublicFile(path, git("cat-file", "blob", commit + ":" + path));
    bytes += data.length;
    if (bytes > MAX_BYTES) throw new Error("Static portal release exceeds the byte limit");
    released.set(path, data);
  }
  const budgetFindings=auditArtifactBudget({bytes,files:released.size});
  if(budgetFindings.length)throw new Error("Portal resource budget exceeded: "+JSON.stringify(budgetFindings));
  await mkdir(out);
  for (const [path, data] of released) {
    const target = join(out, path);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, data, { flag: "wx" });
  }
  const seo = await auditSeo({ root: out, baseUrl: PRIMARY_ORIGIN, cleanRoutes: true });
  if (seo.findings.length) {
    throw new Error("SEO audit failed; do not deploy this directory: " + JSON.stringify(seo.findings));
  }
  const site = await auditSite({ root: out, baseUrl: PRIMARY_ORIGIN, publishedOnly: true });
  if (site.findings.length) {
    throw new Error("Release contains broken local references: " + JSON.stringify(site.findings));
  }
  if (released.get("robots.txt").toString("utf8").includes(LEGACY_ORIGIN)) throw new Error("Legacy robots sitemap remains");
  const sha256 = (data) => createHash("sha256").update(data).digest("hex");
  const manifest = [...released].map(([path, data]) => ({ path, bytes: data.length, sha256: sha256(data) }));
  return { commit, origin: PRIMARY_ORIGIN, files: released.size, bytes, seoPages: seo.pageCount, artifactSha256: sha256(JSON.stringify(manifest)) };
}

const invoked = process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url;
if (invoked) {
  const [destination, commit] = process.argv.slice(2);
  if (!destination || !commit) throw new Error("Usage: node scripts/portal-release.mjs <new-output-dir> <git-commit>");
  console.log(JSON.stringify(await buildPortalRelease({ root: process.cwd(), destination, commit }), null, 2));
}
