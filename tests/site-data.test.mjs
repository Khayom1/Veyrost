import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  LAYOUT_STORAGE_KEY,
  getLayoutOffset,
  readLayout,
  saveLayout
} from "../assets/layout-storage.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (relativePath) => readFile(path.join(root, relativePath), "utf8");

const projectSource = await read("assets/projects-data.js");
const projectModuleUrl = `data:text/javascript;base64,${Buffer.from(projectSource).toString("base64")}`;
const { projects, projectGroups } = await import(projectModuleUrl);

const expectedPublicRepos = [
  "bozorcha",
  "Scancam",
  "Veyrost",
  "Khayom1",
  "register",
  "WAYLINE-RADIO",
  "layout-fixer",
  "NetScope",
  "textivo",
  "termux-toolkit",
  "SkillGuard",
  "VEYROST-DEVKIT",
  "Chashma",
  "PixelForge",
  "Aura",
  "Miss-Minutes-Assistant",
  "MiniCPM",
  "SHAHRVAND",
  "tokencage",
  "Gimi",
  "MD3-Agent",
  "OpenPhoneUse",
  "opendroid"
];

function memoryStorage() {
  const values = new Map();
  return {
    getItem(key) {
      return values.has(key) ? values.get(key) : null;
    },
    setItem(key, value) {
      values.set(key, String(value));
    },
    removeItem(key) {
      values.delete(key);
    }
  };
}

function layoutItem(id, translate) {
  return { dataset: { layoutId: id }, style: { translate } };
}

test("portfolio inventory matches the current GitHub account snapshot", () => {
  const publicProjects = projects.filter((project) => project.visibility !== "private");
  const privateProjects = projects.filter((project) => project.visibility === "private");

  assert.equal(publicProjects.length, 23);
  assert.equal(privateProjects.length, 1);
  assert.equal(projects.length, 24);
  assert.deepEqual(
    publicProjects.map((project) => project.repo).sort(),
    [...expectedPublicRepos].sort()
  );
  assert.equal(new Set(projects.map((project) => project.id)).size, projects.length);
  assert.equal(new Set(projects.map((project) => project.repo.toLowerCase())).size, projects.length);

  for (const project of publicProjects) {
    assert.equal(project.url, `https://github.com/Khayom1/${project.repo}`);
    assert.ok(project.description.trim(), `${project.repo} needs a transparent summary`);
    assert.ok(projectGroups.includes(project.group), `${project.repo} uses an unknown group`);
  }

  assert.equal(privateProjects[0].repo, "telegram-channel-mcp");
  assert.equal(privateProjects[0].url, null);
});

test("project directory exposes every inventory card and a public-only CollectionPage ItemList in HTML", async () => {
  const html = await read("projects.html");
  const publicProjects = projects.filter((project) => project.visibility !== "private");
  const cards = [...html.matchAll(/<article\b[^>]*class="card project-card"[^>]*>([\s\S]*?)<\/article>/g)];
  assert.equal(cards.length, projects.length, "Every inventory record must be present before JavaScript runs");
  const byId = new Map(cards.map((match) => {
    const id = match[0].match(/data-layout-id="project-([^"]+)"/)?.[1];
    return [id, match[1]];
  }));
  assert.equal(byId.size, projects.length);
  const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
  for (const project of projects) {
    const card = byId.get(project.id);
    assert.ok(card, project.id + " needs a server-rendered card");
    for (const value of [project.name, project.repo, project.group, project.status, project.language, project.type, project.description]) {
      assert.ok(card.includes(escapeHtml(value)), project.id + " is missing " + value);
    }
    if (project.visibility === "private") {
      assert.match(card, /OWNER ACCESS ONLY/);
      assert.doesNotMatch(card, /<a\b[^>]*href="https:\/\/github\.com\/Khayom1\/telegram-channel-mcp"/i);
    } else {
      assert.ok(card.includes('href="' + project.url + '"'), project.repo + " must link to its public repository");
    }
  }
  const scripts = [...html.matchAll(/<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)];
  assert.equal(scripts.length, 1, "Project directory must publish one JSON-LD graph");
  const collection = JSON.parse(scripts[0][1]);
  assert.equal(collection["@context"], "https://schema.org");
  assert.equal(collection["@type"], "CollectionPage");
  assert.equal(collection.url, "https://veyrost.is-a.dev/projects.html");
  assert.equal(collection.inLanguage, "en");
  assert.equal(collection.mainEntity["@type"], "ItemList");
  assert.equal(collection.mainEntity.numberOfItems, publicProjects.length);
  const listed = collection.mainEntity.itemListElement.map((entry) => ({
    name: entry.item.name,
    url: entry.item.url,
    description: entry.item.description
  }));
  assert.deepEqual(listed, publicProjects.map((project) => ({
    name: project.name,
    url: project.url,
    description: project.description
  })));
  assert.equal(listed.some((item) => item.url.includes("telegram-channel-mcp")), false);
});

