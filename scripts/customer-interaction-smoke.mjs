import assert from "node:assert/strict";
import { once } from "node:events";
import { readFile, realpath } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, resolve } from "node:path";
import { chromium } from "playwright";
import worker from "../hosting/portal-worker.mjs";
import { BRIEF_STORAGE_KEY } from "../assets/project-brief.mjs";

const root = await realpath(process.argv[2]);
const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css",
  ".js": "application/javascript",
  ".mjs": "application/javascript",
  ".png": "image/png",
  ".svg": "image/svg+xml",
};
const env = {ASSETS: {async fetch(request) {
  const path = new URL(request.url).pathname;
  const file = resolve(root, "." + path);
  assert.ok(file.startsWith(root + "/"));
  try {
    const data = await readFile(file);
    return new Response(data, {headers: {"content-type": types[extname(file)] ?? "application/octet-stream"}});
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return new Response(null, {status: 404});
  }
}}};
const server = createServer(async (request, response) => {
  try {
    const result = await worker.fetch(new Request("http://" + request.headers.host + request.url,{method:request.method}), env);
    response.writeHead(result.status, Object.fromEntries(result.headers));
    response.end(Buffer.from(await result.arrayBuffer()));
  } catch (error) {
    response.writeHead(500);
    response.end(String(error));
  }
});
server.listen(0, "127.0.0.1");
await once(server, "listening");
const origin = "http://127.0.0.1:" + server.address().port;
let browser;

