import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const homepage = read("../index.html");
const issueTemplate = read("../.github/ISSUE_TEMPLATE/help-request.md");
const siteRuntime = read("../assets/veyrost-site.js");

test("homepage exposes a direct EN/RU/TJ Help Request action in its footer", () => {
  const link = homepage.match(/<a\\b(?=[^>]*data-community-request-link)[^>]*>[\\s\\S]*?<\\/a>/i)?.[0];
  assert.ok(link, "homepage footer must expose the community request path");
  assert.match(link, /href="https:\\/\\/github\\.com\\/Khayom1\\/Veyrost\\/issues\\/new\\?template=help-request\\.md"/);
  assert.match(link, /target="_blank"/);
  assert.match(link, /rel="noopener noreferrer"/);
  assert.match(link, /<span lang="en">Request help ↗<\\/span>/);
  assert.match(link, /<span lang="ru">Запросить помощь ↗<\\/span>/);
  assert.match(link, /<span lang="tg">Дархости кӯмак ↗<\\/span>/);
  assert.match(homepage, /html\\[lang="en"\\][\\s\\S]*html\\[lang="ru"\\][\\s\\S]*html\\[lang="tg"\\]/);
  assert.match(siteRuntime, /document\\.documentElement\\.lang=language==="tj"\\?"tg":language/);
});

test("Help Request template collects the problem and desired outcome and limits publication to accepted requests", () => {
  assert.match(issueTemplate, /^name: Help Request$/m);
  assert.ok(issueTemplate.includes("## Problem to solve"));
  assert.ok(issueTemplate.includes("## Desired outcome"));
  assert.ok(issueTemplate.includes("Results of accepted requests will be published as open source."));
});