test("sitemap contains only canonical-host URLs and all core pages", async () => {
  const sitemap = await read("sitemap.xml");
  const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
  const required = [
    "https://veyrost.is-a.dev/",
    "https://veyrost.is-a.dev/projects.html",
    "https://veyrost.is-a.dev/studio.html",
    "https://veyrost.is-a.dev/company.html",
    "https://veyrost.is-a.dev/research.html",
    "https://veyrost.is-a.dev/contact.html",
    "https://veyrost.is-a.dev/spatial.html",
    "https://veyrost.is-a.dev/aura-lab.html"
  ];

  assert.ok(urls.length >= required.length);
  assert.equal(new Set(urls).size, urls.length);
  for (const url of urls) {
    assert.equal(new URL(url).origin, "https://veyrost.is-a.dev");
  }
  for (const url of required) assert.ok(urls.includes(url), `Missing sitemap URL: ${url}`);
  assert.doesNotMatch(sitemap, /khayom1\.github\.io/i);
});

test("robots.txt points to the canonical sitemap", async () => {
  const robots = await read("robots.txt");
  assert.match(robots, /^Sitemap:\s+https:\/\/veyrost\.is-a\.dev\/sitemap\.xml$/m);
  assert.doesNotMatch(robots, /khayom1\.github\.io/i);
});

test("portfolio counts and labels agree across localized pages", async () => {
  const [home, projectsPage, workspace, translations, spatialReadme] = await Promise.all([
    read("index.html"),
    read("projects.html"),
    read("studio.html"),
    read("assets/veyrost-i18n.js"),
    read("README-SPATIAL-ENGINE.md")
  ]);

  assert.match(home, /23 public repositories/);
  assert.match(home, /VERIFIED DIRECTORY/);
  assert.match(home, /2 Dec 2026/);
  assert.match(projectsPage, /23 public repositories/);
  assert.match(projectsPage, /23 PUBLIC \+ 1 PRIVATE/);
  assert.ok(spatialReadme.includes("- `projects.html` — 23 public repositories plus one restricted private-project record"), "Spatial engine README inventory count must match the public project directory");
  assert.match(workspace, /9 REPOSITORIES/);
  assert.match(workspace, /1 REPOSITORY/);
  assert.match(translations, /A verified inventory snapshot of 23 public repositories/);
  assert.doesNotMatch(translations, /A live inventory snapshot of 23 public repositories/);
  assert.doesNotMatch(translations, /19 public repositories|19 PUBLIC \+ 1 PRIVATE/i);
});

test("technical robots, menu repair and reduced-motion support remain present", async () => {
  const [siteScript, styles] = await Promise.all([
    read("assets/veyrost-site.js"),
    read("assets/veyrost-corporate.css")
  ]);

  assert.match(siteScript, /techA/);
  assert.match(siteScript, /techB/);
  assert.match(siteScript, /menuRepairButton/);
  assert.match(siteScript, /menuRepairNotice\.id="menu-repair-notice"/);
  assert.match(styles, /prefers-reduced-motion:reduce/);
});

