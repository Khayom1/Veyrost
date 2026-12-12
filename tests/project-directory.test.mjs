import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { filterProjects, getSafeRepositoryUrl } from "../assets/project-directory.mjs";

const projects = [
  {
    id: "bozorcha",
    name: "Bozorcha",
    repo: "bozorcha",
    group: "Commerce",
    type: "Marketplace",
    language: "TypeScript",
    status: "Prototype",
    description: "A marketplace for Tajikistan"
  },
  {
    id: "skillguard",
    name: "SkillGuard",
    repo: "SkillGuard",
    group: "AI & security",
    type: "AI skill security scanner",
    language: "JavaScript",
    status: "Active build",
    description: "A local-first scanner for agent bundles"
  }
];

test("canonical group keys filter correctly even when labels have translations", () => {
  const result = filterProjects(projects, {
    group: "Commerce",
    dictionary: { Commerce: "Тиҷорати электронӣ" }
  });
  assert.deepEqual(result.map((project) => project.id), ["bozorcha"]);
});

test("search includes localized group, type, status and description text", () => {
  const result = filterProjects(projects, {
    query: "зеҳни сунъӣ",
    dictionary: {
      "AI & security": "Зеҳни сунъӣ ва амният",
      "AI skill security scanner": "Сканери амнияти малакаҳои зеҳни сунъӣ"
    }
  });
  assert.deepEqual(result.map((project) => project.id), ["skillguard"]);
});

test("search spans repository identity, technology and descriptions", () => {
  assert.equal(filterProjects(projects, { query: "typescript" })[0].id, "bozorcha");
  assert.equal(filterProjects(projects, { query: "local-first" })[0].id, "skillguard");
  assert.equal(filterProjects(projects, { query: "skillguard" })[0].id, "skillguard");
});

test("empty query returns all projects and unknown groups return no results", () => {
  assert.equal(filterProjects(projects, { query: "   " }).length, 2);
  assert.deepEqual(filterProjects(projects, { group: "Not a category" }), []);
});

test("malformed project collections fail closed without throwing", () => {
  assert.deepEqual(filterProjects(null), []);
  assert.deepEqual(filterProjects([null, "invalid", { id: "valid", group: "Tools" }]), [
    { id: "valid", group: "Tools" }
  ]);
});

test("project filter options retain canonical values while labels are translated", async () => {
  const html = await readFile(new URL("../projects.html", import.meta.url), "utf8");
  const groups = [
    "All", "Core platform", "Platforms", "Commerce", "AI & security",
    "AI & interaction", "Developer tools", "Creative tools", "Data & research",
    "Experiments"
  ];
  for (const group of groups) {
    assert.ok(html.includes(`<option value="${group}">${group}</option>`), `missing stable option value for ${group}`);
  }
  assert.doesNotMatch(html, /<option[^>]+value="Private systems"/, "private categories do not appear in the public filter");
});

test("repository links accept only canonical HTTPS GitHub paths for the portfolio owner", () => {
  assert.equal(
    getSafeRepositoryUrl("https://github.com/Khayom1/Veyrost"),
    "https://github.com/Khayom1/Veyrost"
  );
  assert.equal(
    getSafeRepositoryUrl("https://github.com/Khayom1/Veyrost/"),
    "https://github.com/Khayom1/Veyrost"
  );

  for (const value of [
    null,
    "",
    "javascript:alert(1)",
    "http://github.com/Khayom1/Veyrost",
    "https://github.com.evil.example/Khayom1/Veyrost",
    "https://github.com:444/Khayom1/Veyrost",
    "https://user@github.com/Khayom1/Veyrost",
    "https://github.com/Khayom1/Veyrost?redirect=example.com",
    "https://github.com/Khayom1/Veyrost#section",
    "https://github.com/another-owner/Veyrost",
    "https://github.com/Khayom1/Veyrost/extra",
    "//github.com/Khayom1/Veyrost"
  ]) {
    assert.equal(getSafeRepositoryUrl(value), null, String(value));
  }
});

test("project profiles resolve header navigation and assets from their nested canonical URLs", async () => {
  const { routes, storagePaths } = await import("../hosting/portal-routes.mjs");
  const { allowedPortalAsset } = await import("../hosting/portal-assets.mjs");
  for (const slug of ["aura","bozorcha","shahrvand","skillguard","veyrost-devkit"]) {
    const html = await readFile(new URL("../project-"+slug+".html", import.meta.url), "utf8");
    const canonical = new URL("https://veyrost.com/projects/"+slug);
    for (const match of html.matchAll(/\b(?:href|src)="([^"]+)"/g)) {
      const value=match[1];
      if (value.startsWith("#") || /^https?:/.test(value)) continue;
      assert.ok(value.startsWith("/"), slug+": "+value+" must be root-relative");
      const path=new URL(value, canonical).pathname;
      assert.ok(routes.has(path)||storagePaths.has(path)||allowedPortalAsset(path), slug+": unresolved "+path);
    }
  }
});
