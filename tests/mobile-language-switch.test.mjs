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

test("the single language selector remains in the visible header at mobile and desktop widths", () => {
  const switcher = { name: "language-switch", parentElement: null };
  const aura = { name: "aura" };
  const header = createParent("header-actions", [switcher, aura]);
  const nav = createParent("mobile-nav", []);
  const media = { matches: true, addEventListener() {}, removeEventListener() {} };
  const windowRef = { innerWidth: 390, matchMedia: () => media };
  const dispose = bindResponsiveLanguageSwitch({ switcher, headerActions: header, mobileNav: nav, windowRef });
  assert.equal(switcher.parentElement, header);
  assert.deepEqual(nav.children, []);
  media.matches = false;
  assert.equal(switcher.parentElement, header);
  dispose();
});

test("resize does not relocate the language selector into the collapsed menu", () => {
  const switcher = { name: "language-switch", parentElement: null };
  const header = createParent("header-actions", [switcher]);
  const nav = createParent("mobile-nav", []);
  let resize;
  const windowRef = {
    innerWidth: 390,
    addEventListener(type, callback) { if (type === "resize") resize = callback; },
    removeEventListener() { resize = null; }
  };
  const dispose = bindResponsiveLanguageSwitch({ switcher, headerActions: header, mobileNav: nav, windowRef });
  assert.equal(switcher.parentElement, header);
  windowRef.innerWidth = 1024;
  resize?.();
  assert.equal(switcher.parentElement, header);
  assert.deepEqual(nav.children, []);
  dispose();
  assert.equal(resize, undefined);
});

test("missing page elements are a safe no-op", () => {
  const dispose = bindResponsiveLanguageSwitch({ switcher: null, windowRef: { innerWidth: 390 } });
  assert.equal(typeof dispose, "function");
  assert.doesNotThrow(dispose);
});

test("the mobile header keeps a visible, touch-friendly EN/RU/TJ selector", async () => {
  const css = await readFile(new URL("../assets/veyrost-corporate.css", import.meta.url), "utf8");
  const html = await readFile(new URL("../projects.html", import.meta.url), "utf8");
  const mobileRules = css.slice(css.indexOf("@media(max-width:760px)"));
  assert.match(css, /\.site-header \.header-actions \.language-switch\{display:flex!important;visibility:visible!important/);
  assert.match(css, /\.site-header \.language-switch \.language-trigger\{[^}]*min-height:44px!important/);
  assert.match(css, /\.site-header \.language-switch \.language-menu :is\(button,a\)\{[^}]*width:100%!important[^}]*min-height:44px!important/);
  assert.match(css, /html,body\{width:100%;max-width:100%;min-width:0;overflow-x:hidden\}/);
  assert.match(html, /class="language-switch" role="group" aria-label="Interface language"/);
  assert.deepEqual([...html.matchAll(/data-lang="(en|ru|tj)"/g)].map(match => match[1]), ["en", "ru", "tj"]);
});

test("the site binds the existing language control without creating duplicate buttons", async () => {
  const site = await readFile(new URL("../assets/veyrost-site.js", import.meta.url), "utf8");
  assert.match(site, /bindResponsiveLanguageSwitch\(\{switcher:languageSwitch,headerActions,mobileNav:mobile,windowRef:window\}\)/);
  assert.match(site, /const languageSwitch=\$\("\.header-actions \.language-switch"\)/);
  assert.doesNotMatch(site, /languageSwitch\.cloneNode/);
});
