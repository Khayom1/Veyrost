import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { bindResponsiveLanguageSwitch } from "../assets/responsive-language-switch.mjs";

function createParent(name, children = []) {
  const parent = {
    name,
    children: [],
    get firstChild() { return this.children[0] || null; },
    settingsLink: null,
    insertBefore(node, reference) {
      if (node.parentElement) {
        const previous = node.parentElement.children.indexOf(node);
        if (previous >= 0) node.parentElement.children.splice(previous, 1);
      }
      const index = reference ? this.children.indexOf(reference) : -1;
      if (index < 0) this.children.push(node);
      else this.children.splice(index, 0, node);
      node.parentElement = this;
    },
    append(node) {
      this.insertBefore(node, null);
    },
    querySelector() {
      return this.settingsLink;
    }
  };
  for (const child of children) {
    parent.children.push(child);
    child.parentElement = parent;
  }
  return parent;
}

test("the single language selector moves into the mobile menu and returns to the header", () => {
  const switcher = { name: "language-switch", parentElement: null };
  const aura = { name: "aura" };
  const edit = { name: "edit" };
  const header = createParent("header-actions", [switcher, aura, edit]);
  const home = { name: "home" };
  const divider = { name: "divider" };
  const settings = { name: "settings" };
  const nav = createParent("mobile-nav", [home, divider, settings]);
  nav.settingsLink = settings;
  const listeners = new Map();
  const media = {
    matches: true,
    addEventListener(type, callback) { listeners.set(type, callback); },
    removeEventListener(type) { listeners.delete(type); }
  };
  const windowRef = {
    innerWidth: 390,
    matchMedia: () => media
  };

  const dispose = bindResponsiveLanguageSwitch({
    switcher,
    headerActions: header,
    mobileNav: nav,
    windowRef
  });

  assert.deepEqual(header.children.map(node => node.name), ["aura", "edit"]);
  assert.deepEqual(nav.children.map(node => node.name), ["home", "divider", "language-switch", "settings"]);

  media.matches = false;
  listeners.get("change")();
  assert.deepEqual(header.children.map(node => node.name), ["language-switch", "aura", "edit"]);
  assert.deepEqual(nav.children.map(node => node.name), ["home", "divider", "settings"]);

  dispose();
  assert.equal(listeners.size, 0);
});

test("resize fallback relocates the selector when matchMedia is unavailable", () => {
  const switcher = { name: "language-switch", parentElement: null };
  const header = createParent("header-actions", [switcher]);
  const settings = { name: "settings" };
  const nav = createParent("mobile-nav", [settings]);
  nav.settingsLink = settings;
  let resize;
  const windowRef = {
    innerWidth: 390,
    addEventListener(type, callback) { if (type === "resize") resize = callback; },
    removeEventListener() { resize = null; }
  };

  const dispose = bindResponsiveLanguageSwitch({
    switcher,
    headerActions: header,
    mobileNav: nav,
    windowRef
  });
  assert.equal(switcher.parentElement, nav);

  windowRef.innerWidth = 1024;
  resize();
  assert.equal(switcher.parentElement, header);

  dispose();
  assert.equal(resize, null);
});

test("missing page elements are a safe no-op", () => {
  const dispose = bindResponsiveLanguageSwitch({ switcher: null, windowRef: { innerWidth: 390 } });
  assert.equal(typeof dispose, "function");
  assert.doesNotThrow(dispose);
});

test("the corporate mobile menu exposes a 44px EN/RU/TJ selector", async () => {
  const css = await readFile(new URL("../assets/veyrost-corporate.css", import.meta.url), "utf8");
  const html = await readFile(new URL("../projects.html", import.meta.url), "utf8");
  const mobileRules = css.slice(css.lastIndexOf("@media(max-width:760px)"));
  assert.match(mobileRules, /#mobile-nav \.language-switch\{[^}]*display:flex!important/);
  assert.match(mobileRules, /#mobile-nav \.language-switch button\{[^}]*min-width:44px[^}]*min-height:44px/);
  assert.ok(mobileRules.includes("#mobile-nav.mobile-nav.open{max-height:calc(100vh - 80px);max-height:calc(100dvh - 80px);overflow-y:auto;"), "mobile menu remains scrollable in short landscape viewports");
  assert.match(html, /class="language-switch" role="group" aria-label="Interface language"/);
  assert.deepEqual([...html.matchAll(/data-lang="(en|ru|tj)"/g)].map(match => match[1]), ["en", "ru", "tj"]);
});

test("the site binds the existing language control without creating duplicate buttons", async () => {
  const site = await readFile(new URL("../assets/veyrost-site.js", import.meta.url), "utf8");
  assert.match(site, /bindResponsiveLanguageSwitch\(\{switcher:languageSwitch,headerActions,mobileNav:mobile,windowRef:window\}\)/);
  assert.match(site, /const languageSwitch=\$\("\.header-actions \.language-switch"\)/);
  assert.doesNotMatch(site, /languageSwitch\.cloneNode/);
});
