"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const html = fs.readFileSync("index.html", "utf8");
const site = fs.readFileSync("assets/veyrost-site.js", "utf8");
const css = fs.readFileSync("assets/veyrost-corporate.css", "utf8");
const dataSource = fs.readFileSync("assets/projects-data.js", "utf8");
const projects = new Function(dataSource
  .replace("export const projects =", "const projects =")
  .replace("export const projectGroups =", "const projectGroups =") + "\nreturn projects;")();

test("main page is a corporate multi-page overview, not a single-page overlay", () => {
  assert.match(html, /<h1[^>]*>Request software or build your own project<\/h1>/);
  assert.match(html, /href="https:\/\/studio\.veyrost\.com\/"[^>]*>Open VEYROST Studio<\/a>/);
  assert.match(html, /href="https:\/\/studio\.veyrost\.com\/about"[^>]*>About VEYROST Studio<\/a>/);
  assert.match(html, /data-service-guide href="services\.html"/);
  for (const page of ["projects.html","studio.html","company.html","research.html","contact.html"]) {
    assert.ok(fs.existsSync(page), `missing page: ${page}`);
  }
  assert.match(html, /assets\/veyrost-corporate\.css/);
  assert.match(html, /assets\/veyrost-site\.js/);
});

test("the production interface keeps experimental controls out of customer pages", () => {
  const files = fs.readFileSync("hosting/portal-routes.mjs", "utf8").matchAll(/^  "([^"]+\.html)",/gm);
  for (const [, path] of files) {
    assert.doesNotMatch(fs.readFileSync(path, "utf8"), /id="(?:aura-toggle|aura-camera|aura-pointer|layout-toggle|menu-repair-notice)"/, path);
  }
  assert.doesNotMatch(site, /aura-engine|matter-engine|repair-mission|menu-repair-notice/);
});

test("workspace indexes the approved public categories", () => {
  const studio=fs.readFileSync("studio.html","utf8");
  assert.equal((studio.match(/class="card workspace-module" data-veyrost-layout-item/g)||[]).length,6);
  assert.doesNotMatch(studio,/data-layout-id="workspace-private"/);
  assert.doesNotMatch(studio,/\d+ PRIVATE PROJECT/i);
});

