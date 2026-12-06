import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, realpath, writeFile } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { auditSeo } from "./seo-integrity.mjs";

export const PRIMARY_ORIGIN = "https://veyrost.com";
const LEGACY_ORIGIN = "https://veyrost.is-a.dev";
const MAX_BYTES = 24 * 1024 * 1024;
const ROUTES = Object.freeze([
  "3d/assets/robot-assistant.glb",
  "3d/assets/robot-assistant.glb.gz",
  "3d/assets/robot-technician.glb",
  "3d/assets/robot-technician.glb.gz",
  "3d/assets/service-vehicle.glb",
  "3d/assets/service-vehicle.glb.gz",
  "3d/index.html",
  "3d/scene.css",
  "3d/src/asset-loader.mjs",
  "3d/src/asset-state.mjs",
  "3d/src/audio-timeline.mjs",
  "3d/src/dialogue.mjs",
  "3d/src/i18n.mjs",
  "3d/src/ik.mjs",
  "3d/src/main.js",
  "3d/src/quality.mjs",
  "3d/src/robot-dialogue.mjs",
  "3d/src/scene.js",
  "3d/src/sequence-contract.mjs",
  "3d/src/service-diagnostics.mjs",
  "3d/src/spatial-audio.mjs",
  "404.html",
  "account.html",
  "add-cars/demo.html",
  "add-cars/index.html",
  "assets/article-language.css",
  "assets/article-language.mjs",
  "assets/dashboard.mjs",
  "assets/developer-tools.mjs",
  "assets/lab-language-menu.mjs",
  "assets/layout-storage.mjs",
  "assets/motion-preferences.mjs",
  "assets/platform-core.mjs",
  "assets/platform-index.mjs",
  "assets/platform-ui.css",
  "assets/platform-ui.mjs",
  "assets/project-compare.mjs",
  "assets/project-directory.mjs",
  "assets/projects-data.js",
  "assets/repair-mission.mjs",
  "assets/request-help-locale.mjs",
  "assets/request-help.css",
  "assets/research-locales.css",
  "assets/research-locales.mjs",
  "assets/responsive-language-switch.mjs",
  "assets/route-language.mjs",
  "assets/service-language.mjs",
  "assets/services.css",
  "assets/site-shell.mjs",
  "assets/veyrost-404.css",
  "assets/veyrost-404.mjs",
  "assets/veyrost-account-flow.mjs",
  "assets/veyrost-account.css",
  "assets/veyrost-auth-client.mjs",
  "assets/veyrost-auth-guard.mjs",
  "assets/veyrost-backend.js",
  "assets/veyrost-brand.css",
  "assets/veyrost-corporate.css",
  "assets/veyrost-ecosystem.svg",
  "assets/veyrost-emblem.png",
  "assets/veyrost-emblem.svg",
  "assets/veyrost-i18n.js",
  "assets/veyrost-mark.svg",
  "assets/veyrost-site.js",
  "assets/veyrost-social-preview.html",
  "assets/veyrost-social-preview.svg",
  "assets/veyrost-symbol.svg",
  "aura-engine.mjs",
  "aura-lab-locale.mjs",
  "aura-lab.html",
  "company.html",
  "contact.html",
  "dashboard.html",
  "developer-tools.html",
  "engineering-status.html",
  "feed-ru.xml",
  "feed-tg.xml",
  "feed.xml",
  "index.html",
  "matter-engine.js",
  "matter-lab.html",
  "moderator.html",
  "orders.html",
  "person-ru.html",
  "person-tg.html",
  "person.html",
  "portfolio.html",
  "posts/banner-chain-of-contradiction-prompt-technique.jpg",
  "posts/banner-counterfactual-adversarial-self-critique.jpg",
  "posts/banner-devils-advocate-prompt-ai-self-critique.jpg",
  "posts/banner-three-phase-verification-prompt.jpg",
  "posts/cepochka-protivorechiy-prompt-tehnika-ru.html",
  "posts/chain-of-contradiction-prompt-technique-en.html",
  "posts/chain-of-contradiction-prompt-technique-tg.html",
  "posts/counterfactual-adversarial-self-critique-prompt-en.html",
  "posts/counterfactual-adversarial-self-critique-prompt-tg.html",
  "posts/devils-advocate-prompt-ai-self-critique-en.html",
  "posts/devils-advocate-prompt-ai-self-critique-tg.html",
  "posts/kontrfakticheskaya-sostyazatelnaya-samokritika-pro-ru.html",
  "posts/prompt-advokat-dyavola-samokritika-ii-ru.html",
  "posts/three-phase-verification-prompt-en.html",
  "posts/three-phase-verification-prompt-tg.html",
  "posts/trehfaznaya-verifikaciya-prompt-ru.html",
  "press-kit.md",
  "press.html",
  "privacy.html",
  "terms.html",
  "project-aura.html",
  "project-bozorcha.html",
  "project-shahrvand.html",
  "project-skillguard.html",
  "project-veyrost-devkit.html",
  "projects.html",
  "protected-control.mjs",
  "reports.html",
  "request-help-ru.html",
  "request-help-tg.html",
  "request-help.html",
  "research-ru.html",
  "research-tg.html",
  "research.html",
  "robots.txt",
  "service-bridge.mjs",
  "services-ru.html",
  "services-tg.html",
  "services.html",
  "sitemap.xml",
  "spatial-bootstrap.mjs",
  "spatial-depth-physics.mjs",
  "spatial-diagnostics.mjs",
  "spatial-fallback.mjs",
  "spatial-frame.mjs",
  "spatial-language.mjs",
  "spatial-math.mjs",
  "spatial-page.mjs",
  "spatial-pause.mjs",
  "spatial-service-crew.mjs",
  "spatial-world.mjs",
  "spatial.html",
  "studio.html"
]);
const texts = /\.(?:html|xml)$/i;
const OLD_URL_PATTERN = /https:\/\/veyrost\.is-a\.dev(?=$|[\s"'<>)\/#?])/g;

export const publishedPaths = () => [...ROUTES];
export function transformPublicFile(path, bytes) {
  if (!texts.test(path) && path !== "robots.txt" && path !== "assets/projects-data.js") return bytes;
  return Buffer.from(bytes.toString("utf8").replace(OLD_URL_PATTERN, PRIMARY_ORIGIN), "utf8");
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
  const git = (...args) => execFileSync("git", args, { cwd: src, maxBuffer: MAX_BYTES });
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
  await mkdir(out);
  for (const [path, data] of released) {
    const target = join(out, path);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, data, { flag: "wx" });
  }
  const seo = await auditSeo({ root: out, baseUrl: PRIMARY_ORIGIN });
  if (seo.findings.length) {
    throw new Error("SEO audit failed; do not deploy this directory: " + JSON.stringify(seo.findings));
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
