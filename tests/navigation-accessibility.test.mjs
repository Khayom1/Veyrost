import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("shared navigation returns focus only when an open menu is dismissed", async()=>{
 const shell=await readFile(new URL("../assets/site-shell.mjs",import.meta.url),"utf8");
 const site=await readFile(new URL("../assets/veyrost-site.js",import.meta.url),"utf8");
 assert.match(shell,/if\(restore&&open\)menu\?\.focus\(\)/);
 assert.match(shell,/if\(restore&&open\)trigger\?\.focus\(\)/);
 assert.match(site,/event.key==="Escape"&&languageMenu\?\.hidden===false/);
});
test("contact copy gives localized feedback without overwriting the button label",async()=>{
 const html=await readFile(new URL("../contact.html",import.meta.url),"utf8");
 assert.match(html,/await navigator\.clipboard\.writeText\(email\)/);
 assert.match(html,/status\.textContent=text\[success\?0:1\]/);
 assert.doesNotMatch(html,/btn\.textContent\s*=/);
});

test("one accessible back-to-top control and functional compact workspace preference",async()=>{
 const home=await readFile(new URL("../index.html",import.meta.url),"utf8");
 const site=await readFile(new URL("../assets/veyrost-site.js",import.meta.url),"utf8");
 const css=await readFile(new URL("../assets/veyrost-corporate.css",import.meta.url),"utf8");
 assert.doesNotMatch(home,/id="to-top"/);
 assert.match(site,/btn\.tabIndex = show \? 0 : -1/);
 assert.match(site,/classList\.toggle\("veyrost-compact",next\)/);
 assert.match(css,/\.veyrost-compact \.workspace-grid/);
});

test("published cards cannot inherit freeform pixel offsets across viewport changes",async()=>{const site=await readFile(new URL("../assets/veyrost-site.js",import.meta.url),"utf8");const css=await readFile(new URL("../assets/veyrost-corporate.css",import.meta.url),"utf8");assert.match(site,/else \{finishDrag\(\);clearButtonPhysics\(\);restorePositions\(\);\}/);assert.match(css,/html:not\(\.veyrost-layout-editing\) \[data-veyrost-layout-item\]\{translate:none!important/);});


test("shared motion uses progressive enhancement and respects reduced motion",async()=>{const css=await readFile(new URL("../assets/veyrost-brand.css",import.meta.url),"utf8");assert.match(css,/@supports\(animation-timeline:view\(\)\)/);assert.match(css,/@media\(prefers-reduced-motion:reduce\)/);assert.match(css,/html\.reduced-motion/);assert.match(css,/@keyframes vr-arrive\{from\{opacity:\.45\}to\{opacity:1\}\}/);assert.doesNotMatch(css,/@keyframes vr-arrive[^\n]*translate/);});
