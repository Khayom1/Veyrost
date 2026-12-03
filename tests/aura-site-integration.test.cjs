"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const html = fs.readFileSync("index.html", "utf8");
const site = fs.readFileSync("assets/veyrost-site.js", "utf8");
const layoutStorage = fs.readFileSync("assets/layout-storage.mjs", "utf8");
const auraEngine = fs.readFileSync("aura-engine.mjs", "utf8");
const css = fs.readFileSync("assets/veyrost-corporate.css", "utf8");
const dataSource = fs.readFileSync("assets/projects-data.js", "utf8");
const projects = new Function(dataSource
  .replace("export const projects =", "const projects =")
  .replace("export const projectGroups =", "const projectGroups =") + "\nreturn projects;")();

test("main page is a corporate multi-page overview, not a single-page overlay", () => {
  assert.ok(html.includes("ENGINEERING") && html.includes("WHAT'S NEXT."));
  for (const page of ["projects.html","studio.html","company.html","research.html","contact.html"]) {
    assert.ok(fs.existsSync(page), `missing page: ${page}`);
  }
  assert.match(html, /assets\/veyrost-corporate\.css/);
  assert.match(html, /assets\/veyrost-site\.js/);
});

test("main navigation retains AURA and a separate opt-in layout control", () => {
  assert.match(html, /id="aura-toggle"[^>]*aria-pressed="false"/);
  assert.match(html, /id="layout-toggle"[^>]*aria-pressed="false"/);
  assert.doesNotMatch(html, /id="layout-toggle"[^>]*hidden/);
  assert.match(html, /href="projects\.html"/);
  assert.match(html, /href="studio\.html"/);
});

