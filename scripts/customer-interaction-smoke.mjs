import assert from "node:assert/strict";
import { once } from "node:events";
import { readFile, realpath } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, resolve } from "node:path";
import { chromium } from "playwright";
import worker from "../hosting/portal-worker.mjs";

const root = await realpath(process.argv[2]);
const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css",
  ".js": "application/javascript",
  ".mjs": "application/javascript",
  ".png": "image/png",
  ".svg": "image/svg+xml",
};
const env = {ASSETS: {async fetch(request) {
  const path = new URL(request.url).pathname;
  const file = resolve(root, "." + path);
  assert.ok(file.startsWith(root + "/"));
  try {
    const data = await readFile(file);
    return new Response(data, {headers: {"content-type": types[extname(file)] ?? "application/octet-stream"}});
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return new Response(null, {status: 404});
  }
}}};
const server = createServer(async (request, response) => {
  try {
    const result = await worker.fetch(new Request("http://" + request.headers.host + request.url), env);
    response.writeHead(result.status, Object.fromEntries(result.headers));
    response.end(Buffer.from(await result.arrayBuffer()));
  } catch (error) {
    response.writeHead(500);
    response.end(String(error));
  }
});
server.listen(0, "127.0.0.1");
await once(server, "listening");
const origin = "http://127.0.0.1:" + server.address().port;
let browser;

try {
  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.VEYROST_CHROMIUM || undefined
  });
  const errors = [];
  for (const [width, locale, htmlLang, heading, services, help] of [
    [320, "tj", "tg", "Оғози лоиҳа", "/services-tg", "/help-tg"],
    [390, "ru", "ru", "Начать проект", "/services-ru", "/help-ru"],
    [1440, "en", "en", "Start a project", "/services", "/help"]
  ]) {
    const context = await browser.newContext({viewport: {width, height: 850}, reducedMotion: "reduce"});
    await context.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname !== "/assets/veyrost-auth-client.mjs") return route.continue();
      // Exercise only the logged-out order screen. Portal submissions never reach Supabase.
      return route.fulfill({
        contentType: "application/javascript",
        body: "export const supabase={auth:{getUser:async()=>({data:{user:null}}),getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>({})}};"
      });
    });
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    page.on("pageerror", error => errors.push(error.message));
    page.on("response", response => {
      if (response.url().startsWith(origin) && response.status() >= 400) {
        errors.push(response.status() + " " + new URL(response.url()).pathname);
      }
    });
    const open = async pathname => {
      const response = await page.goto(origin + pathname);
      assert.equal(response.status(), 200, pathname);
    };
    const menu = page.locator("#menu-toggle");
    await open("/");
    assert.equal(await page.locator(".home-quick-links").isVisible(), width >= 981);
    assert.equal(await page.locator(".footer").getByRole("link", {name: "VEYROST", exact: true}).count(), 1);
    await page.keyboard.press("Tab");
    assert.equal(await page.locator(":focus").getAttribute("href"), "#main-content");
    await page.keyboard.press("Tab");
    assert.equal(await page.locator(":focus").getAttribute("id"), "menu-toggle");
    await page.keyboard.press("Enter");
    assert.equal(await menu.getAttribute("aria-expanded"), "true");
    if (locale !== "en") {
      await page.locator("#language-menu-toggle").click();
      await page.locator("#language-menu button[data-lang=" + locale + "]").click();
      assert.equal(await page.locator(":focus").getAttribute("id"), "language-menu-toggle");
    }
    await page.waitForFunction(lang => document.documentElement.lang === lang, htmlLang);
    assert.ok((await page.locator("#language-menu-toggle").getAttribute("aria-label")).startsWith(locale.toUpperCase()));
    assert.equal(await page.locator(".home-quick-links [data-service-guide]").getAttribute("href"), services);
    if (await menu.getAttribute("aria-expanded") !== "true") await menu.click();
    assert.equal(await page.locator("#mobile-nav [data-service-guide]").getAttribute("href"), services);
    assert.equal(await page.locator("#mobile-nav [data-help-center]").getAttribute("href"), help);
    await page.keyboard.press("Escape");
    assert.equal(await menu.getAttribute("aria-expanded"), "false");
    assert.equal(await page.locator(":focus").getAttribute("id"), "menu-toggle");
    assert.equal(await page.locator("#home-order-cta").textContent(), heading);
    assert.equal(await page.locator("#aura-toggle, #layout-toggle, #menu-repair-notice").count(), 0);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));

    assert.match(await page.locator("#home-order-cost").textContent(), /20 VRC/);
    await page.locator("#home-order-cta").click();
    await page.waitForURL(url => /^\/account(?:\.html)?$/.test(url.pathname));
    const destination = await page.evaluate(() => localStorage.getItem("veyrost-auth-next"));
    assert.match(destination ?? "", /\/orders#order-form/);

    await open("/projects");
    const projects = page.locator("#project-grid .project-card");
    assert.equal(await projects.count(), 22);
    await page.locator("#project-search").fill("skillguard");
    assert.equal(await projects.count(), 1);
    assert.match(await projects.first().textContent(), /SkillGuard/);
    await page.locator("#project-search").fill("veyrost-missing-project-sample");
    assert.equal(await projects.count(), 0);

    await open("/contact");
    assert.equal(await page.locator("#support-email-channel a[href^=mailto]").textContent(), "prafessorittiloot@gmail.com");
    assert.deepEqual(errors, [], "Customer pages must load all first-party resources without runtime errors");
    console.log("PASS landing, navigation, order intake, project filtering and contact:", width, htmlLang);
    await context.close();
  }
} finally {
  await browser?.close();
  server.close();
}
