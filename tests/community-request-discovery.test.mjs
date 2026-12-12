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

test("homepage exposes a direct localized community contribution path", () => {
  const marker = homepage.indexOf("data-community-request-link");
  const footerStart = homepage.indexOf('<div class="footer-links">');
  const footerEnd = homepage.indexOf("</div>", footerStart);
  const linkStart = homepage.lastIndexOf("<a ", marker);
  const linkEnd = homepage.indexOf("</a>", marker) + 4;
  const link = homepage.slice(linkStart, linkEnd);

  assert.ok(marker > footerStart && marker < footerEnd, "CTA must be in the homepage footer");
  assert.ok(link.includes('href="request-help.html"'));
  assert.doesNotMatch(link,/github\.com|target="_blank"/);
  assert.ok(link.includes("<span>COMMUNITY CONTRIBUTIONS</span> ↗"));
  assert.ok(dictionaries.ru["COMMUNITY CONTRIBUTIONS"], "Russian project-support label must exist");
  assert.ok(dictionaries.tj["COMMUNITY CONTRIBUTIONS"], "Tajik project-support label must exist");
  assert.ok(homepage.includes("assets/veyrost-site.js"), "homepage must load the shared localization runtime");
  assert.ok(siteRuntime.includes('document.documentElement.lang=language==="tj"?"tg":language;'));
});

test("Project contribution template restricts requests to existing projects and protects private data", () => {
  assert.ok(issueTemplate.startsWith("---\nname: Project contribution\n"));
  assert.ok(issueTemplate.includes("## Existing project"));
  assert.ok(issueTemplate.includes("## Proposed improvement"));
  assert.match(issueTemplate,/New custom development requests are not accepted/);
  assert.match(issueTemplate,/Do not share credentials or private information/);
  assert.doesNotMatch(issueTemplate,/Results of accepted requests will be published as open source/);
});
