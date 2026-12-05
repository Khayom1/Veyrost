import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { readdir } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium } from "playwright";

const ROOT = process.cwd();
const PORT = 4173;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const WIDTHS = [320, 360, 375, 390, 414, 600, 760, 768, 900, 980, 1024, 1280, 1440, 1920, 2560];
const EXCLUDED_PAGES = new Set(["googlecd88ff81f0b6c527.html"]);
const failures = [];
const totals = { pages: 0, viewportChecks: 0, resourceErrors: 0, javascriptErrors: 0 };

function record(code, page, width, detail) {
  failures.push({ code, page, width, detail });
}

async function waitForServer(server) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (server.exitCode !== null) throw new Error(`Static server exited with code ${server.exitCode}`);
    try {
      const response = await fetch(BASE_URL);
      if (response.ok) return;
    } catch {}
    await delay(250);
  }
  throw new Error("Static server did not become ready");
}

const server = spawn("python3", ["-m", "http.server", String(PORT), "--bind", "127.0.0.1"], {
  cwd: ROOT,
  stdio: "ignore"
});

let browser;
try {
  await waitForServer(server);
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ deviceScaleFactor: 1 });
  // Seed a test-only persisted session so protected routes render during the
  // responsive audit. Its JWT is synthetic and cannot authenticate to Supabase.
  // Intercept the REST API below so no test data or invalid token reaches production.
  await context.addInitScript(() => {
    try {
      const now = Math.floor(Date.now() / 1000);
      const payload = {
        sub: "11111111-1111-4111-8111-111111111111",
        aud: "authenticated",
        role: "authenticated",
        email: "responsive-smoke@example.invalid",
        iat: now,
        exp: now + 86400,
        session_id: "11111111-1111-4111-8111-111111111112"
      };
      const encoded = btoa(JSON.stringify(payload))
        .replaceAll("+", "-")
        .replaceAll("/", "_")
        .replaceAll("=", "");
      const session = {
        access_token: "eyJhbGciOiJub25lIn0." + encoded + ".responsive-smoke",
        token_type: "bearer",
        expires_in: 86400,
        expires_at: now + 86400,
        refresh_token: "responsive-smoke-refresh",
        user: {
          id: payload.sub,
          aud: "authenticated",
          role: "authenticated",
          email: payload.email,
          app_metadata: { provider: "email", providers: ["email"] },
          user_metadata: { full_name: "Responsive Smoke Test" },
          created_at: new Date().toISOString()
        }
      };
      localStorage.setItem("veyrost-orders-auth", JSON.stringify(session));
    } catch {}
  });
  await context.route("https://ausqyjwouxfkbnzbyogf.supabase.co/rest/v1/**", route => route.fulfill({
    status: 200,
    headers: { "content-type": "application/json", "content-range": "0-0/0" },
    body: "[]"
  }));
  const page = await context.newPage();
  page.setDefaultNavigationTimeout(20000);

  const pages = (await readdir(ROOT, { withFileTypes: true }))
    .filter((entry) => entry.isFile() && entry.name.endsWith(".html") && !EXCLUDED_PAGES.has(entry.name))
    .map((entry) => entry.name)
    .sort();

  totals.pages = pages.length;

  for (const file of pages) {
    const route = `/${encodeURIComponent(file)}`;
    let routeErrors = [];
    let routeJsErrors = [];
    const onResponse = (response) => {
      if (response.url().startsWith(BASE_URL) && response.status() >= 400) {
        routeErrors.push(`${response.status()} ${new URL(response.url()).pathname}`);
      }
    };
    const onPageError = (error) => routeJsErrors.push(error.message);
    page.on("response", onResponse);
    page.on("pageerror", onPageError);

    for (const width of WIDTHS) {
      totals.viewportChecks += 1;
      await page.setViewportSize({ width, height: 900 });
      try {
        const response = await page.goto(`${BASE_URL}${route}`, { waitUntil: "domcontentloaded" });
        if (!response || response.status() !== 200) {
          record("route_status", file, width, `Expected HTTP 200, received ${response?.status() ?? "no response"}`);
          continue;
        }
        await page.waitForTimeout(35);

        const layout = await page.evaluate(() => {
          const visible = (element) => {
            const style = getComputedStyle(element);
            const rect = element.getBoundingClientRect();
            const keyboardSkipNav = element.closest(".spatial-keyboard-nav");
            if (keyboardSkipNav && getComputedStyle(keyboardSkipNav).clipPath !== "none") return false;
            return style.display !== "none" &&
              style.visibility !== "hidden" &&
              Number(style.opacity) > 0 &&
              rect.width > 0 &&
              rect.height > 0;
          };
          const offenders = [...document.body.querySelectorAll("*")]
            .filter((element) => {
              if (!visible(element)) return false;
              const style = getComputedStyle(element);
              if (style.position === "absolute" || style.position === "fixed") return false;
              const rect = element.getBoundingClientRect();
              return rect.left < -1 || rect.right > window.innerWidth + 1;
            })
            .slice(0, 8)
            .map((element) => {
              const rect = element.getBoundingClientRect();
              const label = element.tagName.toLowerCase() +
                (typeof element.className === "string" && element.className.trim()
                  ? "." + element.className.trim().split(/\s+/).slice(0, 2).join(".")
                  : "") +
                (element.id ? "#" + element.id : "");
              return `${label} [left=${Math.round(rect.left)}, right=${Math.round(rect.right)}]`;
            });
          const controls = [...document.querySelectorAll("button,input,select,textarea,[role=button],[role=switch],[role=checkbox]")]
            .filter(visible)
            .filter((element) => {
              const rect = element.getBoundingClientRect();
              return rect.left < -1 || rect.right > window.innerWidth + 1 ||
                (window.innerWidth <= 768 && (rect.width < 24 || rect.height < 24));
            })
            .slice(0, 8)
            .map((element) => {
              const rect = element.getBoundingClientRect();
              return `${element.tagName.toLowerCase()}#${element.id || ""} [${Math.round(rect.width)}x${Math.round(rect.height)} at ${Math.round(rect.left)}]`;
            });
          const viewport = document.querySelector('meta[name="viewport"]')?.content || "";
          return {
            viewport,
            rootWidth: document.documentElement.scrollWidth,
            bodyWidth: document.body.scrollWidth,
            offenders,
            controls
          };
        });

        if (!/width\s*=\s*device-width/i.test(layout.viewport)) {
          record("viewport_meta", file, width, `Missing width=device-width (found: ${layout.viewport || "none"})`);
        }
        if (layout.rootWidth > width + 1 || layout.bodyWidth > width + 1) {
          record("document_overflow", file, width, `document=${layout.rootWidth}px, body=${layout.bodyWidth}px, viewport=${width}px`);
        }
        if (layout.offenders.length) record("content_overflow", file, width, layout.offenders.join("; "));
        if (layout.controls.length) record("control_layout", file, width, layout.controls.join("; "));
      } catch (error) {
        record("navigation_error", file, width, error.message);
      }
    }

    for (const error of routeErrors) {
      totals.resourceErrors += 1;
      record("resource_http_error", file, "all", error);
    }
    for (const error of routeJsErrors) {
      totals.javascriptErrors += 1;
      record("javascript_error", file, "all", error);
    }
    page.off("response", onResponse);
    page.off("pageerror", onPageError);
  }

  await context.close();
} finally {
  if (browser) await browser.close();
  server.kill("SIGTERM");
}

if (failures.length) {
  console.error(`RESPONSIVE AUDIT FAILED: ${failures.length} finding(s)`);
  for (const failure of failures) {
    console.error(`FAIL [${failure.code}] ${failure.page} @ ${failure.width}px — ${failure.detail}`);
  }
  console.error(JSON.stringify({ ...totals, findings: failures.length }, null, 2));
  process.exitCode = 1;
} else {
  console.log(`PASS responsive browser audit: ${totals.pages} pages × ${WIDTHS.length} viewports = ${totals.viewportChecks} checks; no horizontal overflow, clipped controls, missing viewport metadata, same-origin HTTP errors or uncaught page errors.`);
}
