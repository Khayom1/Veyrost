"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const source = fs.readFileSync("assets/veyrost-i18n.js", "utf8");
const dictionaries = new Function(source.replace(
  "export const dictionaries = { en, ru, tj };",
  "return { en, ru, tj };"
))();
const pages = ["index.html","products.html","projects.html","company.html","contact.html","research.html","studio.html","engineering-status.html"];
test("shared localization module exports all three dictionaries and the new homepage copy", () => {
  assert.ok(source.trim().length > 0, "shared localization module must not be empty");
  assert.ok(source.includes("export const dictionaries = { en, ru, tj };"), "shared localization module must expose its named dictionary export");
  assert.ok(dictionaries && typeof dictionaries === "object", "shared localization dictionaries must load");
  for (const locale of ["en", "ru", "tj"]) {
    assert.ok(dictionaries[locale] && typeof dictionaries[locale] === "object", locale + " dictionary must be present");
  }
  for (const key of [
    "Start a project",
    "Explore services",
    "How a project starts",
    "See project brief templates",
    "Selected work",
    "Have a question before starting?"
  ]) {
    assert.ok(Object.hasOwn(dictionaries.ru, key), "missing Russian homepage translation: " + key);
    assert.ok(Object.hasOwn(dictionaries.tj, key), "missing Tajik homepage translation: " + key);
  }
});


const ignored = new Set(["VEYROST","EN","RU","TJ","01","02","03","04","05","06","07","19","TG","GH","AI","CV","NET","QA","DATA","LAB","V","node scripts/project-status.mjs"]);
const projectDataSource = fs.readFileSync("assets/projects-data.js", "utf8");
const { projects: projectRecords } = new Function(projectDataSource
  .replace("export const projects =", "const projects =")
  .replace("export const projectGroups =", "const projectGroups =") + "\nreturn { projects };"
)();
const invariantProjectText = new Set(projectRecords.flatMap((project) => [
  project.name,
  project.repo,
  project.language,
  project.repo + " · " + project.language
]).filter((value) => typeof value === "string"));