try {
  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.VEYROST_CHROMIUM || undefined
  });
  const errors = [];
  for (const [width, locale, htmlLang, heading, services, help] of [
    [320, "tj", "tg", "Фармоиши таҳия", "/services-tg", "/help-tg"],
    [390, "ru", "ru", "Заказать разработку", "/services-ru", "/help-ru"],
    [1440, "en", "en", "Request development", "/services", "/help"]
  ]) {
    const context = await browser.newContext({viewport: {width, height: 850}, reducedMotion: "reduce"});
    let signedIn = false;
    await context.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname !== "/assets/veyrost-auth-client.mjs") return route.continue();
      // These fixtures keep account and order actions off Supabase.
      const user = signedIn ? {id: "brief-test-user", email: "brief-test@example.invalid", email_confirmed_at: "2026-12-07"} : null;
      return route.fulfill({
        contentType: "application/javascript",
        body: `const user=${JSON.stringify(user)};
          const session=user?{user}:null;
          export const supabase={
            auth:{
              getUser:async()=>({data:{user}}),
              getSession:async()=>({data:{session}}),
              mfa:{getAuthenticatorAssuranceLevel:async()=>({data:{currentLevel:"aal1",nextLevel:"aal1"}})},
              onAuthStateChange:()=>({})
            },
            from:()=>({select:()=>({eq:()=>({order:async()=>({data:[]})})})}),
            rpc:async name=>{if(name!=="vrc_wallet")throw Error("unexpected write");return {data:{balance:100,monthly:100,bonus:0,history:[]}};}
          };`
      });
    });
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    page.on("pageerror", error => errors.push(error.message));
    page.on("response", response => {
      if (response.url().startsWith(origin) && response.status() >= 400) {
        errors.push(response.status() + " " + new URL(response.url()).pathname);
      }
    });
    const open = async pathname => {
      const response = await page.goto(origin + pathname);
      assert.equal(response.status(), 200, pathname);
    };
    const menu = page.locator("#menu-toggle");
    await open("/");
    assert.equal(await page.locator(".home-quick-links").isVisible(), width >= 981);
    assert.equal(await page.locator(".footer").getByRole("link", {name: "VEYROST", exact: true}).count(), 1);
    await page.keyboard.press("Tab");
    assert.equal(await page.locator(":focus").getAttribute("href"), "#main-content");
    await page.keyboard.press("Tab");
    assert.equal(await page.locator(":focus").getAttribute("id"), "menu-toggle");
    await page.keyboard.press("Enter");
    assert.equal(await menu.getAttribute("aria-expanded"), "true");
    if (locale !== "en") {
      await page.locator("#language-menu-toggle").click();
      await page.locator("#language-menu button[data-lang=" + locale + "]").click();
      assert.equal(await page.locator(":focus").getAttribute("id"), "language-menu-toggle");
    }
    await page.waitForFunction(lang => document.documentElement.lang === lang, htmlLang);
    assert.ok((await page.locator("#language-menu-toggle").getAttribute("aria-label")).startsWith(locale.toUpperCase()));
    assert.equal(await page.locator(".home-quick-links [data-service-guide]").getAttribute("href"), services);
    if (await menu.getAttribute("aria-expanded") !== "true") await menu.click();
    assert.equal(await page.locator("#mobile-nav [data-service-guide]").getAttribute("href"), services);
    assert.equal(await page.locator("#mobile-nav [data-help-center]").getAttribute("href"), help);
    await page.keyboard.press("Escape");
    assert.equal(await menu.getAttribute("aria-expanded"), "false");
    assert.equal(await page.locator(":focus").getAttribute("id"), "menu-toggle");
    assert.equal(await page.locator("#mobile-nav").evaluate(el=>el.inert),true);
    await menu.click();assert.equal(await page.locator("#mobile-nav").evaluate(el=>el.inert),false);
    await page.locator("#mobile-nav a").first().focus();await page.locator("h1").dispatchEvent("click");
    assert.equal(await page.locator("#mobile-nav").evaluate(el=>el.inert),true);assert.equal(await menu.evaluate(el=>el===document.activeElement),true);
    assert.equal(await page.locator("#home-order-cta").textContent(), heading);
    if(width===1440){
      // Real same-origin second tab: language, links and focus synchronize without reloading.
      const peer=await context.newPage();
      try{
        await peer.goto(origin+"/");
        await page.locator("#vp-home-query").focus();
        await peer.evaluate(()=>localStorage.setItem("veyrost-language","ru"));
        await page.waitForFunction(()=>document.documentElement.lang==="ru");
        assert.equal(await page.locator('[data-vp-app="services"]').getAttribute("href"),"/services-ru");
        assert.equal(await page.locator(":focus").getAttribute("id"),"vp-home-query");
        await peer.evaluate(()=>localStorage.setItem("veyrost-language","__proto__"));
        await page.waitForFunction(()=>document.documentElement.lang==="en");
        assert.equal(await page.locator('[data-vp-app="services"]').getAttribute("href"),"/services");
        await peer.evaluate(()=>localStorage.setItem("veyrost-language","tj"));
        await page.waitForFunction(()=>document.documentElement.lang==="tg");
        assert.equal(await page.locator('[data-vp-app="services"]').getAttribute("href"),"/services-tg");
        await peer.evaluate(()=>localStorage.setItem("veyrost-language","en"));
        await page.waitForFunction(()=>document.documentElement.lang==="en");
        assert.equal(await page.locator("#home-order-cta").textContent(),heading);
      }finally{await peer.close()}
    }
    const studioLink = page.locator("a[href=\"https://studio.veyrost.com/\"]").filter({hasText: /Studio/});
    assert.ok(await studioLink.count() >= 1, "Studio entry point is present");
    assert.equal(await page.locator("#home-studio").count(), 1);
    assert.equal(await page.locator("#home-studio").locator("..").locator("..").locator("a[href=\"https://studio.veyrost.com/about\"]").count(), 1);
    assert.equal(await page.locator("#aura-toggle, #layout-toggle, #menu-repair-notice").count(), 0);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));

    // Real Chromium search and product navigation on the built release artifact.
    const searchLabels={en:["Services","Search VEYROST","services","No matching results"],ru:["Услуги","Поиск по VEYROST","услгуи","Ничего не найдено"],tg:["Хизматрасониҳо","Ҷустуҷӯ дар VEYROST","хизматрасонхо","Натиҷае ёфт нашуд"]}[htmlLang];
    const [serviceLabel,searchLabel,query,noResults]=searchLabels;
    assert.equal(await page.locator(".vp-apps [data-vp-app]").count(),9);
    assert.equal(await page.locator(".vp-apps [data-vp-app-description]").count(),9);
    assert.equal(await page.locator("#vp-search-fallback").isVisible(),false);
    const appCategory=page.locator("#vp-app-category"),appLinks=page.locator(".vp-apps a:visible");
    assert.equal(await appCategory.isVisible(),true);
    assert.equal(await appLinks.count(),9);
    for(const category of ["build","account","help"]){await appCategory.selectOption(category);assert.equal(await appLinks.count(),3);assert.ok((await page.locator("#vp-app-count").textContent()).includes("3"));}
    await appCategory.selectOption("build");
    assert.equal(await page.locator('[data-vp-app="studio"]').isVisible(),true);
    assert.equal(await page.locator('[data-vp-app="orders"]').isVisible(),false);
    await appCategory.selectOption("all");assert.equal(await appLinks.count(),9);
    assert.equal(await page.locator('[data-vp-app="services"] strong').textContent(),serviceLabel);
    assert.equal(new URL(await page.locator('[data-vp-app="services"]').getAttribute("href"),origin).pathname,services);
    const research=htmlLang==="en"?"/research":"/research-"+htmlLang;
    assert.equal(new URL(await page.locator('[data-vp-app="research"]').getAttribute("href"),origin).pathname,research);
    const homeSearch=page.locator("#vp-home-query"), homeResults=page.locator("#vp-home-results"), homeStatus=page.locator("#vp-home-status");
    await page.waitForFunction(()=>!document.querySelector("#vp-home-query")?.disabled);
    assert.equal(await page.locator("#vp-search-label").textContent(),searchLabel);
    await homeSearch.fill(query);
    await homeResults.locator("a").first().waitFor();
    assert.equal(await homeResults.locator("a").first().getAttribute("href"),origin+services);
    assert.ok((await homeResults.locator("a").first().locator(".vp-result-description").textContent()).length>10);
    assert.equal(await homeResults.locator("a").first().locator("strong").textContent(),serviceLabel);
    assert.ok((await homeStatus.textContent()).trim());
    await homeSearch.press("ArrowDown");
    assert.equal(await page.locator(":focus").getAttribute("href"),origin+services);
    await page.keyboard.press("ArrowUp");
    assert.equal(await page.locator(":focus").getAttribute("id"),"vp-home-query");
    await homeSearch.dispatchEvent("keydown",{key:"Enter",isComposing:true});
    assert.equal(new URL(page.url()).pathname,"/");
    const filter=page.locator("#vp-home-category"),clearSearch=page.locator("#vp-home-clear");
    await homeSearch.fill("");
    await filter.selectOption("projects");
    assert.equal(await homeResults.locator("a").count(),8);
    assert.ok(await homeResults.locator('a[href="https://studio.veyrost.com/"]').count());
    await homeSearch.fill(query);
    assert.equal(await homeResults.locator("a").count(),0);
    await clearSearch.click();
    assert.equal(await filter.inputValue(),"all");
    assert.equal(await homeSearch.inputValue(),"");
    const prefix={en:"serv",ru:"услу",tg:"хизмат"}[htmlLang];
    await homeSearch.fill(prefix);
    const suggestion=page.locator(".vp-home-search .vp-suggestion-buttons").getByRole("button",{name:serviceLabel,exact:true});
    assert.equal(await suggestion.count(),1);
    await suggestion.click();
    assert.equal(await homeSearch.inputValue(),serviceLabel);
    assert.equal(await homeSearch.evaluate(e=>e===document.activeElement),true);
    await homeSearch.press("Escape");
    console.log("PASS scoped portal search, title completion and clear:",width,htmlLang);
    // Advanced search: all published matches are reachable, account tools can be excluded.
    const mode=page.locator("#vp-home-mode"),scope=page.locator("#vp-home-scope"),advanced=page.locator(".vp-home-search .vp-advanced-search");
    assert.equal(await mode.isVisible(),false);await advanced.locator("summary").focus();await page.keyboard.press("Enter");assert.equal(await mode.isVisible(),true);
    await scope.selectOption("public");
    assert.equal(await homeResults.locator("a").count(),12);
    const more=page.locator(".vp-more-results");
    assert.equal(await more.isVisible(),true);
    await more.click();
    assert.equal(await homeResults.locator("a").count(),26);
    assert.equal(await homeResults.locator("a").nth(12).evaluate(e=>e===document.activeElement),true);
    const publicPaths=await homeResults.locator("a").evaluateAll(links=>links.map(a=>new URL(a.href).pathname));
    assert.ok(publicPaths.includes("/privacy"));assert.ok(publicPaths.includes("/terms"));
    assert.ok(!publicPaths.some(p=>["/account","/orders","/dashboard","/studio"].includes(p)));
    await clearSearch.click();
    assert.equal(await scope.inputValue(),"all");
    const phrase={en:"service reachability",ru:"доступность сервисов",tg:"дастрасии хизматрасониҳо"}[htmlLang];
    await mode.selectOption("phrase");
    await homeSearch.fill(phrase);
    assert.equal(await homeResults.locator("a").count(),1);
    assert.equal(await homeResults.locator("a").first().getAttribute("href"),origin+help.replace("/help","/status"));
    const typo={en:"servcies",ru:"услгуи",tg:"хизматрасонхо"}[htmlLang];
    await homeSearch.fill(typo);
    assert.equal(await homeResults.locator("a").count(),0);
    await mode.selectOption("all-words");
    const correction=page.locator(".vp-home-search .vp-suggestion-buttons button[aria-label]").filter({hasText:serviceLabel});
    assert.equal(await correction.count(),1);
    await correction.click();
    assert.equal(await homeSearch.inputValue(),serviceLabel);
    await homeSearch.fill("veyrost-pagehide-fixture");
    await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent("pagehide",{persisted:true})));
    assert.equal(await homeSearch.inputValue(),"");assert.equal(await scope.inputValue(),"all");assert.equal(await mode.inputValue(),"all-words");assert.equal(await mode.isVisible(),false);
    console.log("PASS exact phrase, public scope, accessible result expansion, typo correction and pagehide query cleanup:",width,htmlLang);

    // Pinned shortcuts are explicitly chosen, persist only fixed IDs, and can be removed.
    const pin=page.locator("#vp-pin-choice"),pinList=page.locator("[data-pin-list]");
    await pin.selectOption("services");
    await page.locator("[data-pin-add]").click();
    assert.equal(await pinList.locator("a").count(),1);
    assert.equal(new URL(await pinList.locator("a").first().getAttribute("href"),origin).pathname,services);
    assert.equal(await page.evaluate(()=>localStorage.getItem("veyrost-platform:shortcuts")),'["services"]');
    await open("/");
    await pin.waitFor();await page.waitForFunction(()=>!document.querySelector("#vp-pin-choice")?.disabled);
    assert.equal(await pinList.locator("a").count(),1);
    await pinList.locator("a").first().focus();await page.evaluate(()=>window.dispatchEvent(new StorageEvent("storage",{key:"veyrost-platform:shortcuts"})));assert.equal(await pinList.locator("a").first().evaluate(el=>el===document.activeElement),true);
    await page.evaluate(()=>{localStorage.removeItem("veyrost-platform:shortcuts");window.dispatchEvent(new StorageEvent("storage",{key:"veyrost-platform:shortcuts"}))});assert.equal(await pin.evaluate(el=>el===document.activeElement),true);
    await pin.selectOption("services");await page.locator("[data-pin-add]").click();await pin.selectOption("services");await page.locator("[data-pin-remove]").click();
    assert.equal(await pinList.locator("a").count(),0);
    await pin.selectOption("help");await page.locator("[data-pin-add]").click();
    await pin.selectOption("studio");await page.locator("[data-pin-add]").click();
    await page.locator("[data-pin-earlier]").click();assert.deepEqual(await pinList.locator("a").evaluateAll(links=>links.map(a=>a.dataset.pinId)),["studio","help"]);
    assert.equal(await page.locator("[data-pin-earlier]").isDisabled(),true);
    await page.locator("[data-pin-later]").click();assert.deepEqual(await pinList.locator("a").evaluateAll(links=>links.map(a=>a.dataset.pinId)),["help","studio"]);
    await page.locator("[data-pin-clear]").click();
    assert.equal(await page.evaluate(()=>localStorage.getItem("veyrost-platform:shortcuts")),null);
    console.log("PASS explicit localized pinned shortcuts, persistence and removal:",width,htmlLang);
    const marker="veyrost-local-query-sample-9q4z";
    const leaks=[];
    const observe=request=>{if(request.url().includes(marker)||(request.postData()||"").includes(marker))leaks.push(request.url())};
    page.on("request",observe);
    await homeSearch.fill(marker);
    assert.equal(await homeStatus.textContent(),noResults);
    assert.equal(await homeResults.isVisible(),false);
    assert.equal(await page.evaluate(value=>[...Object.values(localStorage),...Object.values(sessionStorage)].some(item=>String(item).includes(value)),marker),false);
    await homeSearch.press("Escape");
    assert.equal(await homeSearch.inputValue(),"");
    assert.equal(await homeStatus.textContent(),"");
    assert.deepEqual(leaks,[],"The synthetic local search value must not enter a request");
    page.off("request",observe);
    const trigger=page.locator(".vp-trigger"), dialog=page.locator("#vp-dialog"), dialogSearch=dialog.locator('input[type="search"]');
    const settingsEntry=page.locator("#vp-display-entry");await settingsEntry.click();await dialog.waitFor({state:"visible"});
    assert.equal(await page.locator(":focus").getAttribute("id"),"vp-display-theme");
    const motion=dialog.locator("#vp-display-motion");assert.equal(await motion.inputValue(),"system");await motion.selectOption("reduce");assert.equal(await page.evaluate(()=>document.documentElement.classList.contains("reduced-motion")),true);assert.equal(await page.evaluate(()=>localStorage.getItem("veyrost-setting:reduced-motion")),"true");
    await motion.selectOption("system");assert.equal(await page.evaluate(()=>localStorage.getItem("veyrost-setting:reduced-motion")),null);
    await page.keyboard.press("Escape");await dialog.waitFor({state:"hidden"});await page.waitForFunction(()=>document.activeElement?.id==="vp-display-entry");
    await trigger.click();
    await dialog.waitFor({state:"visible"});
    assert.equal(await trigger.getAttribute("aria-expanded"),"true");
    assert.equal(await trigger.getAttribute("aria-controls"),"vp-dialog");
    assert.equal(await dialogSearch.evaluate(el=>el===document.activeElement),true);
    const displayTheme=dialog.locator("#vp-display-theme"),displaySize=dialog.locator("#vp-display-size"),displayStatus=dialog.locator("#vp-display-status");
    assert.equal(await displayTheme.isVisible(),false);await dialog.locator(".vp-display-disclosure summary").click();
    assert.equal(await dialog.locator('label[for="vp-display-theme"]').isVisible(),true);assert.equal(await dialog.locator('label[for="vp-display-size"]').isVisible(),true);
    await displayTheme.selectOption("light");assert.equal(await page.evaluate(()=>document.documentElement.dataset.platformTheme),"light");const savedDisplay=await displayStatus.textContent();assert.ok(savedDisplay?.trim());
    await displaySize.selectOption("large");assert.equal(await page.evaluate(()=>localStorage.getItem("veyrost-platform:text")),"large");
    await dialogSearch.fill(query);
    await dialog.locator(".vp-results a").first().waitFor();
    await dialogSearch.focus();
     const themeBeforeForeignEvent=await dialog.locator("#vp-display-theme").inputValue();
     await page.evaluate(()=>{localStorage.setItem("veyrost-platform:theme","dark");sessionStorage.setItem("veyrost-platform:theme","light");window.dispatchEvent(new StorageEvent("storage",{key:"veyrost-platform:theme",storageArea:sessionStorage}));sessionStorage.removeItem("veyrost-platform:theme")});
     assert.equal(await dialog.locator("#vp-display-theme").inputValue(),themeBeforeForeignEvent);
     await page.evaluate(()=>{localStorage.setItem("veyrost-platform:theme","dark");window.dispatchEvent(new StorageEvent("storage",{key:"veyrost-platform:theme"}))});
    assert.equal(await dialogSearch.evaluate(el=>el===document.activeElement),true);assert.equal(await dialogSearch.inputValue(),query);assert.equal(await displayTheme.inputValue(),"dark");
    await dialog.locator(".vp-display-settings button").click();assert.equal(await page.evaluate(()=>localStorage.getItem("veyrost-platform:text")),null);assert.notEqual(await displayStatus.textContent(),savedDisplay);assert.equal(await dialogSearch.inputValue(),query);
    await dialogSearch.focus();
    assert.equal(await dialog.locator(".vp-results a").first().getAttribute("href"),origin+services);
    assert.ok((await dialog.locator(".vp-results a").first().locator(".vp-result-description").textContent()).length>10);
    await dialogSearch.press("ArrowDown");
    assert.equal(await page.locator(":focus").getAttribute("href"),origin+services);
    await page.keyboard.press("Escape");
    await dialog.waitFor({state:"hidden"});
    await page.waitForFunction(()=>document.querySelector(".vp-trigger")?.getAttribute("aria-expanded")==="false");
    assert.equal(await trigger.evaluate(el=>el===document.activeElement),true);
    await trigger.click();
    await dialog.waitFor({state:"visible"});
    assert.equal(await dialogSearch.inputValue(),"","Closed dialog must not retain the previous query");
    assert.equal(await displayTheme.isVisible(),false);
    // Close queues a native close event; focus may already belong to the home
    // input when that event arrives. Exercise the actual browser race directly.
    await page.evaluate(async()=>{
      const modal=document.querySelector("#vp-dialog"),home=document.querySelector("#vp-home-query");
      const closed=new Promise(resolve=>modal.addEventListener("close",resolve,{once:true}));
      modal.close();
      home.focus();
      await closed;
    });
    await dialog.waitFor({state:"hidden"});
    assert.equal(await homeSearch.evaluate(el=>el===document.activeElement),true,"Delayed dialog close must not steal the new search focus");
    assert.equal(await trigger.getAttribute("aria-expanded"),"false");
    await homeSearch.fill(query);
    assert.equal(await homeResults.locator("a").first().getAttribute("href"),origin+services);
    await homeSearch.press("Enter");
    await page.waitForURL(origin+services);
    await open("/");
    console.log("PASS localized portal search, product launcher, keyboard and synthetic query privacy:",width,htmlLang);

    assert.match(await page.locator("#home-order-cost").textContent(), /20 VRC/);
    await page.locator("#home-order-cta").click();
    await page.waitForURL(url => /^\/account(?:\.html)?$/.test(url.pathname));
    const destination = await page.evaluate(() => localStorage.getItem("veyrost-auth-next"));
    assert.match(destination ?? "", /\/orders#order-form/);


    // Exercise self-service Help on the real release artifact, not a simulated DOM.
    await open(help);
    const helpSearch=page.locator("#help-search"), helpStatus=page.locator("#help-results");
    await helpSearch.waitFor();
    const helpNetworkBlocked=await page.evaluate(async()=>{try{await fetch("/assets/help-center.css");return false;}catch{return true;}});
    assert.equal(helpNetworkBlocked,true,"Help CSP must block programmatic network access even on the local release server");
    assert.equal(await page.locator("[data-guide]:visible").count(),14);
    const helpQuery={en:"passwrod",ru:"парлоь",tg:"парло"}[htmlLang];
    await helpSearch.fill(helpQuery);
    await page.locator("#recovery").waitFor({state:"visible"});
    assert.ok((await helpStatus.textContent()).trim());
    await helpSearch.press("ArrowDown");
    assert.ok((await page.locator(":focus").getAttribute("href")).startsWith("#"));
    await page.keyboard.press("Escape");
    assert.equal(await helpSearch.evaluate(el=>el===document.activeElement),true);
    assert.equal(await page.locator("[data-guide]:visible").count(),14);
    const helpMarker="veyrost-help-local-unknown-39z";
    const helpLeaks=[];
    const observeHelp=request=>{if(request.url().includes(helpMarker)||(request.postData()||"").includes(helpMarker))helpLeaks.push(request.url())};
    page.on("request",observeHelp);
    await helpSearch.fill(helpMarker);
    assert.equal(await page.locator("[data-guide]:visible").count(),0);
    assert.equal(await page.locator("#help-empty").isVisible(),true);
    assert.equal(await page.evaluate(value=>[...Object.values(localStorage),...Object.values(sessionStorage)].some(v=>String(v).includes(value)),helpMarker),false);
    await page.locator("#help-reset").click();
    assert.equal(await page.locator("[data-guide]:visible").count(),14);
    assert.deepEqual(helpLeaks,[]);
    page.off("request",observeHelp);
    await helpSearch.fill("zzzxqxy123");
    await page.evaluate(()=>{location.hash="data-export"});
    await page.locator("#data-export").waitFor({state:"visible"});
    assert.equal(await helpSearch.inputValue(),"");
    await helpSearch.fill("veyrost-pagehide-fixture");await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent("pagehide",{persisted:true})));assert.equal(await helpSearch.inputValue(),"");assert.equal(await page.locator("[data-guide]:visible").count(),14);
    assert.equal(await page.locator("#data-export a[href='/account']").count(),1);
    assert.equal(await page.locator("#data-deletion a[href='/contact']").count(),1);
    assert.equal(await page.locator("#studio-workspace a[href='https://studio.veyrost.com/']").count(),1);
    console.log("PASS expanded multilingual Help, fuzzy retrieval, keyboard, fragment and local query privacy:",width,htmlLang);
    // Local feedback preparation and display settings on the independent Help document.
    const draftMarker="veyrost-feedback-fixture-019";
    const draftLeaks=[];
    const observeDraft=request=>{if(request.url().includes(draftMarker)||(request.postData()||"").includes(draftMarker))draftLeaks.push(request.url())};
    page.on("request",observeDraft);
    await page.locator("[data-feedback-prepare]").click();
    assert.equal(await page.locator("[data-feedback-title]").getAttribute("aria-invalid"),"true");assert.equal(await page.locator("[data-feedback-details]").getAttribute("aria-invalid"),"true");
    assert.equal(await page.locator("[data-feedback-title]").evaluate(el=>el===document.activeElement),true);assert.match(await page.locator("[data-feedback-title]").getAttribute("aria-describedby"),/feedback-validation-state/);
    await page.locator('[data-feedback-topic]').selectOption("accessibility");
    await page.locator('[data-feedback-title]').fill(draftMarker);
    await page.locator('[data-feedback-details]').fill("Synthetic expected and actual behavior");
    await page.locator('[data-feedback-prepare]').click();
    assert.equal(await page.locator("[data-feedback-title]").getAttribute("aria-invalid"),null);assert.equal(await page.locator("[data-feedback-details]").getAttribute("aria-invalid"),null);
    assert.match(await page.locator('[data-feedback-output]').inputValue(),new RegExp(draftMarker));
    assert.equal(await page.locator('[data-feedback-copy]').isEnabled(),true);
    assert.equal(await page.evaluate(v=>[...Object.values(localStorage),...Object.values(sessionStorage)].some(x=>String(x).includes(v)),draftMarker),false);
    await page.locator('[data-feedback-details]').fill("Edited synthetic fixture");
    assert.equal(await page.locator('[data-feedback-output]').inputValue(),"");
    assert.equal(await page.locator('[data-feedback-copy]').isEnabled(),false);
    await page.locator('[data-feedback-clear]').click();
    assert.equal(await page.locator('[data-feedback-title]').inputValue(),"");
    assert.equal(await page.locator('[data-feedback-details]').inputValue(),"");
    assert.deepEqual(draftLeaks,[]);page.off("request",observeDraft);
    await page.locator('[data-display-theme]').selectOption("light");
    await page.locator('[data-display-size]').selectOption("large");
    await page.locator("[data-display-motion]").selectOption("reduce");assert.equal(await page.evaluate(()=>document.documentElement.classList.contains("reduced-motion")),true);assert.equal(await page.evaluate(()=>localStorage.getItem("veyrost-setting:reduced-motion")),"true");
    assert.deepEqual(await page.evaluate(()=>[document.documentElement.dataset.platformTheme,document.documentElement.dataset.platformText]),["light","large"]);
    console.log("PASS local feedback draft validation, edit invalidation, clear and no transmission:",width,htmlLang);
    // Status is opt-in, bounded, locale-aware and never uses customer or Studio endpoints.
    const statusPath=help.replace("/help","/status");
    const statusRequests=[];
    const observeStatus=request=>{if(request.method()==="HEAD")statusRequests.push({path:new URL(request.url()).pathname,origin:new URL(request.url()).origin,method:request.method(),body:request.postData()})};
    page.on("request",observeStatus);
    await page.locator('footer a[href="'+statusPath+'"]').click();
    await page.waitForURL(origin+statusPath);
    await page.waitForFunction(()=>document.documentElement.dataset.platformTheme==="light"&&document.documentElement.dataset.platformText==="large");
    assert.equal(await page.locator('[data-display-theme]').inputValue(),"light");
    assert.equal(await page.locator('[data-display-size]').inputValue(),"large");
    assert.equal(await page.locator("[data-display-motion]").inputValue(),"reduce");assert.equal(await page.evaluate(()=>document.documentElement.classList.contains("reduced-motion")),true);
    const checkButton=page.locator("#check-public");await checkButton.waitFor();
    assert.equal(await page.locator('[data-state="unchecked"]').count(),5);
    assert.deepEqual(statusRequests,[],"No automatic status traffic");
    const statusStorage=await page.evaluate(()=>[JSON.stringify(localStorage),JSON.stringify(sessionStorage)]);
    await checkButton.click();
    await page.waitForFunction(()=>document.querySelectorAll('[data-state="reachable"]').length===5);
    assert.equal(await page.locator("#public-checks").getAttribute("aria-busy"),"false");
    assert.equal(statusRequests.length,5);
    assert.ok(statusRequests.every(r=>r.origin===origin&&r.method==="HEAD"&&r.body===null));
    assert.deepEqual(statusRequests.map(r=>r.path).sort(),["/",services,help,help.replace("/help","/brief"),"/projects"].sort());
    assert.deepEqual(await page.evaluate(()=>[JSON.stringify(localStorage),JSON.stringify(sessionStorage)]),statusStorage);
    assert.ok((await page.locator("#status-summary").textContent()).includes("5"));
    assert.equal(await page.locator("#cancel-public").isDisabled(),true);
    if(width===1440){
      await page.route("**/*",async route=>{if(route.request().method()==="HEAD"){await new Promise(resolve=>setTimeout(resolve,300));try{await route.abort()}catch{}}else await route.fallback()});
      await checkButton.click();await page.locator("#cancel-public").click();assert.equal(await page.locator("#public-checks").getAttribute("aria-busy"),"false");assert.equal(await page.locator("[data-state=unverified]").count(),5);assert.equal(await checkButton.isEnabled(),true);
      await page.unroute("**/*");
    }
    page.off("request",observeStatus);
    console.log("PASS opt-in public status reachability, fixed routes, no storage:",width,htmlLang);
    const briefPath = help.replace("/help", "/brief");
    await open(services);
    const serviceBriefLink = page.locator("#service-brief-link");
    assert.equal(await serviceBriefLink.getAttribute("href"), briefPath);
    assert.ok(await page.locator("#service-brief-note").isVisible());
    await serviceBriefLink.click();
    await page.waitForURL(origin + briefPath);
    await page.waitForFunction(()=>document.documentElement.dataset.platformTheme==="light"&&document.documentElement.dataset.platformText==="large");
    assert.equal(await page.locator('[data-display-theme]').inputValue(),"light");
    assert.equal(await page.locator("[data-display-motion]").inputValue(),"reduce");
    await page.locator('[data-display-reset]').click();
    assert.equal(await page.locator("[data-display-motion]").inputValue(),"reduce");
    await page.locator("[data-display-motion]").selectOption("system");assert.equal(await page.evaluate(()=>localStorage.getItem("veyrost-setting:reduced-motion")),null);
    assert.deepEqual(await page.evaluate(()=>[document.documentElement.dataset.platformTheme,document.documentElement.dataset.platformText,localStorage.getItem("veyrost-platform:theme"),localStorage.getItem("veyrost-platform:text")]),["dark","normal",null,null]);
    console.log("PASS display theme and text-size persistence across Help, Status and Brief and isolated reset:",width,htmlLang);
    await page.locator("#brief-form").waitFor();
    assert.equal(await page.locator("html").getAttribute("lang"), htmlLang);
    // WCAG 3.3.1/3.3.2/4.1.3: localized visible field errors, association and focus.
    await page.locator("#brief-form button[type=submit]").click();
    assert.equal(await page.locator("#brief-title").getAttribute("aria-invalid"), "true");
    assert.ok(await page.locator("#brief-title-error").isVisible());
    assert.match(await page.locator("#brief-title").getAttribute("aria-describedby"), /brief-title-error/);
    assert.equal(await page.locator(":focus").getAttribute("id"), "brief-title");
    assert.ok(await page.locator("#brief-validation-summary").isVisible());
    await page.locator("#brief-title").fill("Partial project");
    assert.equal(await page.locator("#brief-title").getAttribute("aria-invalid"), null);
    assert.equal(await page.locator("#brief-title-error").isVisible(), false);
    const otherLanguage = page.locator(".languages a:not([aria-current])").first();
    page.once("dialog", dialog => dialog.dismiss());
    await otherLanguage.click();
    assert.equal(await page.locator("#brief-title").inputValue(), "Partial project");
    assert.equal(new URL(page.url()).pathname, briefPath);
    await page.locator("#brief-title").fill("");

    const initialHint = await page.locator("#brief-service-hint").textContent();
    await page.locator("#brief-service").selectOption("telegram_bot");
    assert.notEqual(await page.locator("#brief-service-hint").textContent(), initialHint);
    await page.locator("#brief-title").fill("Workshop booking bot");
    await page.locator("#brief-problem").fill("Phone calls interrupt the workshop during appointments.");
    await page.locator("#brief-audience").fill("Workshop customers");
    await page.locator("#brief-result").fill("Customers can see available slots and request one <example>.");
    assert.match(await page.locator("#brief-preview").inputValue(), /available slots/);
    assert.equal(await page.evaluate(key => sessionStorage.getItem(key), BRIEF_STORAGE_KEY), null);
    await page.locator("#brief-form button[type=submit]").click();
    await page.waitForURL(url => /^\/account(?:\.html)?$/.test(url.pathname));
    const saved = await page.evaluate(key => JSON.parse(sessionStorage.getItem(key)), BRIEF_STORAGE_KEY);
    assert.equal(saved.title, "Workshop booking bot");
    assert.equal(saved.service, "telegram_bot");

    signedIn = true;
    await open("/orders#order-form");
    const importButton = page.locator("#brief-import-button");
    await importButton.waitFor();
    const titleField = page.locator("#project-title");
    const detailsField = page.locator("#details");
    assert.equal(await titleField.inputValue(), "");
    await titleField.fill("Keep this existing input");
    await importButton.click();
    assert.equal(await titleField.inputValue(), "Keep this existing input");
    assert.equal(await page.evaluate(key => JSON.parse(sessionStorage.getItem(key)).title, BRIEF_STORAGE_KEY), saved.title);
    await titleField.fill("");
    await importButton.click();
    assert.equal(await titleField.inputValue(), saved.title);
    assert.equal(await detailsField.inputValue(), saved.details);
    assert.equal(await page.locator("#service").inputValue(), saved.service);
    assert.equal(await page.locator("#consent").isChecked(), false);
    assert.equal(await page.evaluate(key => sessionStorage.getItem(key), BRIEF_STORAGE_KEY), null);
    assert.equal(await page.locator("#brief-import").isVisible(), false);

    await open("/projects");
    const projects = page.locator("#project-grid .project-card");
    assert.equal(await projects.count(), 22);
    await page.locator("#project-search").fill("skillguard");
    assert.equal(await projects.count(), 1);
    assert.match(await projects.first().textContent(), /SkillGuard/);
    const profile = projects.first().locator('a[data-project-profile="skillguard"]');
    assert.equal(await profile.getAttribute("href"),"/projects/skillguard");
    await profile.click();
    await page.waitForURL(origin+"/projects/skillguard");
    assert.match(await page.locator("h1").textContent(),/SkillGuard/);
    assert.equal(await page.locator('link[rel="canonical"]').getAttribute("href"),"https://veyrost.com/projects/skillguard");
    assert.ok(await page.getByRole("link",{name:"Projects",exact:true}).isVisible());
    await page.getByRole("link",{name:"Projects",exact:true}).click();
    await page.waitForURL(origin+"/projects");
    await page.locator("#project-search").waitFor();
    assert.equal(await page.locator("#project-grid a[data-project-profile]").count(),5);

    await page.locator("#project-search").fill("veyrost-missing-project-sample");
    assert.equal(await projects.count(), 0);


    // Local reset must affect exactly display settings, never synthetic session or project fixtures.
    await open("/privacy#privacy-rights-"+htmlLang);
    const resetDisplay=page.locator('[data-reset-display="'+htmlLang+'"]');
    await resetDisplay.waitFor();
    await page.evaluate(()=>{localStorage.setItem("veyrost-platform:theme","light");localStorage.setItem("veyrost-platform:text","large");localStorage.setItem("privacy-fixture-session","keep");localStorage.setItem("privacy-fixture-project","keep");sessionStorage.setItem("privacy-fixture-tab","keep");});
    await page.evaluate(()=>localStorage.setItem("veyrost-platform:shortcuts",'["help"]'));
    await page.locator('[data-clear-shortcuts="'+htmlLang+'"]').click();
    assert.deepEqual(await page.evaluate(()=>[localStorage.getItem("veyrost-platform:shortcuts"),localStorage.getItem("veyrost-platform:theme"),localStorage.getItem("privacy-fixture-session")]),[null,"light","keep"]);
    await page.evaluate(()=>localStorage.setItem("veyrost-setting:reduced-motion","true"));
    await page.locator('[data-reset-motion="'+htmlLang+'"]').click();assert.equal(await page.evaluate(()=>localStorage.getItem("veyrost-setting:reduced-motion")),null);
    assert.equal(await page.evaluate(()=>localStorage.getItem("veyrost-platform:theme")),"light");
    await resetDisplay.click();
    assert.deepEqual(await page.evaluate(()=>[localStorage.getItem("veyrost-platform:theme"),localStorage.getItem("veyrost-platform:text"),localStorage.getItem("privacy-fixture-session"),localStorage.getItem("privacy-fixture-project"),sessionStorage.getItem("privacy-fixture-tab")]),[null,null,"keep","keep","keep"]);
    assert.ok((await page.locator('#privacy-controls-'+htmlLang).locator('..').locator('.privacy-status').textContent()).trim());
    await page.locator('a[href="#privacy-rights-'+htmlLang+'"]').click();
    assert.equal(new URL(page.url()).hash,"#privacy-rights-"+htmlLang);
    console.log("PASS localized privacy navigation and isolated display reset:",width,htmlLang);
    await open("/contact");
    assert.equal(await page.locator("#support-email-channel a[href^=mailto]").textContent(), "prafessorittiloot@gmail.com");
    assert.deepEqual(errors, [], "Customer pages must load all first-party resources without runtime errors");
    console.log("PASS landing, navigation, brief handoff, order intake, project filtering and contact:", width, htmlLang);
    await context.close();
  }
  // Regression: localized native selects must not expand their grid tracks at tablet widths or larger text.
  const displayContext=await browser.newContext({viewport:{width:600,height:850},reducedMotion:"reduce"});
  try {
    await displayContext.route("**/*",route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    const displayPage=await displayContext.newPage();
    for(const family of ["help","brief","status"]) {
      for(const suffix of ["","-ru","-tg"]) {
        const path="/"+family+suffix;
        assert.equal((await displayPage.goto(origin+path)).status(),200);
        const panel=displayPage.locator("[data-public-display]");
        const size=panel.locator("[data-display-size]");
        for(const width of [320,600,760]) {
          await displayPage.setViewportSize({width,height:850});
          for(const mode of ["normal","large"]) {
            await size.selectOption(mode);
            assert.equal(await displayPage.locator("html").getAttribute("data-platform-text"),mode);
            const layout=await panel.evaluate(el=>{
              const outer=el.getBoundingClientRect();
              const invalid=[...el.querySelectorAll("select,button")].filter(control=>{
                const r=control.getBoundingClientRect(),parent=control.parentElement.getBoundingClientRect();
                return r.width<=0||r.height<44||r.left<outer.left-1||r.right>outer.right+1||r.left<parent.left-1||r.right>parent.right+1;
              }).map(control=>control.outerHTML.slice(0,100));
              return {invalid,overflow:document.documentElement.scrollWidth>innerWidth+1,count:el.querySelectorAll("select,button").length};
            });
            assert.equal(layout.count,4,path+" display controls");
            assert.deepEqual(layout.invalid,[],path+" "+width+" "+mode+" control containment");
            assert.equal(layout.overflow,false,path+" "+width+" "+mode+" document overflow");
          }
        }
      }
    }
    console.log("PASS localized display-control grid containment: 54 route/viewport/text-size combinations");
  }finally{await displayContext.close()}
  // Explicit locale links must remain stable despite a conflicting browser preference.
  const localeContext=await browser.newContext({viewport:{width:390,height:850},reducedMotion:"reduce"});
  try{
    await localeContext.route("**/*",route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    await localeContext.addInitScript(()=>{try{localStorage.setItem("veyrost-language",document.location.pathname.endsWith("-ru")?"tj":"ru")}catch{}});
    const p=await localeContext.newPage();
    const variants=[["/research","en"],["/research-ru","ru"],["/research-tg","tg"],["/person","en"],["/person-ru","ru"],["/person-tg","tg"],["/request-help","en"],["/request-help-ru","ru"],["/request-help-tg","tg"],["/posts/chain-of-contradiction-prompt-technique-en","en"],["/posts/cepochka-protivorechiy-prompt-tehnika-ru","ru"],["/posts/chain-of-contradiction-prompt-technique-tg","tg"]];
    for(const [path,lang] of variants){const response=await p.goto(origin+path);assert.equal(response.status(),200);assert.equal(new URL(p.url()).pathname,path);assert.equal(await p.locator("html").getAttribute("lang"),lang);assert.equal(await p.locator('link[rel="canonical"]').getAttribute("href"),"https://veyrost.com"+path);}
    await p.goto(origin+"/research-tg");
    await p.evaluate(()=>{localStorage.setItem("veyrost-language","ru");window.dispatchEvent(new StorageEvent("storage",{key:"veyrost-language",storageArea:localStorage}));});
    assert.equal(await p.locator("html").getAttribute("lang"),"tg");assert.equal(new URL(p.url()).pathname,"/research-tg");
    console.log("PASS explicit locale URL authority across 12 localized public documents and cross-tab event");
  }finally{await localeContext.close()}
  // Progressive enhancement is verified against the built artifact with scripting disabled.
  const fallbackContext=await browser.newContext({javaScriptEnabled:false,viewport:{width:320,height:720}});
  try{
    await fallbackContext.route("**/*",route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    const fallback=await fallbackContext.newPage();
    const response=await fallback.goto(origin+"/");
    assert.equal(response.status(),200);
    assert.equal(await fallback.locator("#vp-home-query").isDisabled(),true);
    assert.equal(await fallback.locator("#vp-search-fallback").isVisible(),true);
    assert.equal(await fallback.locator("#vp-app-filter").isVisible(),false);
    assert.equal(await fallback.locator(".vp-apps a:visible").count(),9);
    assert.equal(await fallback.locator('[data-vp-app="studio"]').getAttribute("href"),"https://studio.veyrost.com/");
    await fallback.locator('[data-vp-app="services"]').click();await fallback.waitForURL(origin+"/services");
    assert.equal(await fallback.locator("h1").count(),1);
    console.log("PASS no-JavaScript public catalog and service navigation");
  }finally{await fallbackContext.close()}
} finally {
  await browser?.close();
  server.close();
}