test("camera is hidden and exactly one conventional arrow cursor is mounted", () => {
  assert.match(html, /id="aura-camera" class="aura-cam"[^>]*aria-hidden="true"/);
  assert.equal((html.match(/id="aura-pointer"/g) || []).length, 1);
  assert.match(html, /id="aura-pointer"[^>]*>\s*<svg/);
  assert.match(html, /<path d="M2 1 L2 27/);
  assert.match(css, /html\.aura-active,html\.aura-active \*\{cursor:none!important\}/);
});

test("shared AURA controller requests access only after the user activates the button", () => {
  assert.match(site, /import \{ AuraController \} from "\.\.\/aura-engine\.mjs"/);
  assert.match(site, /document\.addEventListener\("click",event=>\{[\s\S]*?const auraTarget=event\.target\?\.closest\?\.\("#aura-toggle"\)/);
  assert.match(site, /await controller\.start\(\)/);
  assert.match(site, /await controller\.stop\(\)/);
  assert.match(auraEngine, /getUserMedia/);
});

test("layout editing is always available independently of AURA", () => {
  assert.ok(site.includes("editButton.hidden=false"));
  assert.ok(site.includes("editMode=Boolean(value);"));
  assert.equal(site.includes("editMode=Boolean(value)&&Boolean(controller?.active)"), false);
  assert.ok(site.includes("layout-toggle"));
  assert.ok(site.includes("veyrost-layout-editing"));
  assert.ok(site.includes('startDrag(detail.x,detail.y,"hand")'));
  assert.ok(site.includes('moveDrag(x,y,"hand")'));
});

test("workspace categories and project cards are movable, including the private category", () => {
  const studio=fs.readFileSync("studio.html","utf8");
  assert.match(site, /addEventListener\("pointerdown"/);
  assert.match(site, /addEventListener\("pointermove"/);
  assert.match(site, /data-veyrost-layout-item/);
  assert.match(site, /saveLayout\(window\.localStorage,movable\(\)\)/);
  assert.match(layoutStorage, /export function saveLayout\(storage, elements\)/);
  assert.equal((studio.match(/class="card workspace-module" data-veyrost-layout-item/g)||[]).length,7);
  assert.match(studio,/data-layout-id="workspace-private"/);
  assert.match(studio,/1 PRIVATE PROJECT/);
});

test("the directory contains every repository record without exposing private source links", () => {
  assert.equal(projects.length,24);
  assert.equal(new Set(projects.map(p=>p.id)).size,24);
  const publicProjects=projects.filter(p=>p.visibility!=="private");
  const privateProjects=projects.filter(p=>p.visibility==="private");
  assert.equal(publicProjects.length,23);
  assert.equal(privateProjects.length,1);
  for (const project of publicProjects) {
    assert.ok(project.name && project.repo && project.description);
    assert.match(project.url,/^https:\/\/github\.com\/Khayom1\//);
  }
  assert.equal(privateProjects[0].repo,"telegram-channel-mcp");
  assert.equal(privateProjects[0].url,null);
  assert.match(site,/p\.visibility==="private"[\s\S]*OWNER ACCESS ONLY/);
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
  assert.ok(site.includes('const auraTarget=event.target?.closest?.("#aura-toggle")'));
  assert.ok(site.includes('const editTarget=event.target?.closest?.("#layout-toggle")'));
  assert.ok(site.includes("setEditMode(!editMode);"));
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
  assert.ok(site.includes('const statusNode=$("#aura-status");'));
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

test("the public project directory explains its private entry without claiming a public source link", () => {
  const page=fs.readFileSync("projects.html","utf8");
  assert.match(page,/23 public repositories and one private project record/);
  assert.match(page,/private source code and implementation details remain hidden/);
  assert.match(page,/23 PUBLIC \+ 1 PRIVATE/);
});

test("menu technician repair keeps its required choreography when reduced motion is enabled", () => {
  assert.ok(site.includes('import { applyMotionPreference } from "./motion-preferences.mjs?v=20261202-mobilefix1";'));
  assert.ok(site.includes("applyMotionPreference(window);"));
  assert.ok(site.includes("const wait = ms => new Promise(resolve => window.setTimeout(resolve, Math.max(0, Number(ms) || 0)));"));
  assert.ok(site.includes("every awaited step resolves immediately and the menu teleports home"));
  assert.ok(site.includes("const makeTechnician=(number,accent)=>"));
  assert.ok(site.includes("const wireSequence=(async()=>{"));
  assert.ok(site.includes("Reveal the real MENU only after the repair sequence is complete."));
});


test("homepage repair renders the existing technician sequence with the rigged GLB crew", () => {
  const crew = fs.readFileSync("assets/technician-crew-3d.mjs", "utf8");
  const home = fs.readFileSync("index.html", "utf8");
  const css = fs.readFileSync("assets/veyrost-corporate.css", "utf8");
  assert.ok(site.includes('import("./technician-crew-3d.mjs?v=20261203-glb-crew1")'));
  assert.ok(site.includes("crew3D?.destroy()"));
  assert.ok(crew.includes('robot-technician.glb'));
  assert.ok(crew.includes('robot-assistant.glb'));
  assert.ok(crew.includes('service-vehicle.glb'));
  assert.ok(crew.includes('three/addons/loaders/GLTFLoader.js'));
  assert.ok(crew.includes('overlay.classList.add("veyrost-3d-ready")'));
  assert.ok(css.includes(".veyrost-repair-layer .veyrost-crew-canvas"));
  assert.ok(css.includes(".veyrost-repair-layer.veyrost-3d-ready .veyrost-tech-person>svg"));
  assert.ok(home.includes('type="importmap"'));
  assert.ok(home.includes("veyrost-site.js?v=20261203-glb-crew1"));
  assert.ok(site.includes("const wireSequence=(async()=>{"));
});

test("Escape closes an open navigation and restores focus to its trigger", () => {
  assert.ok(site.includes("const closeMobileMenu=({restoreFocus=false}={})=>{"));
  assert.ok(site.includes('const wasOpen=Boolean(mobile?.classList.contains("open"));'));
  assert.ok(site.includes("if(restoreFocus&&wasOpen)menu?.focus();"));
  assert.ok(site.includes('if(event.key==="Escape")closeMobileMenu({restoreFocus:true})'));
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
      assert.match(source, /<a href="research.html" hreflang="en" lang="en" aria-current="page">EN<\/a>/);
      assert.match(source, /<a href="research-ru.html" hreflang="ru" lang="ru">RU<\/a>/);
      assert.match(source, /<a href="research-tg.html" hreflang="tg" lang="tg">TJ<\/a>/);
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
