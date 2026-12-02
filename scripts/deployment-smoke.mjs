import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

export function getInventoryCounts(projects) {
  if (!Array.isArray(projects)) throw new TypeError("Project inventory must be an array");
  const privateCount = projects.filter((project) => project?.visibility === "private").length;
  return {
    publicCount: projects.length - privateCount,
    privateCount,
    totalCount: projects.length
  };
}

export function validatePublishedPage(url, html, counts) {
  const pathname = new URL(url).pathname || "/";
  if (typeof html !== "string" || !html.trim()) throw new Error(`${pathname}: empty HTML response`);
  if (!counts || !Number.isInteger(counts.publicCount) || !Number.isInteger(counts.privateCount)) {
    throw new TypeError("Valid public and private inventory counts are required");
  }

  const checks = [];
  const requireText = (value) => {
    if (!html.includes(value)) throw new Error(`${pathname}: missing expected marker "${value}"`);
    checks.push(value);
  };

  if (!/^<!doctype\s+html/i.test(html.trimStart())) throw new Error(`${pathname}: missing HTML doctype`);
  checks.push("HTML doctype");
  requireText("<html lang=");

  const corporateRoutes = new Set(["/", "/index.html", "/projects.html", "/studio.html", "/company.html", "/research.html", "/contact.html"]);
  if (corporateRoutes.has(pathname)) {
    requireText("<title>");
    requireText("assets/veyrost-corporate.css?v=20261202-mobilefix1");
    requireText("assets/veyrost-site.js?v=20261202-mobilefix1");
    requireText('<meta name="description"');
    requireText('id="menu-toggle"');
    requireText('id="mobile-nav"');
    requireText('class="language-switch" role="group" aria-label="Interface language"');
    requireText('data-lang="en" class="active" aria-pressed="true"');
    requireText('data-lang="ru" aria-pressed="false"');
    requireText('data-lang="tj" aria-pressed="false"');
  }

  if (pathname === "/" || pathname === "/index.html") {
    requireText(`${counts.publicCount} public repositories`);
    requireText("VERIFIED DIRECTORY");
  } else if (pathname === "/projects.html") {
    requireText(`${counts.publicCount} public repositories`);
    requireText(`${counts.publicCount} PUBLIC + ${counts.privateCount} PRIVATE`);
    requireText('id="project-search"');
    requireText('id="project-grid"');
    requireText('id="project-filter"');
    requireText('<option value="All">All</option>');
    requireText('<option value="Commerce">Commerce</option>');
  } else if (pathname === "/studio.html") {
    requireText('id="workspace-settings"');
    requireText("AI Security & Interaction");
    requireText("Private Systems");
    requireText('data-local-toggle="reduced-motion"');
  } else if (pathname === "/company.html" || pathname === "/research.html" || pathname === "/contact.html") {
    requireText("<main");
  } else if (pathname === "/spatial.html") {
    requireText("DEVICE CHECK");
    requireText("DEVICE READINESS");
    requireText("RUN CHECKS");
  } else if (pathname === "/3d/") {
    requireText("THE SERVICE CREW");
    requireText('id="scene"');
    requireText('id="service-controls"');
    requireText('id="play"');
    requireText('id="reduced-motion"');
    requireText('id="audio-toggle"');
    requireText('aria-pressed="false"');
    requireText('id="audio-status"');
    requireText('id="dialogue-caption"');
    requireText("BACK TO SPATIAL LAB");
  } else if (pathname === "/person.html" || pathname === "/person-ru.html") {
    const canonical = `href="https://veyrost.is-a.dev${pathname}"`;
    requireText('rel="canonical"');
    requireText(canonical);
    requireText('hreflang="en"');
    requireText('hreflang="ru"');
    requireText('hreflang="x-default"');
  } else {
    throw new Error(`${pathname}: route is not covered by the deployment smoke test`);
  }

  return checks;
}

