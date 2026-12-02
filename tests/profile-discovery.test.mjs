import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const company = await readFile(new URL("../company.html", import.meta.url), "utf8");
const styles = await readFile(new URL("../assets/veyrost-corporate.css", import.meta.url), "utf8");
const translations = await readFile(new URL("../assets/veyrost-i18n.js", import.meta.url), "utf8");

test("Company page exposes a first-party founder profile path and retains GitHub identity", () => {
  const banner = company.match(/<section class="section"><div class="container company-banner">([\s\S]*?)<\/section>/);
  assert.ok(banner, "company founder banner must exist");
  assert.match(banner[1], /<a class="button secondary" href="person\.html">OPEN PROFILE ↗<\/a>/);
  assert.match(banner[1], /<a class="button secondary" href="https:\/\/github\.com\/Khayom1" target="_blank" rel="noopener">GitHub ↗<\/a>/);
  assert.equal((banner[1].match(/href="person\.html"/g) || []).length, 1);
});

test("profile actions wrap cleanly on narrow screens", () => {
  assert.match(styles, /\.company-actions\{[^}]*display:flex[^}]*flex-wrap:wrap[^}]*gap:10px/);
  assert.match(styles, /@media\(max-width:760px\)[\s\S]*?\.company-banner \.company-actions\{[^}]*justify-content:flex-start/);
});

test("the first-party profile CTA has shared Russian and Tajik translations", () => {
  assert.match(translations, /"OPEN PROFILE ↗":"ОТКРЫТЬ ПРОФИЛЬ ↗"/);
  assert.match(translations, /"OPEN PROFILE ↗":"КУШОДАНИ ПРОФИЛ ↗"/);
});
