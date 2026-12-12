import assert from "node:assert/strict";
import { once } from "node:events";
import { readFile, realpath } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, resolve } from "node:path";
import { chromium } from "playwright";
import worker from "../hosting/portal-worker.mjs";
import { BRIEF_STORAGE_KEY } from "../assets/project-brief.mjs";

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
    [320, "tj", "tg", "Фармоиши таҳия", "/services-tg", "/help-tg"],
    [390, "ru", "ru", "Заказать разработку", "/services-ru", "/help-ru"],
    [1440, "en", "en", "Request development", "/services", "/help"]
  ]) {
    const context = await browser.newContext({viewport: {width, height: 850}, reducedMotion: "reduce"});
    let signedIn = false;
    await context.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname !== "/assets/veyrost-auth-client.mjs") return route.continue();
      // These fixtures keep account and order actions off Supabase.
      const user = signedIn ? {id: "brief-test-user", email: "brief-test@example.invalid", email_confirmed_at: "2026-12-07"} : null;
      return route.fulfill({
        contentType: "application/javascript",
        body: `const user=${JSON.stringify(user)};
          const session=user?{user}:null;
          export const supabase={
            auth:{
              getUser:async()=>({data:{user}}),
              getSession:async()=>({data:{session}}),
              mfa:{getAuthenticatorAssuranceLevel:async()=>({data:{currentLevel:"aal1",nextLevel:"aal1"}})},
              onAuthStateChange:()=>({})
            },
            from:table=>({
              insert:async payload=>{
                if(table!=="orders" || !user || window.submittedOrder)throw Error("unexpected write");
                window.submittedOrder={...payload,id:"order-1",status:"submitted",created_at:new Date().toISOString()};
                return {error:null};
              },
              select:()=>({
                eq:(key,id)=>({order:async()=>({
                  data:table==="orders" && key==="customer_id" && id===user?.id && window.submittedOrder
                    ?[window.submittedOrder]:[]
                })}),
                in:()=>({data:[],order:async()=>({data:[]})}),
                order(){return this;},
                range:async()=>({data:[]})
              })
            }),
            rpc:async name=>{if(name!=="vrc_wallet")throw Error("unexpected write");return {data:{balance:100,monthly:100,bonus:0,history:[]}};}
          };`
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
    const studioLink = page.locator("a[href=\"https://studio.veyrost.com/\"]").filter({hasText: /Studio/});
    assert.ok(await studioLink.count() >= 1, "Studio entry point is present");
    assert.equal(await page.locator("#home-studio").count(), 1);
    assert.equal(await page.locator("#home-studio").locator("..").locator("..").locator("a[href=\"https://studio.veyrost.com/about\"]").count(), 1);
    assert.equal(await page.locator("#aura-toggle, #layout-toggle, #menu-repair-notice").count(), 0);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));

    assert.match(await page.locator("#home-order-cost").textContent(), /20 VRC/);
    await page.locator("#home-order-cta").click();
    await page.waitForURL(url => /^\/account(?:\.html)?$/.test(url.pathname));
    const destination = await page.evaluate(() => localStorage.getItem("veyrost-auth-next"));
    assert.match(destination ?? "", /\/orders#order-form/);

    const briefPath = help.replace("/help", "/brief");
    await open(services);
    const serviceBriefLink = page.locator("#service-brief-link");
    assert.equal(await serviceBriefLink.getAttribute("href"), briefPath);
    assert.ok(await page.locator("#service-brief-note").isVisible());
    await serviceBriefLink.click();
    await page.waitForURL(origin + briefPath);
    await page.locator("#brief-form").waitFor();
    assert.equal(await page.locator("html").getAttribute("lang"), htmlLang);
    // WCAG 3.3.1/3.3.2/4.1.3: localized visible field errors, association and focus.
    await page.locator("#brief-form button[type=submit]").click();
    assert.equal(await page.locator("#brief-title").getAttribute("aria-invalid"), "true");
    assert.ok(await page.locator("#brief-title-error").isVisible());
    assert.match(await page.locator("#brief-title").getAttribute("aria-describedby"), /brief-title-error/);
    assert.equal(await page.locator(":focus").getAttribute("id"), "brief-title");
    assert.ok(await page.locator("#brief-validation-summary").isVisible());
    await page.locator("#brief-title").fill("Partial project");
    assert.equal(await page.locator("#brief-title").getAttribute("aria-invalid"), null);
    assert.equal(await page.locator("#brief-title-error").isVisible(), false);
    const otherLanguage = page.locator(".languages a:not([aria-current])").first();
    page.once("dialog", dialog => dialog.dismiss());
    await otherLanguage.click();
    assert.equal(await page.locator("#brief-title").inputValue(), "Partial project");
    assert.equal(new URL(page.url()).pathname, briefPath);
    await page.locator("#brief-title").fill("");

    const initialHint = await page.locator("#brief-service-hint").textContent();
    await page.locator("#brief-service").selectOption("telegram_bot");
    assert.notEqual(await page.locator("#brief-service-hint").textContent(), initialHint);
    await page.locator("#brief-title").fill("Workshop booking bot");
    await page.locator("#brief-problem").fill("Phone calls interrupt the workshop during appointments.");
    await page.locator("#brief-audience").fill("Workshop customers");
    await page.locator("#brief-result").fill("Customers can see available slots and request one <example>.");
    assert.match(await page.locator("#brief-preview").inputValue(), /available slots/);
    assert.equal(await page.evaluate(key => sessionStorage.getItem(key), BRIEF_STORAGE_KEY), null);
    await page.locator("#brief-form button[type=submit]").click();
    await page.waitForURL(url => /^\/account(?:\.html)?$/.test(url.pathname));
    const saved = await page.evaluate(key => JSON.parse(sessionStorage.getItem(key)), BRIEF_STORAGE_KEY);
    assert.equal(saved.title, "Workshop booking bot");
    assert.equal(saved.service, "telegram_bot");

    signedIn = true;
    await open("/orders#order-form");
    const importButton = page.locator("#brief-import-button");
    await importButton.waitFor();
    const titleField = page.locator("#project-title");
    const detailsField = page.locator("#details");
    assert.equal(await titleField.inputValue(), "");
    await titleField.fill("Keep this existing input");
    await importButton.click();
    assert.equal(await titleField.inputValue(), "Keep this existing input");
    assert.equal(await page.evaluate(key => JSON.parse(sessionStorage.getItem(key)).title, BRIEF_STORAGE_KEY), saved.title);
    await titleField.fill("");
    await importButton.click();
    assert.equal(await titleField.inputValue(), saved.title);
    assert.equal(await detailsField.inputValue(), saved.details);
    assert.equal(await page.locator("#service").inputValue(), saved.service);
    assert.equal(await page.locator("#consent").isChecked(), false);
    assert.equal(await page.evaluate(key => sessionStorage.getItem(key), BRIEF_STORAGE_KEY), null);
    assert.equal(await page.locator("#brief-import").isVisible(), false);

    await page.locator("#contact-value").fill("fixture@example.invalid");
    await page.locator("#consent").check();
    await page.locator("#submit").click();
    await page.waitForURL(origin+"/orders#my-orders");
    await page.locator("#orders .ordercard").first().waitFor();
    const submitted = await page.evaluate(()=>window.submittedOrder);
    assert.equal(submitted.project_title,saved.title);
    assert.equal(submitted.service_type,saved.service);
    assert.ok(submitted.privacy_consent_at && submitted.idempotency_key);
    assert.match(await page.locator("#orders").textContent(),/Workshop booking bot/);
    await open("/reports");
    await page.waitForFunction(lang=>document.documentElement.lang===lang,htmlLang);
    const suffix = help.slice("/help".length);
    const productTitle = {en:"Products", ru:"Продукты", tj:"Маҳсулот"}[locale];
    await open("/");
    const identity=await page.locator('meta[name="description"]').getAttribute("content");
    assert.ok(identity.includes({en:"digital products",ru:"цифровые продукты",tj:"маҳсулоти рақамӣ"}[locale]));
    assert.equal(await page.locator('meta[property="og:description"]').getAttribute("content"),identity);
    await page.locator(".intro-copy a[href='/products']").click();
    await page.waitForURL(origin + "/products");
    assert.equal(await page.locator("h1").textContent(), productTitle);
    assert.equal(await page.locator(".spotlight a.primary").getAttribute("href"), "https://studio.veyrost.com/");
    assert.equal(await page.locator("#mobile-nav a[aria-current]").getAttribute("href"), "/products");
    await page.locator(".vp-trigger").click();
    await page.locator(".vp-dialog input").fill(productTitle);
    assert.equal(await page.locator(".vp-results a").first().getAttribute("href"), origin + "/products");
    await page.keyboard.press("Escape");
    await page.locator(".vp-dialog").waitFor({state:"hidden"});
    await open("/press");
    assert.equal(await page.locator("main nav a").nth(1).getAttribute("href"),"/person"+suffix);
    assert.equal(await page.locator('[data-profile-language][lang="tg"]').getAttribute("href"),"/person-tg");
    await open("/company#news");
    assert.equal(await page.locator(".co-hero-copy p").textContent(),identity);
    assert.equal(await page.locator("#news article").first().getAttribute("id"), "studio-accessibility");
    assert.equal(await page.locator("#mobile-nav a[data-label='research']").getAttribute("href"), "/research"+suffix);
    await open("/projects");
    const projects = page.locator("#project-grid .project-card");
    assert.equal(await projects.count(), 22);
    await page.locator("#project-search").fill("skillguard");
    assert.equal(await projects.count(), 1);
    assert.match(await projects.first().textContent(), /SkillGuard/);
    const description = await projects.first().locator(".description").textContent();
    if(locale!=="en") assert.match(description, /[а-я]/i);
    await projects.first().locator("h3 a").click();
    await page.waitForURL(origin+"/projects/skillguard");
    assert.equal(await page.locator("html").getAttribute("lang"),htmlLang);
    if(locale!=="en") assert.match(await page.locator("h1").textContent(), /[а-я]/i);
    await open("/projects");
    await page.locator("#project-search").fill("veyrost-missing-project-sample");
    assert.equal(await projects.count(), 0);

    await open("/contact");
    assert.equal(await page.locator("#support-email-channel a[href^=mailto]").textContent(), "prafessorittiloot@gmail.com");
    await page.evaluate(() => Object.defineProperty(navigator, "clipboard", {value:{
      writeText: async text => { window.copiedEmail = text; }
    }}));
    await page.locator("#copy-email").click();
    assert.equal(await page.evaluate(()=>window.copiedEmail), "prafessorittiloot@gmail.com");
    await page.locator("main [data-help-center]").first().click();
    await page.waitForURL(origin+help);
    await page.locator("#help-search").fill("Telegram");
    assert.ok(await page.locator("[data-guide]:visible").count() > 0);
    await page.locator("#help-search").fill("missingqzzxyz");
    assert.ok(await page.locator("#help-empty").isVisible());
    assert.deepEqual(errors, [], "Customer pages must load all first-party resources without runtime errors");
    console.log("PASS navigation, brief handoff, mock submission and tracking, projects, contact and support:", width, htmlLang);
    await context.close();
  }
} finally {
  await browser?.close();
  server.close();
}