test("layout positions persist and restore across page loads", () => {
  const storage = memoryStorage();
  assert.equal(saveLayout(storage, [layoutItem("workspace-module", "24px -13.5px")]), true);

  const restored = readLayout(storage);
  assert.deepEqual(getLayoutOffset(restored, "workspace-module"), { x: 24, y: -13.5 });
});

test("saving a filtered layout preserves positions for hidden modules", () => {
  const storage = memoryStorage();
  saveLayout(storage, [
    layoutItem("visible-card", "10px 12px"),
    layoutItem("filtered-card", "30px 40px")
  ]);
  saveLayout(storage, [layoutItem("visible-card", "15px 18px")]);

  const restored = readLayout(storage);
  assert.deepEqual(getLayoutOffset(restored, "visible-card"), { x: 15, y: 18 });
  assert.deepEqual(getLayoutOffset(restored, "filtered-card"), { x: 30, y: 40 });
});

test("layout storage rejects malformed, unsafe and reset offsets", () => {
  const storage = memoryStorage();
  storage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify({
    version: 1,
    positions: {
      valid: { x: 2, y: -3 },
      tooFar: { x: 10001, y: 0 },
      wrongType: { x: "4", y: 0 },
      "invalid id": { x: 1, y: 1 }
    }
  }));

  const restored = readLayout(storage);
  assert.deepEqual(getLayoutOffset(restored, "valid"), { x: 2, y: -3 });
  assert.deepEqual(getLayoutOffset(restored, "tooFar"), { x: 0, y: 0 });
  assert.deepEqual(getLayoutOffset(restored, "wrongType"), { x: 0, y: 0 });
  assert.deepEqual(getLayoutOffset(restored, "invalid id"), { x: 0, y: 0 });

  saveLayout(storage, [layoutItem("valid", "0px 0px")]);
  assert.deepEqual(getLayoutOffset(readLayout(storage), "valid"), { x: 0, y: 0 });
});

test("layout storage fails closed when browser storage is unavailable", () => {
  const storage = {
    getItem() {
      return null;
    },
    setItem() {
      throw new Error("storage quota exceeded");
    }
  };

  assert.equal(saveLayout(storage, [layoutItem("workspace-module", "10px 20px")]), false);
});


test("workspace category summaries match the currently accessible repository inventory", async () => {
  const workspace = await read("studio.html");
  assert.ok(workspace.includes("SkillGuard, Scancam, AURA, Miss Minutes and Android assistant projects."));
  assert.ok(workspace.includes("9 REPOSITORIES"));
  assert.ok(workspace.includes("WAYLINE RADIO, VEYROST Core, developer profile and SHAHRVAND."));
  assert.ok(workspace.includes("4 REPOSITORIES"));
  assert.ok(workspace.includes("Chashma, MiniCPM and the is-a.dev registry contribution."));
  assert.ok(workspace.includes("3 REPOSITORIES"));
  for (const stale of ["COC AI Agent", "VEYROST Winter Live", "NektoMe TJ", "Testgame"]) {
    assert.equal(workspace.includes(stale), false, stale + " must not appear in the current workspace summary");
  }
});

test("saved reduced-motion preference is loaded across corporate pages", async () => {
  const [site, styles] = await Promise.all([
    read("assets/veyrost-site.js"),
    read("assets/veyrost-corporate.css")
  ]);
  assert.match(site, /applyMotionPreference\(window\)/);
  assert.match(site, /veyrost:motionpreferencechange/);
  assert.match(styles, /html\.reduced-motion/);
});