test("the directory contains only approved public repository records", () => {
  assert.equal(projects.length,22);
  assert.equal(new Set(projects.map(p=>p.id)).size,22);
  const publicProjects=projects.filter(p=>p.visibility!=="private");
  const privateProjects=projects.filter(p=>p.visibility==="private");
  assert.equal(publicProjects.length,22);
  assert.equal(privateProjects.length,0);
  for (const project of publicProjects) {
    assert.ok(project.name && project.repo && project.description);
    assert.match(project.url,/^https:\/\/github\.com\/Khayom1\//);
  }
  assert.ok(projects.every(p=>p.visibility!=="private" && p.url));
  assert.ok(projects.some(p=>p.repo==="SkillGuard"));
  assert.ok(projects.some(p=>p.repo==="WAYLINE-RADIO"));
  assert.ok(projects.some(p=>p.repo==="Scancam"));
  assert.ok(projects.some(p=>p.repo==="textivo"));
});

test("shared script binds all three language buttons and keeps selectors valid", () => {
  assert.ok(site.includes('const button=event.target?.closest?.("[data-lang]")'));
  assert.equal(site.includes("$$$"), false);
  assert.equal(/^\\s*\\$\\("\\[data-lang\\]"\\)/m.test(site), false);
  for (const locale of ["en","ru","tj"]) assert.ok(html.includes('data-lang="' + locale + '"'));
  assert.ok(!site.includes('window.location.assign("spatial.html?source=homepage")'));
  assert.ok(css.includes("@media(max-width:760px)") && css.includes(".language-switch{display:flex}"));
});

test("navigation menu and settings entry are visible and available on every page", () => {
  for (const page of ["index.html","projects.html","studio.html","company.html","research.html","contact.html"]) {
    const html = fs.readFileSync(page, "utf8");
    assert.match(html, /id="menu-toggle"/);
    assert.match(html, /id="mobile-nav"/);
    assert.match(html, /href="studio.html#workspace-settings"/);
    assert.match(html,/assets\/veyrost-corporate\.css(?:\?v=[^"]+)?/);
  }
  assert.ok(css.includes(".menu-toggle{display:inline-flex"));
  assert.ok(css.includes(".mobile-nav.open{display:grid"));
  const studioHtml = fs.readFileSync("studio.html", "utf8");
  assert.match(studioHtml, /id="workspace-settings"/);
});
test("shared initialization uses querySelectorAll for every multi-element control list", () => {
  for (const selector of [
    '[data-close-menu]',
    '[placeholder],[title],[aria-label],[data-label]',
    '[data-lang]',
    '[data-local-toggle]'
  ]) {
    assert.ok(site.includes('$$("' + selector + '")'), 'querySelectorAll missing for ' + selector);
  }
});

test("browser storage failures do not abort language or settings controls", () => {
  assert.match(site,/try\{language=localStorage\.getItem\("veyrost-language"\)/);
  assert.match(site,/try\{saved=localStorage\.getItem\(key\)\}catch\(_\)\{\}/);
  assert.match(site,/try\{localStorage\.setItem\(key,String\(next\)\)\}catch\(_\)\{persisted=false\}/);
});

test("project directory has real search, category filters and count feedback", () => {
  const page=fs.readFileSync("projects.html","utf8");
  assert.match(page,/id="project-search"/);
  assert.match(page,/id="project-filter"/);
  assert.match(page,/id="project-grid"/);
  assert.match(site,/const render=\(\)=>/);
  assert.match(site,/projectGroups|project-filter/);
});

test("interface language controls expose English, Russian and Tajik", () => {
  for (const lang of ["en","ru","tj"]) assert.match(html,new RegExp(`data-lang="${lang}"`));
  assert.match(site,/const\s+translations\s*=/);
});

test("layout editor and project filtering are available on mobile", () => {
  assert.match(css,/@media\(max-width:760px\)/);
  assert.match(css,/\.project-grid\{grid-template-columns:1fr\}/);
  assert.match(css,/\.studio-layout\{grid-template-columns:1fr\}/);
});

test("mobile menus and footers do not repeat the Contact destination", () => {
  for (const page of ["index.html","projects.html","studio.html","company.html","research.html"]) {
    const source=fs.readFileSync(page,"utf8");
    assert.doesNotMatch(source,/data-close-menu data-label="contact">Contact<\/a><a href="contact\.html" data-label="contact">Contact/);
    assert.doesNotMatch(source,/<a href="contact\.html">Contact<\/a><a href="contact\.html" data-label="contact">Contact/);
  }
});

test("the public project directory does not disclose excluded records or counts", () => {
  const page=fs.readFileSync("projects.html","utf8");
  assert.match(page,/22 featured public software projects/);
  assert.doesNotMatch(page,/private systems|unlinked project records|OWNER ACCESS ONLY/i);
  assert.match(page,/22 PUBLIC PROJECTS/);
});

test("Escape closes an open navigation and restores focus to its trigger", () => {
  assert.ok(site.includes("const closeMobileMenu=({restoreFocus=false}={})=>{"));
  assert.ok(site.includes('const wasOpen=Boolean(mobile?.classList.contains("open"));'));
  assert.ok(site.includes("if(restoreFocus&&wasOpen)menu?.focus();"));
  assert.match(site,/event.key==="Escape"&&languageMenu\?\.hidden!==false&&mobile\?\.classList\.contains\("open"\)/);
  assert.match(site,/closeMobileMenu\(\{restoreFocus:true\}\)/);
});

test("project cards validate repository URLs before creating external links", () => {
  assert.match(site, /getSafeRepositoryUrl\(p\.url\)/);
  assert.match(site, /href="\$\{escapeHTML\(repositoryUrl\)\}"/);
  assert.match(site, /rel="noopener noreferrer">SOURCE REPOSITORY/);
  assert.doesNotMatch(site, /href="\$\{p\.url\}"/);
  assert.match(site, /data-layout-id="project-\$\{escapeHTML\(p\.id\)\}"/);
});

test("navigation accessible names follow open state and the selected locale", () => {
  assert.match(site, /function navigationLabel\(open\)/);
  assert.match(site, /navigationLabel\(false\)/);
  assert.match(site, /navigationLabel\(open\)/);
  assert.match(site, /navigationLabel\(Boolean\(mobile\?\.classList\.contains\("open"\)\)\)/);
  assert.match(site, /el\.setAttribute\("aria-pressed",String\(active\)\)/);
});

test("language controls expose accessible group semantics and active locale state across corporate pages", () => {
  for (const page of ["index.html", "projects.html", "studio.html", "company.html", "research.html", "contact.html"]) {
    const source = fs.readFileSync(page, "utf8");
    if (page === "research.html") {
      assert.match(source, /class="language-switch research-language-switch" role="group" aria-label="Interface language"/);
      assert.match(source, /id="language-menu-toggle"/);
      assert.ok(source.includes('id="language-menu"') && source.includes('<a href="research.html" hreflang="en" lang="en" aria-current="page">English'));
      assert.match(source, /<a href="research-ru.html" hreflang="ru" lang="ru">Русский/);
      assert.match(source, /<a href="research-tg.html" hreflang="tg" lang="tg">Тоҷикӣ/);
      continue;
    }
    assert.match(source, /class="language-switch" role="group" aria-label="Interface language"/);
    assert.match(source, /data-lang="en" class="active" aria-pressed="true"/);
    assert.match(source, /data-lang="ru" aria-pressed="false"/);
    assert.match(source, /data-lang="tj" aria-pressed="false"/);
  }
});

test("mobile corporate header keeps the VEYROST brand mark and language controls visible", () => {
  assert.match(css, /\.site-header \.brand\{display:flex!important/);
  assert.match(css, /\.site-header \.brand-name,\.site-header \.brand-sub\{display:none!important/);
  assert.match(css, /\.site-header \.header-actions>\.language-switch\{display:flex!important/);
});

test("mobile workspace reflows quick-access controls instead of hiding the sidebar", () => {
  assert.match(css, /\.studio-sidebar\{display:block!important/);
  assert.match(css, /\.studio-layout\{grid-template-columns:minmax\(0,1fr\)!important\}/);
  const studio = fs.readFileSync("studio.html", "utf8");
  assert.match(studio, /class="studio-sidebar"/);
});

test("reduced motion follows the operating system but permits an explicit full-motion choice", () => {
  assert.match(site, /window\.matchMedia\?\.\("\(prefers-reduced-motion: reduce\)"\)/);
  assert.match(site, /veyrost-motion-full/);
  assert.match(css, /html:not\(\.veyrost-motion-full\)/);
  assert.match(css, /html\.reduced-motion/);
  const studio = fs.readFileSync("studio.html", "utf8");
  assert.match(studio, /Limit interface movement where supported/);
});