function decodeHtmlText(value) {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function visibleText(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .match(/>([^<>]+)</g) || [];
}

function localComparisonText(html) {
  return new Set([...html.matchAll(/data-compare-copy="[^"]+"[^>]*>([^<]*)</g)]
    .map(([, value]) => decodeHtmlText(value.replace(/\s+/g, " ").trim())));
}

function localComparisonLocaleBlock(site, locale) {
  const start = site.indexOf(`Object.assign(translations.${locale},{`);
  if (start < 0) return "";
  const end = site.indexOf("\n});", start);
  return site.slice(start, end < 0 ? site.length : end);
}


test("every visible static page text has Russian and Tajik translations", () => {
  for (const page of pages) {
    const html = fs.readFileSync(page, "utf8");
    const routeLocalCopy = page === "projects.html" ? localComparisonText(html) : new Set();
    const companyCopy = page === "company.html"
      ? JSON.parse(html.match(/const copy=(\{[^\n]+\});Object.assign/)[1])
      : {};
    for (const [, raw] of visibleText(html).map(x => [null, x.slice(1,-1)])) {
      const text = decodeHtmlText(raw.replace(/\s+/g, " ").trim());
      if (text.length < 2 || ignored.has(text) || invariantProjectText.has(text) ||
          routeLocalCopy.has(text) || /^[\d\s./%+–-]+$/.test(text)) continue;
      for (const locale of ["ru","tj"]) {
        assert.ok(
          Object.hasOwn(dictionaries[locale], text) ||
            Object.hasOwn(dictionaries.en, text) ||
            Object.hasOwn(companyCopy[locale] ?? {}, text),
          `${page}: missing ${locale} translation for "${text}"`
        );
      }
    }
  }
});

test("Project Comparison copy marked for local rendering has RU and TJ values", () => {
  const html = fs.readFileSync("projects.html", "utf8");
  const site = fs.readFileSync("assets/veyrost-site.js", "utf8");
  const keys = new Set([
    ...[...html.matchAll(/data-compare-copy="([^"]+)"/g)].map(([, key]) => key),
    ...[...html.matchAll(/data-compare-aria="([^"]+)"/g)].map(([, key]) => key)
  ]);
  assert.ok(keys.size > 0, "Project Comparison must expose local copy keys");
  for (const locale of ["ru", "tj"]) {
    const block = localComparisonLocaleBlock(site, locale);
    assert.ok(block, `${locale}: missing local comparison dictionary`);
    for (const key of keys) {
      assert.ok(block.includes(key + ":"), `${locale}: missing local comparison translation "${key}"`);
    }
  }
});

test("every dynamic project card field is localized in Russian and Tajik", () => {
  const data = fs.readFileSync("assets/projects-data.js", "utf8");
  const { projects, projectGroups } = new Function(data
    .replace("export const projects =", "const projects =")
    .replace("export const projectGroups =", "const projectGroups =") + "\nreturn { projects, projectGroups };"
  )();
  for (const locale of ["ru","tj"]) {
    for (const project of projects) {
      for (const field of ["group","type","status","description"]) {
        const value = project[field];
        assert.ok(
          Object.hasOwn(dictionaries[locale], value) || Object.hasOwn(dictionaries.en, value),
          `${locale}: missing project ${field} translation: "${value}"`
        );
      }
    }
    for (const group of projectGroups) {
      assert.ok(
        Object.hasOwn(dictionaries[locale], group) || Object.hasOwn(dictionaries.en, group),
        `${locale}: missing project filter translation: "${group}"`
      );
    }
  }
});

test("all seven corporate pages expose locale routes or controls and load the shared localization module", () => {
  for (const page of pages) {
    const html = fs.readFileSync(page, "utf8");
    if (page === "research.html") {
      for (const [locale, route] of [["en","research.html"],["ru","research-ru.html"],["tg","research-tg.html"]]) {
        assert.match(html, new RegExp(`href="${route}"[^>]*hreflang="${locale}"`));
      }
      assert.match(html, /class="language-switch research-language-switch"/);
    } else {
      for (const locale of ["en","ru","tj"]) assert.match(html, new RegExp(`data-lang="${locale}"`));
    }
    assert.ok(html.includes("assets/veyrost-site.js"));
  }
  const site = fs.readFileSync("assets/veyrost-site.js", "utf8");
  assert.ok(site.includes("veyrost-i18n.js"));
  assert.ok(site.includes('localStorage.setItem("veyrost-language"'));
  assert.ok(site.includes("new MutationObserver"));
});

test("search controls, document metadata and accessibility labels are localized", () => {
  for (const locale of ["ru","tj"]) {
    for (const value of ["Search repositories, features, languages…","Filter by engineering domain","Main navigation","Open navigation","Close navigation","Interface language","VEYROST home","SOURCE LINK UNAVAILABLE","Status","ENGINEERING STATUS ↗","PUBLIC","PRIVATE","PUBLIC REPOSITORY","PRIVATE REPOSITORY","OWNER ACCESS ONLY","SOURCE REPOSITORY ↗","No projects match this search. Try another term or category.","22 PUBLIC PROJECTS","MOVE MODE · DRAG ANY PROJECT CARD"]) {
      assert.ok(Object.hasOwn(dictionaries[locale], value), `${locale}: missing UI translation "${value}"`);
    }
    for (const value of [
      "VEYROST · Engineering Group",
      "Projects and open-source portfolio · VEYROST",
      "Company and engineering model · VEYROST",
      "Contact · VEYROST",
      "Research and engineering domains · VEYROST",
      "Configurable engineering workspace · VEYROST",
      "Engineering status · VEYROST"
    ]) assert.ok(Object.hasOwn(dictionaries[locale], value), `${locale}: missing page title "${value}"`);
  }
});

test("native select option labels are included in localization traversal", () => {
  const site = fs.readFileSync("assets/veyrost-site.js", "utf8");
  assert.match(site, /TEXTAREA\|INPUT\)/);
  assert.doesNotMatch(site, /TEXTAREA\|INPUT\|OPTION/);
  const page = fs.readFileSync("projects.html", "utf8");
  assert.match(page, /<option value="Core platform">Core platform<\/option>/);
});

test("localized repository search resolves locale data inside its renderer", () => {
  const site = fs.readFileSync("assets/veyrost-site.js", "utf8");
  const renderStart = site.indexOf("const render=()=>{");
  const filterCall = site.indexOf("filterProjects(all,{query,group,dictionary:localeDictionary})", renderStart);
  assert.ok(renderStart >= 0 && filterCall > renderStart, "localized filtering must run inside the project renderer");
  assert.match(site.slice(renderStart, filterCall), /localeDictionary=dictionaries\[language\]\|\|\{\}/);
  assert.ok(site.includes('import { filterProjects, getSafeRepositoryUrl } from "./project-directory.mjs";'));
  assert.match(site, /filterProjects\(all,\{query,group,dictionary:localeDictionary\}\)/);
});


test("repository search has an explicit accessible name and localized label", () => {
  const page = fs.readFileSync("projects.html", "utf8");
  const input = page.split("\\n").find(line => line.includes('id="project-search"'));
  assert.ok(input, "project search input must exist");
  assert.ok(input.includes('aria-label="Search repositories, features, languages…"'));
  assert.ok(fs.readFileSync("assets/veyrost-site.js", "utf8").includes("[placeholder],[title],[aria-label],[data-label]"));
  for (const locale of ["ru", "tj"]) {
    assert.ok(Object.hasOwn(dictionaries[locale], "Search repositories, features, languages…"), locale + " search label translation");
  }
});

test("3D service discovery copy is translated in Russian and Tajik", () => {
  const { ru, tj } = dictionaries;
  const keys = [
    "3D ENGINEERING / SERVICE OPERATIONS",
    "Two technicians. Seven cable connections. One restored control.",
    "Explore a deterministic 3D service sequence with rigged VEYROST robots, a service vehicle, responsive quality controls and a reduced-motion mode.",
    "OPEN 3D SERVICE SIMULATION ↗",
    "OPEN SERVICE SIMULATION ↗",
    "SERVICE CREW"
  ];
  for (const key of keys) {
    assert.ok(ru[key], "missing Russian translation for " + key);
    assert.ok(tj[key], "missing Tajik translation for " + key);
  }
});

test("Research uses direct localized routes while other page switchers retain explicit toggle states", async () => {
  for (const page of pages) {
    const html = await fs.promises.readFile(page, "utf8");
    const switcher = html.match(/<div class="language-switch(?:\s+research-language-switch)?"[\s\S]*?<\/div>/i)?.[0] || "";
    assert.ok(switcher, `${page}: missing language switcher`);
    if (page === "research.html") {
      assert.match(switcher, /class="language-switch research-language-switch"/);
      for (const [locale, route] of [["en","research.html"],["ru","research-ru.html"],["tg","research-tg.html"]]) {
        assert.match(switcher, new RegExp(`<a href="${route}"[^>]*hreflang="${locale}"`));
      }
      assert.match(switcher, /aria-current="page"/);
    } else {
      assert.match(switcher, /role="group" aria-label="Interface language"/);
      for (const [locale, pressed] of [["en", "true"], ["ru", "false"], ["tj", "false"]]) {
        assert.match(switcher, new RegExp(`data-lang="${locale}"[^>]*aria-pressed="${pressed}"`));
      }
    }
  }
  const site = await fs.promises.readFile("assets/veyrost-site.js", "utf8");
  assert.match(site, /setAttribute\("aria-pressed",String\(active\)\)/);
});

test("document title, description, Open Graph and Twitter metadata are localized from their original values", () => {
  const site = fs.readFileSync("assets/veyrost-site.js", "utf8");
  for (const selector of [
    'meta[name="description"]',
    'meta[property="og:title"]',
    'meta[property="og:description"]',
    'meta[name="twitter:title"]',
    'meta[name="twitter:description"]'
  ]) assert.ok(site.includes(selector), "missing metadata localization selector: " + selector);

  for (const page of pages) {
    const html = fs.readFileSync(page, "utf8");
    const values = [
      html.match(/<title>([\s\S]*?)<\/title>/i)?.[1]?.trim(),
      html.match(/<meta name="description" content="([^"]+)"/i)?.[1],
      html.match(/<meta property="og:title" content="([^"]+)"/i)?.[1],
      html.match(/<meta property="og:description" content="([^"]+)"/i)?.[1],
      html.match(/<meta name="twitter:title" content="([^"]+)"/i)?.[1],
      html.match(/<meta name="twitter:description" content="([^"]+)"/i)?.[1]
    ].filter(Boolean);
    for (const value of values) for (const locale of ["ru", "tj"]) {
      assert.ok(Object.hasOwn(dictionaries[locale], value) || Object.hasOwn(dictionaries.en, value),
        page + ": missing " + locale + " metadata translation for \"" + value + "\"");
    }
  }
});

test("homepage metadata and company profile describe digital products and software in every locale", () => {
  const home = fs.readFileSync("index.html", "utf8");
  const company = fs.readFileSync("company.html", "utf8");
  const source = home.match(/<meta name="description" content="([^"]+)"/)[1];
  const organization = JSON.parse(home.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1])["@graph"].find(item=>item["@type"]==="Organization");
  assert.equal(organization.description, source);
  assert.ok(company.includes(source));
  const scope = company.match(/<p>(VEYROST currently develops software only\.[^<]+)<\/p>/)[1];
  for (const [locale, terms, exclusion] of [
    ["en", ["digital products","applications","web platforms","developer tools","automation"],"do not manufacture"],
    ["ru", ["цифровые продукты","приложения","веб-платформы","инструменты для разработчиков","автоматизации"],"не производим"],
    ["tj", ["маҳсулоти рақамӣ","барномаҳо","платформаҳои веб","абзорҳои барномасозӣ","автоматикунонӣ"],"истеҳсол намекунем"]
  ]) {
    for(const term of terms)assert.ok(dictionaries[locale][source].includes(term), term);
    assert.ok(dictionaries[locale][scope].includes(exclusion));
  }
});
