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
  browser = await chromium.launch({ headless: true, executablePath: process.env.VEYROST_CHROMIUM || undefined });
  const context = await browser.newContext({ deviceScaleFactor: 1 });
  // Use an isolated synthetic session so the responsive audit checks the requested
  // private page, not a redirect to Account. No real accounts or writes are used.
  await context.route("**/assets/veyrost-auth-client.mjs", route => route.fulfill({contentType:"application/javascript", body:`
    export const SUPABASE_URL="https://test.invalid", SUPABASE_PUBLISHABLE_KEY="mock";
    const user={id:"00000000-0000-4000-8000-000000000001",email:"layout@example.invalid",email_confirmed_at:"2026-12-05T00:00:00Z",user_metadata:{}};
    const session={user};
    const query=()=>{const q={};for(const m of ["select","eq","in","order","limit","range"])q[m]=()=>q;q.maybeSingle=async()=>({data:null,error:null});q.then=(ok,fail)=>Promise.resolve({data:[],error:null}).then(ok,fail);return q};
    export const supabase={auth:{getUser:async()=>({data:{user},error:null}),getSession:async()=>({data:{session},error:null}),mfa:{getAuthenticatorAssuranceLevel:async()=>({data:{currentLevel:"aal1",nextLevel:"aal1"},error:null})},onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},from:query,rpc:async()=>({data:null,error:{message:"Staff access required"}})};
  `}));
  await context.addInitScript(() => {
    // Each localized route must be tested directly, not redirected by an earlier
    // viewport's saved language preference.
    const locale=/-ru\.html$/.test(location.pathname)?"ru":/-tg\.html$/.test(location.pathname)?"tj":"en";
    try { localStorage.setItem("veyrost-language",locale); } catch {}
  });
  const page = await context.newPage();
  page.setDefaultNavigationTimeout(20000);

  // Include translated articles and the separate 3D entry point.
  const pages = [];
  for (const dir of ["", "posts", "3d", "add-cars"]) {
    for (const entry of await readdir(resolve(ROOT, dir), { withFileTypes: true })) {
      if (entry.isFile() && entry.name.endsWith(".html") && !EXCLUDED_PAGES.has(entry.name)) pages.push(dir ? dir + "/" + entry.name : entry.name);
    }
  }
  pages.sort();

  totals.pages = pages.length;

  for (const file of pages) {
    const route = "/" + file.split("/").map(encodeURIComponent).join("/");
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
        await page.waitForFunction(() => !document.documentElement.classList.contains("veyrost-auth-pending"), null, {timeout: 8000});
        await page.waitForTimeout(50);

        const layout = await page.evaluate(async () => {
          const emblem = new Image();
          emblem.src = new URL("/assets/veyrost-emblem.svg", location.origin).href;
          let emblemValid = false;
          try {
            await emblem.decode();
            const canvas = document.createElement("canvas"); canvas.width = canvas.height = 128;
            const ctx=canvas.getContext("2d");ctx.drawImage(emblem,0,0,128,128);
            const pixels=ctx.getImageData(0,0,128,128).data;
            let bright=0;for(let i=0;i<pixels.length;i+=4){if(pixels[i+3]>0&&pixels[i+2]>100&&pixels[i+2]>pixels[i]+15)bright++;}
            emblemValid=bright>50;
          } catch {}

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
            emblemValid,
            rootWidth: document.documentElement.scrollWidth,
            bodyWidth: document.body.scrollWidth,
            offenders,
            controls
          };
        });

        if (file==="index.html" && [320,768,1440].includes(width)) {
          const q=page.locator("#vp-home-query");
          await q.waitFor({state:"visible"});
          await page.waitForFunction(()=>!document.querySelector("#vp-home-query").disabled);
          await q.fill("редактор код");
          const links=page.locator("#vp-home-results a");
          if(!await links.locator('xpath=self::a[@href="https://studio.veyrost.com/"]').count()){
            record("home_search_studio",file,width,"Studio missing from search");
          }
          await q.press("ArrowDown");
          if(!await page.locator("#vp-home-results a:focus").count())record("home_search_keyboard",file,width,"ArrowDown did not focus a result");
          await page.keyboard.press("Escape");
          if(await q.inputValue()!==""||await page.locator("#vp-home-results").isVisible())record("home_search_clear",file,width,"Escape did not clear search");
          await q.fill("qzzxyznotfound");
          if(await links.count()||!(await page.locator("#vp-home-status").textContent()).trim())record("home_search_empty",file,width,"Missing empty-state feedback");
          await q.fill("");
          const appLinks=await page.locator(".vp-apps a").evaluateAll(nodes=>nodes.map(n=>({w:n.getBoundingClientRect().width,h:n.getBoundingClientRect().height})));
          if(appLinks.length!==9||appLinks.some(n=>n.w<44||n.h<44))record("home_apps_targets",file,width,"App launcher links missing or undersized");
        }
        if (!layout.emblemValid) record("logo_decode", file, width, "Official emblem failed image decoding or is blank");
        // Targeted UI gate: all localized customer navigation controls have large
        // hit areas, a clear current page and a measured normal-text contrast pair.
        if (/^(?:services|help)(?:-ru|-tg)?\.html$/.test(file)) {
          const ui = await page.locator(".customer-nav").evaluate(nav => {
            const links=[...nav.querySelectorAll("a")];
            const luminance=color=>{
              const values=(color.match(/[\d.]+/g)||[]).slice(0,3).map(Number).map(x=>x/255).map(x=>x<=0.04045?x/12.92:((x+0.055)/1.055)**2.4);
              return values.length===3?values[0]*0.2126+values[1]*0.7152+values[2]*0.0722:NaN;
            };
            return {count:links.length,current:links.filter(a=>a.getAttribute("aria-current")==="page").length,valid:links.every(a=>{
              const rect=a.getBoundingClientRect(),style=getComputedStyle(a),fg=luminance(style.color),bg=luminance(style.backgroundColor);
              return rect.height>=43.5&&rect.width>=24&&rect.left>=-1&&rect.right<=innerWidth+1&&(Math.max(fg,bg)+.05)/(Math.min(fg,bg)+.05)>=4.5;
            })};
          });
          if(ui.count!==3||ui.current!==1||!ui.valid)record("customer_navigation_ui",file,width,JSON.stringify(ui));
        }
        if (file==="orders.html" && width<=768) {
          const heading = page.locator('[data-i="heroTitle"]');
          const originalHeading = await heading.textContent();
          await page.locator("#language-menu-toggle").click();
          const menu=await page.locator("#language-menu").evaluate(element=>{
            const options=[...element.querySelectorAll("button,a")].map(node=>node.getBoundingClientRect());
            const rect=element.getBoundingClientRect();
            return !element.hidden&&rect.left>=0&&rect.right<=innerWidth+1&&options.length===3&&options.every((r,i)=>r.height>=44&&(!i||r.top>=options[i-1].bottom-1));
          });
          if(!menu)record("language_menu",file,width,"Language options overlap, are clipped or have undersized touch targets");
          await page.locator('#language-menu [data-lang="tj"]').click();
          if (await heading.textContent() === originalHeading || await page.locator("html").getAttribute("lang") !== "tg") {
            record("locale_switch", file, width, "Tajik text or document language did not update");
          }
          await page.locator("#language-menu-toggle").click();
          await page.locator('#language-menu [data-lang="en"]').click();
          if (await heading.textContent() !== originalHeading || await page.locator("html").getAttribute("lang") !== "en") {
            record("locale_restore", file, width, "English text or document language did not restore");
          }
        }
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