export async function checkPublishedRoute(url, {
  counts,
  fetchImpl = fetch,
  attempts = 5,
  delayMs = 5000,
  wait = (ms) => new Promise((resolveWait) => setTimeout(resolveWait, ms))
} = {}) {
  if (!counts) throw new TypeError("Inventory counts are required");
  let lastError;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const response = await fetchImpl(url, {
        method: "GET",
        redirect: "follow",
        headers: {
          accept: "text/html",
          "cache-control": "no-cache",
          pragma: "no-cache"
        },
        signal: AbortSignal.timeout(15000)
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);

      const contentType = response.headers?.get?.("content-type") ?? "";
      if (!contentType.toLowerCase().includes("text/html")) {
        throw new Error(`Unexpected content type: ${contentType || "missing"}`);
      }

      const html = await response.text();
      const requestedUrl = new URL(url);
      const finalUrl = response.url || url;
      const resolvedUrl = new URL(finalUrl);
      if (resolvedUrl.origin !== requestedUrl.origin || resolvedUrl.username || resolvedUrl.password) {
        throw new Error(`Unexpected redirect origin: ${resolvedUrl.origin}`);
      }
      const requestedPath = requestedUrl.pathname || "/";
      const finalPath = resolvedUrl.pathname || "/";
      const canonicalIndexRedirect = requestedPath === "/index.html" && finalPath === "/";
      if (finalPath !== requestedPath && !canonicalIndexRedirect) {
        throw new Error(`Unexpected redirect path: ${finalPath}`);
      }

      const checks = validatePublishedPage(finalUrl, html, counts);
      return {
        path: new URL(url).pathname || "/",
        status: response.status,
        finalUrl,
        checks
      };
    } catch (error) {
      lastError = error;
      if (attempt < attempts) await wait(delayMs);
    }
  }

  throw new Error(`${url} failed after ${attempts} attempts: ${lastError?.message || "unknown error"}`);
}

async function loadInventory() {
  const sourcePath = new URL("../assets/projects-data.js", import.meta.url);
  const source = await readFile(sourcePath, "utf8");
  const moduleUrl = `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
  const module = await import(moduleUrl);
  return module.projects;
}

export async function verifySite({
  baseUrl = process.env.SITE_BASE_URL || "https://veyrost.is-a.dev",
  projects,
  fetchImpl = fetch,
  attempts = 5,
  delayMs = 5000,
  wait
} = {}) {
  const counts = getInventoryCounts(projects);
  const routes = [
    "/",
    "/index.html",
    "/projects.html",
    "/studio.html",
    "/company.html",
    "/research.html",
    "/contact.html",
    "/spatial.html",
    "/3d/",
    "/person.html",
    "/person-ru.html"
  ];

  const results = await Promise.all(routes.map((route) => checkPublishedRoute(
    new URL(route, baseUrl).toString(),
    { counts, fetchImpl, attempts, delayMs, ...(wait ? { wait } : {}) }
  )));

  for (const result of results) {
    console.log(`PASS ${result.path} · HTTP ${result.status} · ${result.checks.length} assertions`);
  }
  console.log(`PASS ${results.length} public routes · ${counts.publicCount} public + ${counts.privateCount} private inventory records`);
  return results;
}

async function main() {
  const projects = await loadInventory();
  const attempts = Number.parseInt(process.env.SITE_SMOKE_ATTEMPTS || "5", 10);
  const delayMs = Number.parseInt(process.env.SITE_SMOKE_DELAY_MS || "5000", 10);
  if (!Number.isInteger(attempts) || attempts < 1 || !Number.isInteger(delayMs) || delayMs < 0) {
    throw new Error("SITE_SMOKE_ATTEMPTS and SITE_SMOKE_DELAY_MS must be valid non-negative integers");
  }
  await verifySite({ projects, attempts, delayMs });
}

const invokedPath = process.argv[1] ? pathToFileURL(resolve(process.argv[1])).href : "";
if (import.meta.url === invokedPath) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
