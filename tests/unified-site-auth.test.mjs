import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root=resolve(dirname(fileURLToPath(import.meta.url)),"..");
const read=path=>readFileSync(resolve(root,path),"utf8");
const shell=read("assets/veyrost-unified-shell.mjs");
const css=read("assets/veyrost-unified.css");
const auth=read("assets/veyrost-auth.mjs");
const account=read("account.html");
const accountModule=read("assets/veyrost-account.mjs");
const htmlPages=[
 "index.html","projects.html","company.html","contact.html","studio.html",
 "research.html","research-ru.html","research-tg.html","orders.html",
 "request-help.html","request-help-ru.html","request-help-tg.html",
 "engineering-status.html","aura-lab.html","matter-lab.html","spatial.html",
 "3d/index.html","404.html","person.html","person-ru.html","person-tg.html",
 "posts/cepochka-protivorechiy-prompt-tehnika-ru.html",
 "posts/chain-of-contradiction-prompt-technique-en.html",
 "posts/chain-of-contradiction-prompt-technique-tg.html",
 "posts/counterfactual-adversarial-self-critique-prompt-en.html",
 "posts/counterfactual-adversarial-self-critique-prompt-tg.html",
 "posts/devils-advocate-prompt-ai-self-critique-en.html",
 "posts/devils-advocate-prompt-ai-self-critique-tg.html",
 "posts/kontrfakticheskaya-sostyazatelnaya-samokritika-pro-ru.html",
 "posts/prompt-advokat-dyavola-samokritika-ii-ru.html",
 "posts/three-phase-verification-prompt-en.html",
 "posts/three-phase-verification-prompt-tg.html",
 "posts/trehfaznaya-verifikaciya-prompt-ru.html"
];

test("all public site pages load the same authentication gate, header stylesheet and shell",()=>{
 for(const path of htmlPages){
  const html=read(path);
  assert.match(html,/classList\.add\("vyr-auth-pending"\)/,path+" must hide content until session validation");
  assert.match(html,/assets\/veyrost-unified\.css/,path+" must use the shared design system");
  assert.match(html,/assets\/veyrost-unified-shell\.mjs/,path+" must mount shared navigation and account state");
 }
});

test("the account and Google verification callback pages are the only public entry routes",()=>{
 assert.doesNotMatch(account,/vyr-auth-pending/);
 assert.match(account,/assets\/veyrost-account\.mjs/);
 assert.match(account,/assets\/veyrost-unified-shell\.mjs/);
 assert.ok(shell.includes("const isAccountPage = /"));
 assert.ok(shell.includes("account\\\\.html$"));
 assert.ok(shell.includes("google[a-f0-9]+"));
 assert.match(shell,/google\[a-f0-9\]/);
 assert.match(shell,/location\.replace\("\/account\.html\?next="/);
});

test("one shared Supabase client persists one PKCE session for the whole website",()=>{
 assert.match(auth,/flowType: "pkce"/);
 assert.match(auth,/persistSession: true/);
 assert.match(auth,/autoRefreshToken: true/);
 assert.match(auth,/storageKey: "veyrost-orders-auth"/);
 assert.doesNotMatch(auth,/service_role|secret_key/i);
 assert.match(shell,/import \{ supabase \} from "\.\/veyrost-auth\.mjs"/);
 assert.match(accountModule,/import \{ supabase \} from "\.\/veyrost-auth\.mjs"/);
});

test("the global header exposes the same navigation and three locale controls on every page",()=>{
 for(const key of ["overview","projects","orders","myOrders","workspace","company","research","contact"])assert.ok(shell.includes('data-vyr-nav="'+key+'"'));
 for(const key of ["en","ru","tj"])assert.ok(shell.includes('data-vyr-language="'+key+'"'));
 assert.match(css,/\.vyr-global-header/);
 assert.match(css,/\.vyr-global-language/);
 assert.match(css,/\.vyr-global-menu-panel/);
 assert.match(shell,/veyrost:languagechange/);
 assert.match(shell,/localStorage\.setItem\("veyrost-language",next\)/);
});

test("page-specific controls are retained in the common tool rail",()=>{
 for(const selector of ["#aura-toggle","#layout-toggle","#menuLock","#settingsLock","#spatial-diagnostics-toggle","#simulation-toggle","#reset-layout","#service-simulation","#exit-3d","#back-link"])assert.ok(shell.includes(selector));
 assert.match(shell,/legacyControls\.querySelector\("#aura-language,#spatial-language"\)/);
});

test("shared auth modules and account module parse as valid JavaScript",()=>{
 for(const path of ["assets/veyrost-auth.mjs","assets/veyrost-unified-shell.mjs","assets/veyrost-account.mjs"]){
  const result=spawnSync(process.execPath,["--check",resolve(root,path)],{encoding:"utf8"});
  assert.equal(result.status,0,result.stderr||result.stdout);
 }
 const result=spawnSync(process.execPath,["--check","--input-type=module"],{input:account.match(/<script type="module">([\s\S]*?)<\/script>/i)?.[1]||"",encoding:"utf8"});
 assert.equal(result.status,0,result.stderr||result.stdout);
});
