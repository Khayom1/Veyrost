import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  checkPublishedRoute,
  getInventoryCounts,
  validatePublishedPage
} from "../scripts/deployment-smoke.mjs";

const counts = { publicCount: 23, privateCount: 1, totalCount: 24 };
const page = (body, doctype = "<!doctype html>") => `${doctype}<html lang="en"><head></head><body>${body}</body></html>`;
const response = (url, body, status = 200, contentType = "text/html; charset=utf-8") => ({
  ok: status >= 200 && status < 300,
  status,
  url,
  headers: { get: (name) => name === "content-type" ? contentType : null },
  text: async () => body
});

test("inventory counts distinguish public and restricted project records", () => {
  assert.deepEqual(getInventoryCounts([
    { visibility: "public" },
    { visibility: "private" },
    { visibility: "public" }
  ]), { publicCount: 2, privateCount: 1, totalCount: 3 });
});

test("homepage smoke check accepts the current public inventory", () => {
  const html = page("23 public repositories VERIFIED DIRECTORY");
  assert.equal(validatePublishedPage("https://veyrost.is-a.dev/", html, counts).length, 4);
  assert.equal(validatePublishedPage("https://veyrost.is-a.dev/index.html", html, counts).length, 4);
});

test("project directory smoke check validates counts and interactive search targets", () => {
  const html = page('23 public repositories 23 PUBLIC + 1 PRIVATE id="project-search" id="project-grid"');
  assert.equal(validatePublishedPage("https://veyrost.is-a.dev/projects.html", html, counts).length, 6);
});

test("stale inventory snapshots fail instead of passing as a successful deployment", () => {
  const html = page('27 public repositories 27 PUBLIC + 1 PRIVATE id="project-search" id="project-grid"');
  assert.throws(
    () => validatePublishedPage("https://veyrost.is-a.dev/projects.html", html, counts),
    /missing expected marker "23 public repositories"/
  );
});

test("spatial route exposes device diagnostics and its manual check control", () => {
  const html = page("DEVICE CHECK DEVICE READINESS RUN CHECKS");
  assert.equal(validatePublishedPage("https://veyrost.is-a.dev/spatial.html", html, counts).length, 5);
});

test("3D service route publishes its accessible controls and return path", () => {
  const html = page('THE SERVICE CREW id="scene" id="service-controls" id="play" id="reduced-motion" BACK TO SPATIAL LAB');
  assert.equal(validatePublishedPage("https://veyrost.is-a.dev/3d/", html, counts).length, 8);
});

test("localized founder profiles retain canonical and reciprocal language links", () => {
  for (const route of ["/person.html", "/person-ru.html"]) {
    const html = page(`rel="canonical" href="https://veyrost.is-a.dev${route}" hreflang="en" hreflang="ru" hreflang="x-default"`, "<!DOCTYPE html>");
    assert.equal(validatePublishedPage(`https://veyrost.is-a.dev${route}`, html, counts).length, 7);
  }
});

test("published route check retries a stale cached response before accepting the fresh page", async () => {
  let calls = 0;
  const url = "https://veyrost.is-a.dev/projects.html";
  const stale = page('27 public repositories 27 PUBLIC + 1 PRIVATE id="project-search" id="project-grid"');
  const fresh = page('23 public repositories 23 PUBLIC + 1 PRIVATE id="project-search" id="project-grid"');
  const result = await checkPublishedRoute(url, {
    counts,
    attempts: 2,
    delayMs: 0,
    wait: async () => {},
    fetchImpl: async () => response(url, calls++ === 0 ? stale : fresh)
  });
  assert.equal(calls, 2);
  assert.equal(result.path, "/projects.html");
  assert.equal(result.status, 200);
});

test("published route check fails clearly after repeated HTTP errors", async () => {
  const url = "https://veyrost.is-a.dev/projects.html";
  await assert.rejects(
    checkPublishedRoute(url, {
      counts,
      attempts: 2,
      delayMs: 0,
      wait: async () => {},
      fetchImpl: async () => response(url, "unavailable", 503)
    }),
    /failed after 2 attempts: HTTP 503/
  );
});

test("published route check rejects non-HTML responses", async () => {
  const url = "https://veyrost.is-a.dev/projects.html";
  await assert.rejects(
    checkPublishedRoute(url, {
      counts,
      attempts: 1,
      fetchImpl: async () => response(url, "not html", 200, "application/json")
    }),
    /Unexpected content type: application\/json/
  );
});

test("deployment smoke workflow retries live checks on main pushes and manual runs", async () => {
  const workflow = await readFile(new URL("../.github/workflows/deployment-smoke.yml", import.meta.url), "utf8");
  assert.match(workflow, /^  push:\s*$/m);
  assert.match(workflow, /branches:\s*\n\s+- main/);
  assert.match(workflow, /^  workflow_dispatch:\s*$/m);
  assert.match(workflow, /SITE_SMOKE_ATTEMPTS:\s*20/);
  assert.match(workflow, /SITE_SMOKE_DELAY_MS:\s*10000/);
  const verifier = await readFile(new URL("../scripts/deployment-smoke.mjs", import.meta.url), "utf8");
  assert.match(verifier, /process\.env\.SITE_SMOKE_ATTEMPTS/);
  assert.match(verifier, /process\.env\.SITE_SMOKE_DELAY_MS/);
});

test("published route check rejects same-host protocol downgrade redirects", async () => {
  const url = "https://veyrost.is-a.dev/projects.html";
  const downgraded = "http://veyrost.is-a.dev/projects.html";
  const html = page('23 public repositories 23 PUBLIC + 1 PRIVATE id="project-search" id="project-grid"');
  await assert.rejects(
    checkPublishedRoute(url, {
      counts,
      attempts: 1,
      fetchImpl: async () => response(downgraded, html)
    }),
    /Unexpected redirect origin: http:\/\/veyrost\.is-a\.dev/
  );
});

test("published route check rejects same-origin redirects to a different page", async () => {
  const url = "https://veyrost.is-a.dev/projects.html";
  const html = page("23 public repositories VERIFIED DIRECTORY");
  await assert.rejects(
    checkPublishedRoute(url, {
      counts,
      attempts: 1,
      fetchImpl: async () => response("https://veyrost.is-a.dev/", html)
    }),
    /Unexpected redirect path: \/$/
  );
});

test("published route check permits the canonical index.html to root redirect", async () => {
  const url = "https://veyrost.is-a.dev/index.html";
  const finalUrl = "https://veyrost.is-a.dev/";
  const html = page("23 public repositories VERIFIED DIRECTORY");
  const result = await checkPublishedRoute(url, {
    counts,
    attempts: 1,
    fetchImpl: async () => response(finalUrl, html)
  });
  assert.equal(result.path, "/index.html");
  assert.equal(result.finalUrl, finalUrl);
});
