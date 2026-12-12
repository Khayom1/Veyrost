import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { storagePaths } from "../hosting/portal-routes.mjs";
const root=resolve(new URL("..",import.meta.url).pathname);
const read=path=>readFileSync(resolve(root,path),"utf8");
test("indexable pages render for guests and private application routes require an account", () => {
  const protectedRoutes = ["orders.html", "dashboard.html", "developer-tools.html", "studio.html"];
  for (const path of protectedRoutes) {
    assert.match(read(path), /veyrost-auth-guard\.mjs/, path);
  }
  const urls = [...read("sitemap.xml").matchAll(/<loc>([^<]+)<\/loc>/g)];
  const publicRoutes = urls.map(([, url]) => {
    const path = new URL(url).pathname;
    assert.ok(storagePaths.has(path), "Unmapped sitemap route: " + path);
    return storagePaths.get(path).slice(1);
  });
  for (const path of ["index.html", "services.html", "services-ru.html", "services-tg.html", "contact.html"]) {
    assert.ok(publicRoutes.includes(path), path + " must appear in the sitemap");
  }
  for (const path of publicRoutes) {
    assert.doesNotMatch(read(path), /veyrost-auth-(?:guard|pending)/, path);
  }
});
test("all localized article routes share one persistent language preference",()=>{
 const source=read("assets/article-language.mjs");
 assert.match(source,/ARTICLE_LANGUAGE_STORAGE_KEY="veyrost-language"/);
 assert.match(source,/group&&saved&&selected!==current/);
 assert.match(source,/windowRef\.location\.replace\(target\)/);
 assert.match(source,/link\.addEventListener\?\.\("click",\(\)=>persist\(locale\)\)/);
 assert.doesNotMatch(source,/persist\(current\);\s*const links/,"a route must not overwrite an existing user language preference");
});
test("account-first flow uses one shared Supabase PKCE session",()=>{
 const account=read("account.html"),client=read("assets/veyrost-auth-client.mjs"),guard=read("assets/veyrost-auth-guard.mjs");
 assert.match(account,/supabase\.auth\.signUp/);
 assert.match(account,/supabase\.auth\.signInWithPassword/);
 assert.match(account,/emailRedirectTo/);
 assert.match(client,/flowType:\s*"pkce"/);
 assert.match(client,/storageKey:\s*AUTH_STORAGE_KEY/);
 assert.match(guard,/supabase\.auth\.getUser\(\)/);
 assert.match(guard,/goToAccount\(/);
 assert.match(guard,/serializePendingDestination/);
 assert.doesNotMatch(guard,/searchParams\.set\(["\x27](?:next|reason)/);
 assert.match(guard,/location\.replace\(accountPath\)/);
});
test("orders page relies on the shared account and has no broken auth anchor",()=>{
 const html=read("orders.html"),module=html.match(/<script type="module">([\s\S]*?)<\/script>/i)?.[1]||"";
 assert.ok(module.length>1000);
 assert.doesNotMatch(html,/href="#auth"/);
 assert.doesNotMatch(module,/\$\("#auth"\)|\$\("#google"\)|\$\("#auth-form"\)/);
 const ids=new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]));
 const selectors=[...new Set([...module.matchAll(/\$\("#([^"]+)"\)/g)].map(m=>m[1]))];
 assert.deepEqual(selectors.filter(id=>!ids.has(id)),[],"every static DOM selector used by orders must exist");
 assert.match(module,/from\("order_events"\)\.select/);
 assert.match(module,/progressMarkup/);
});
test("main navigation preserves Account and existing order history while homepage stops promoting intake",()=>{
 for(const path of ["index.html","projects.html","company.html","contact.html","studio.html","engineering-status.html","research.html","request-help.html","orders.html"]){
  const html=read(path);
  if(path==="index.html")assert.doesNotMatch(html,/href="(?:orders\.html|\/orders)#order-form"/i);
  else assert.match(html,/href="orders\.html"/i,path+" must preserve access to existing orders");
  assert.match(html,/href="account\.html"/i, path+" must link to Account");
 }
});


test("orders restores original English labels after switching locale and reflects verified account state",()=>{const html=read("orders.html");assert.match(html,/const englishContent=new Map/);assert.match(html,/n.textContent=lang==="en"\?original/);assert.match(html,/function authUI\(session\)\{const next=session\?\.user\|\|null;if\(user\?\.id!==next\?\.id\)/);assert.match(html,/user=next;accountCopy\(\)/);assert.match(html,/lastOrders=\[\];lastEvents=\[\];lastReplies=\[\]/);});


test("auth loading gate hides even descendants with forced visibility",()=>{const css=read("assets/veyrost-brand.css");assert.match(css,/html\.veyrost-auth-pending body\{opacity:0!important;pointer-events:none!important\}/);});