test("all corporate pages use the refreshed stylesheet cache key", async () => {
  const pages = ["index.html", "projects.html", "studio.html", "company.html", "contact.html", "research.html", "engineering-status.html"];
  const sources = await Promise.all(pages.map(read));
  for (const [index, source] of sources.entries()) {
    const page = pages[index];
    const cacheKey = page === "projects.html" ? "project-compare1" : page === "index.html" ? "glb-crew1" : "mobilefix1";
    const cacheVersion = page === "index.html" ? "20261203" : "20261202";
    assert.ok(
      source.includes(`assets/veyrost-corporate.css?v=${cacheVersion}-${cacheKey}`),
      `${page} must load its current route-specific stylesheet cache key`
    );
    assert.doesNotMatch(source, /veyrost-corporate\.css\?v=20261113-repair32/);
  }
});

test("all corporate pages use the refreshed shared script cache key", async () => {
  const pages = ["index.html", "projects.html", "studio.html", "company.html", "contact.html", "research.html", "engineering-status.html"];
  const sources = await Promise.all(pages.map(read));
  for (const [index, source] of sources.entries()) {
    const page = pages[index];
    const cacheKey = page === "projects.html" ? "project-compare1" : page === "index.html" ? "glb-crew2" : "status-i18n1";
    assert.ok(
      source.includes(`assets/veyrost-site.js?v=20261202-${cacheKey}`),
      `${page} must load its current route-specific shared-script cache key`
    );
    assert.doesNotMatch(source, /veyrost-site\.js\?v=20261202-accessibility1/);
  }
});


test("research page exposes all published Lab Notes in English, Russian and Tajik", async () => {
  const [research, sitemap] = await Promise.all([read("research.html"), read("sitemap.xml")]);
  const paths = [
    "posts/counterfactual-adversarial-self-critique-prompt-en.html",
    "posts/kontrfakticheskaya-sostyazatelnaya-samokritika-pro-ru.html",
    "posts/counterfactual-adversarial-self-critique-prompt-tg.html",
    "posts/three-phase-verification-prompt-en.html",
    "posts/trehfaznaya-verifikaciya-prompt-ru.html",
    "posts/three-phase-verification-prompt-tg.html",
    "posts/chain-of-contradiction-prompt-technique-en.html",
    "posts/cepochka-protivorechiy-prompt-tehnika-ru.html",
    "posts/chain-of-contradiction-prompt-technique-tg.html",
    "posts/devils-advocate-prompt-ai-self-critique-en.html",
    "posts/prompt-advokat-dyavola-samokritika-ii-ru.html",
    "posts/devils-advocate-prompt-ai-self-critique-tg.html"
  ];
  assert.ok(research.includes('id="lab-notes"'));
  assert.match(research, /English, Russian and Tajik/);
  assert.ok(research.includes("A prompt pattern that asks a model to draft an answer, consider a plausible counterargument and revise the response."));
  assert.ok(research.includes("executable tests are still required."));
  assert.ok(research.includes("A prompt pattern that asks a model to list objections to a proposal and synthesize a conditional response."));
  assert.match(research, /class="[^"]*\blab-evidence-note\b[^"]*"/);
  for (const path of paths) {
    assert.ok(research.includes('href="' + path + '"'), "Research page is missing " + path);
    assert.ok(sitemap.includes("https://veyrost.is-a.dev/" + path), "Sitemap is missing " + path);
  }
});

test("Lab Notes expose three language links per card and wrap responsively", async () => {
  const [research, styles] = await Promise.all([read("research.html"), read("assets/veyrost-corporate.css")]);
  const cards = [...research.matchAll(/<article class="card lab-note-card"[\s\S]*?<\/article>/g)].map((match) => match[0]);
  assert.equal(cards.length, 4);
  for (const card of cards) {
    assert.equal((card.match(/class="arrow-link"/g) || []).length, 3);
    assert.match(card, /READ TAJIK/);
  }
  assert.match(styles, /\.lab-note-card \.card-foot\{[^}]*flex-wrap:wrap/);
  assert.match(styles, /\.lab-note-links\{[^}]*flex-wrap:wrap/);
});