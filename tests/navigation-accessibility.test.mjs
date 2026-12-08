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



test("shared motion uses progressive enhancement and respects reduced motion",async()=>{const css=await readFile(new URL("../assets/veyrost-brand.css",import.meta.url),"utf8");assert.match(css,/@supports\(animation-timeline:view\(\)\)/);assert.match(css,/@media\(prefers-reduced-motion:reduce\)/);assert.match(css,/html\.reduced-motion/);assert.match(css,/@keyframes vr-arrive\{from\{opacity:\.45\}to\{opacity:1\}\}/);assert.doesNotMatch(css,/@keyframes vr-arrive[^\n]*translate/);});

test("localized service and Help Center pages provide a keyboard bypass to main content", async()=>{
 const labels={"":"Skip to main content","-ru":"Перейти к основному содержанию","-tg":"Гузаштан ба муҳтавои асосӣ"};
 for(const group of ["services","help"]){
  for(const [suffix,label] of Object.entries(labels)){
   const html=await readFile(new URL("../"+group+suffix+".html",import.meta.url),"utf8");
   const skip='<a class="vr-skip-link" href="#main-content">'+label+'</a>';
   assert.ok(html.includes(skip),group+suffix+" localized skip link");
   assert.ok(html.indexOf(skip)<html.indexOf("<header"),group+suffix+" skip precedes navigation");
   assert.match(html,/<main\b[^>]*id="main-content" tabindex="-1">/);
   assert.equal((html.match(/id="main-content"/g)||[]).length,1);
  }
  const css=await readFile(new URL("../assets/"+(group==="help"?"help-center":group)+".css",import.meta.url),"utf8");
  assert.match(css,/\.vr-skip-link\s*\{[^}]*clip-path:\s*inset\(50%\)/);
  assert.match(css,/\.vr-skip-link:focus\s*\{[^}]*clip-path:\s*none/);
 }
});
