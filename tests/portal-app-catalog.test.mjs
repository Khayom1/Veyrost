import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {APP_CATALOG,APP_CATEGORIES,appCatalogEntry,appMatchesCategory} from "../assets/platform-core.mjs";
import {SHORTCUT_IDS} from "../assets/portal-shortcuts.mjs";
test("catalog has all nine real fixed destinations, localized descriptions and safe filters",()=>{
 assert.deepEqual(Object.keys(APP_CATALOG),SHORTCUT_IDS);
 for(const id of SHORTCUT_IDS){for(const lang of ["en","ru","tg","tj"]){const row=appCatalogEntry(id,lang);assert.ok(row.description.length>10);assert.ok(APP_CATEGORIES.includes(row.category));assert.ok(appMatchesCategory(id,row.category));}assert.ok(appMatchesCategory(id,"all"));assert.ok(!appMatchesCategory(id,"invalid"));}
 for(const group of APP_CATEGORIES.slice(1))assert.equal(SHORTCUT_IDS.filter(id=>appMatchesCategory(id,group)).length,3);
 assert.equal(appCatalogEntry("__proto__","en"),null);assert.equal(appMatchesCategory("constructor","all"),false);
 assert.deepEqual(appCatalogEntry("help","__proto__"),appCatalogEntry("help","en"));
 const html=readFileSync("index.html","utf8");assert.equal((html.match(/data-vp-app-description/g)||[]).length,9);assert.match(html,/id="vp-app-filter"[^>]*hidden/);assert.match(html,/id="vp-search-fallback"/);
});
