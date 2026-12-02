import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const homepage = read("../index.html");
const issueTemplate = read("../.github/ISSUE_TEMPLATE/help-request.md");
const i18nSource = read("../assets/veyrost-i18n.js");
const siteRuntime = read("../assets/veyrost-site.js");
const dictionaries = new Function(
  i18nSource.replace("export const dictionaries = { en, ru, tj };", "return { en, ru, tj };")
)();

test("homepage exposes a direct localized project-support request path", () => {
  const marker = homepage.indexOf("data-community-request-link");
  const footerStart = homepage.indexOf('<div class="footer-links">');
  const footerEnd = homepage.indexOf("</div>", footerStart);
  const linkStart = homepage.lastIndexOf("<a ", marker);
  const linkEnd = homepage.indexOf("</a>", marker) + 4;
  const link = homepage.slice(linkStart, linkEnd);

  assert.ok(marker > footerStart && marker < footerEnd, "CTA must be in the homepage footer");
  assert.ok(link.includes('href="https://github.com/Khayom1/Veyrost/issues/new?template=help-request.md"'));
  assert.ok(link.includes('target="_blank" rel="noopener noreferrer"'));
  assert.ok(link.includes("<span>PROJECT SUPPORT</span> ↗"));
  assert.ok(dictionaries.ru["PROJECT SUPPORT"], "Russian project-support label must exist");
  assert.ok(dictionaries.tj["PROJECT SUPPORT"], "Tajik project-support label must exist");
  assert.ok(homepage.includes("assets/veyrost-site.js"), "homepage must load the shared localization runtime");
  assert.ok(siteRuntime.includes('document.documentElement.lang=language==="tj"?"tg":language;'));
});

test("Help Request template captures the problem and desired outcome and limits publication to accepted requests", () => {
  assert.ok(issueTemplate.startsWith("---\nname: Help Request\n"));
  assert.ok(issueTemplate.includes("## Problem to solve"));
  assert.ok(issueTemplate.includes("## Desired outcome"));
  assert.ok(issueTemplate.includes("Results of accepted requests will be published as open source"));
});
