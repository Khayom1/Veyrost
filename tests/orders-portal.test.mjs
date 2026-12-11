import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const html = readFileSync(resolve(root, "orders.html"), "utf8");
const migration = readFileSync(resolve(root, "supabase/migrations/20261204230000_create_customer_order_portal.sql"), "utf8");
const hardening = readFileSync(resolve(root, "supabase/migrations/20261206041129_customer_portal_server_only_updates.sql"), "utf8");
const moduleSource = html.match(/<script type="module">([\s\S]*?)<\/script>/i)?.[1] || "";

test("order portal module has valid JavaScript module syntax", () => {
  assert.ok(moduleSource.length > 1000, "inline order module should be present");
  const check = spawnSync(process.execPath, ["--check", "--input-type=module"], { input: moduleSource, encoding: "utf8" });
  assert.equal(check.status, 0, check.stderr || check.stdout);
});

test("account-first registration, login and shared confirmation callback are wired", () => {
  const account = readFileSync(resolve(root, "account.html"), "utf8");
  const authClient = readFileSync(resolve(root, "assets/veyrost-auth-client.mjs"), "utf8");
  assert.match(account, /supabase\.auth\.signUp/);
  assert.match(account, /supabase\.auth\.signInWithPassword/);
  assert.match(account, /emailRedirectTo/);
  assert.match(authClient, /detectSessionInUrl:\s*true/);
  assert.match(html, /import \{ supabase \} from "\.\/assets\/veyrost-auth-client\.mjs"/);
});

test("customer request captures required scope, contact, consent and idempotency", () => {
  for (const id of ["service", "project-title", "details", "contact-method", "contact-value", "consent", "deadline", "budget-min", "budget-max"]) {
    assert.match(html, new RegExp('id="' + id + '"'));
  }
  assert.match(html, /minlength="30"/);
  assert.match(html, /maxlength="5000"/);
  assert.match(html, /payload\.privacy_consent_at=new Date\(\)\.toISOString\(\)/);
  assert.match(html, /let lang="en",user=null,lastOrders=\[\],lastEvents=\[\],pendingOrderKey=null/);
  assert.match(html, /pendingOrderKey=crypto\.randomUUID\(\)/);
  assert.match(html, /eq\("idempotency_key",payload\.idempotency_key\)/);
  assert.match(html, /from\("orders"\)\.insert/);
});

test("customer data is protected by RLS and new orders are queued to GPT-01", () => {
  assert.match(migration, /alter table public\.orders enable row level security/);
  assert.match(migration, /alter table public\.order_events enable row level security/);
  assert.match(migration, /orders_read_customer_or_staff/);
  assert.match(migration, /orders_submit_own/);
  assert.match(migration, /order_events_read_related/);
  assert.match(migration, /assigned_agent,created_by,source_system,source_ref,github_repo,idempotency_key,payload/);
  assert.match(migration, /'queued',95,'GPT-01'/);
  assert.match(migration, /'customer_portal'/);
  assert.match(migration, /order:'\|\|new\.id::text/);
});

test("internal queue payload excludes customer contact and project-description PII", () => {
  const start = migration.indexOf("create or replace function veyrost_ops.enqueue_customer_order()");
  const end = migration.indexOf("create or replace function veyrost_ops.record_order_change()", start);
  assert.ok(start >= 0 && end > start);
  const enqueue = migration.slice(start, end);
  assert.match(enqueue, /jsonb_build_object\('order_id',new\.id,'order_number',new\.order_number,'customer_id',new\.customer_id\)/);
  assert.doesNotMatch(enqueue, /new\.(customer_email|contact_value|description|customer_name|budget_min)/);
});

test("customer tracking never exposes internal order references, contact records or staff controls", () => {
  assert.doesNotMatch(moduleSource, /GPT-01|o\.order_number|o\.customer_email|o\.contact_value|data-save|from\("order_staff"\)|from\("orders"\)\.update/);
  assert.match(moduleSource, /eq\("customer_id",owner\)/);
  assert.match(html, /class="customer-updates"/);
  assert.match(html, /class="brief"/);
  assert.match(html, /aria-current="step"/);
  assert.match(moduleSource, /!\$\("#consent"\)\.checked/);
  assert.match(html, /id="mobile-nav"/);
  assert.match(html, /assets\/site-shell\.mjs/);
});
test("production grants and policies enforce server-only official updates and owner-only reads", () => {
  assert.match(hardening, /alter policy "orders_read_customer_or_staff" on public\.orders using \(customer_id=\(select auth\.uid\(\)\)\)/);
  assert.match(hardening, /alter policy "orders_staff_update" on public\.orders using \(false\) with check \(false\)/);
  assert.match(hardening, /revoke all privileges on public\.orders, public\.order_events from public, anon, authenticated/);
  assert.doesNotMatch(hardening, /grant update/i);
  const orderRead = hardening.match(/grant select \(([^)]+)\) on public\.orders to authenticated/)[1];
  for (const forbidden of ["order_number","customer_email","customer_name","contact_value","assigned_agent","work_item_id","customer_message"]) assert.ok(!orderRead.split(",").includes(forbidden));
  assert.match(hardening, /grant insert \(customer_name,preferred_contact,contact_value,/);
});
test("order status transitions and event history are enforced in the database", () => {
  assert.match(migration, /create or replace function veyrost_ops\.record_order_change/);
  assert.match(migration, /invalid_order_status_transition/);
  assert.match(migration, /create trigger record_order_change/);
  assert.match(html, /from\("order_events"\)\.select/);
});

test("My Orders provides status filters, search and a direct account entry", () => {
  for(const id of ["my-orders","order-dashboard","order-counts","order-search","order-filter","order-refresh"]) assert.ok(html.includes('id="'+id+'"'));
  assert.match(moduleSource,/function matchesStatus/);
  assert.match(moduleSource,/orderFilter="all"/);
  assert.match(readFileSync(resolve(root,"account.html"),"utf8"),/href="orders\.html#my-orders"/);
});
test("order spam protection is enforced before insertion", () => {
  const guard=readFileSync(resolve(root,"supabase/migrations/20261206041641_protect_order_submission_from_spam.sql"),"utf8");
  for(const rule of ["pg_try_advisory_xact_lock","v_ten>=3 or v_day>=10","order_duplicate_request","order_already_submitted","order_invalid_input","before insert on public.orders","auth.uid()"]) assert.ok(guard.includes(rule),rule);
  assert.match(guard,/revoke all on function veyrost_ops\.protect_customer_order_submission\(\) from public,anon,authenticated/);
});

test("project intake groups fields in four accessible sections and shows a live review", () => {
  for (const id of ["scope-section","planning-section","contact-section","confirm-section","summary-service","summary-title","summary-budget","summary-date"]) assert.ok(html.includes('id="'+id+'"'), id);
  assert.equal((html.match(/<fieldset class="intake-section/g)||[]).length,4);
  assert.match(html,/aria-describedby="detail-hint detail-count"/);
  assert.match(moduleSource,/function updateIntakeSummary/);
  assert.match(moduleSource,/function localizeIntake/);
  assert.match(moduleSource,/function syncContact/);
  assert.match(moduleSource,/b\.setAttribute\("aria-busy","true"\)/);
  assert.match(moduleSource,/\$\("#order"\)\.addEventListener\("input",updateIntakeSummary\)/);
  assert.doesNotMatch(moduleSource,/summary-contact|summary-email|summary-phone/);
});

test("additional information uses a separate customer-only submission channel", () => {
  const replies=readFileSync(resolve(root,"supabase/migrations/20261206043047_customer_order_replies.sql"),"utf8");
  assert.match(replies,/alter table public\.order_customer_replies enable row level security/);
  assert.match(replies,/customer_id=\(select auth\.uid\(\)\)/);
  assert.match(replies,/current_status<>'awaiting_customer'/);
  assert.match(replies,/pg_try_advisory_xact_lock/);
  assert.match(replies,/set status='reviewing',customer_message='Additional information received/);
  assert.match(replies,/insert\(order_id,client_key,body\)/);
  assert.doesNotMatch(replies,/grant update.*authenticated/i);
  const safety=readFileSync(resolve(root,"assets/order-submission-safety.mjs"),"utf8");
  assert.match(moduleSource,/sendCustomerReply\(supabase,\{owner,orderId:id,key,body,current\}\)/);
  assert.match(safety,/const payload=\{order_id:orderId,client_key:key,body\}/);
  assert.match(safety,/from\("order_customer_replies"\)\.insert\(payload\)/);
  assert.match(safety,/select\("order_id,client_key,body"\)/);
  assert.match(moduleSource,/o\.status==="awaiting_customer"\?/);
  assert.match(moduleSource,/esc\(readableReply\(x\.body\)\)/);
  assert.match(html,/data-tip="tipScope"/);
  assert.match(html,/data-tip="tipBudget"/);
  assert.match(html,/data-tip="tipContact"/);
  assert.match(html,/data-tip="tipReview"/);
});

test("proactive coachmarks use contextual triggers and dismissible local state",()=>{
 assert.match(html,/\.smart-tip::before/);
 assert.match(moduleSource,/function showSmartTip/);
 assert.match(moduleSource,/function suggestContext/);
 assert.match(moduleSource,/lastOrders\.find\(o=>o\.status==="awaiting_customer"\)/);
 assert.match(moduleSource,/addEventListener\("focusin",fieldContext\)/);
 assert.match(moduleSource,/dismissedTips\.add\(token\)/);
 assert.match(moduleSource,/target\.insertAdjacentElement\("afterend",tip\)/);
 assert.match(moduleSource,/document\.querySelectorAll\("\[data-tip-label\]"\)\.forEach/);
 assert.match(moduleSource,/document\.querySelectorAll\("\[data-tip\]"\)\.forEach/);
 assert.match(moduleSource,/showSmartTip\("replySent"/);
 assert.match(moduleSource,/showSmartTip\("tracking"/);
});

test("one active order, private questionnaires and moderator access are enforced",()=>{
 const migration=readFileSync(resolve(root,"supabase/migrations/20261206052813_single_active_order_and_moderated_questionnaires.sql"),"utf8");
 for(const term of ["orders_one_active_per_customer","order_active_exists","questionnaire_read_own","questionnaire_required","mark_questionnaire_answered","customer_id<>u","moderator_access_required","aal2","security invoker","questionnaire_already_created"])assert.ok(migration.includes(term),term);
 for(const id of ["active-order-lock","service-showcase-cards","community-support"])assert.ok(html.includes('id="'+id+'"'),id);
 assert.match(html,/account\.html\?next=%2Forders\.html%23order-form/);
 assert.match(moduleSource,/function questionnaireMarkup/);
 assert.match(moduleSource,/function syncIntakeAvailability/);
 assert.match(moduleSource,/from\("order_questionnaires"\)\.select/);
 assert.match(moduleSource,/JSON\.stringify\(answers\)/);
 const moderator=readFileSync(resolve(root,"moderator.html"),"utf8");
 assert.match(moderator,/supabase\.rpc\("moderator_order_queue"\)/);
 assert.match(moderator,/supabase\.rpc\("moderator_review_order"/);
});

test("questionnaire uses simple prompts, examples and explicit unknown answers after review",()=>{
 const guard=readFileSync(resolve(root,"supabase/migrations/20261206054546_questionnaire_only_after_review.sql"),"utf8");
 assert.ok(guard.includes("old_status<>'reviewing'"));
 assert.ok(guard.includes("questionnaire_duplicate_questions"));
 assert.match(moduleSource,/function splitQuestion/);
 assert.match(moduleSource,/data-question-unknown/);
 assert.match(moduleSource,/function saveQuestionnaireDraft/);
 assert.match(moduleSource,/class="question-progress"/);
 assert.match(moduleSource,/replyKeys\.delete\(id\)/);
 const moderator=readFileSync(resolve(root,"moderator.html"),"utf8");
 assert.match(moderator,/const questionBank=/);
 assert.match(moderator,/o\.status!=="reviewing"/);
 assert.match(moderator,/verified\.required/);
});

test("completed orders expose the delivered product and source as safe links",()=>{
 const start=moduleSource.indexOf("function deliveryLinks("),end=moduleSource.indexOf("function deliveryMarkup(",start);
 assert.ok(start>=0&&end>start);
 const result=spawnSync(process.execPath,["--input-type=module","-e",moduleSource.slice(start,end)+"\nconsole.log(JSON.stringify(deliveryLinks('Сайт: https://veyrost.is-a.dev/add-cars/ . Код: https://github.com/Khayom1/Veyrost/tree/main/add-cars . Демо: https://veyrost.is-a.dev/add-cars/demo.html. javascript:alert(1) https://user:pass@example.org/')));"],{encoding:"utf8"});
 assert.equal(result.status,0,result.stderr);
 const links=JSON.parse(result.stdout);
 assert.deepEqual(links.map(x=>x.kind),["open","source","demo"]);
 assert.equal(links[0].href,"https://veyrost.is-a.dev/add-cars/");
 assert.match(moduleSource,/if\(o\.status!=="completed"\|\|lastReleases\.some/);
 assert.match(moduleSource,/e\.status_to==="completed"/);
 assert.match(moduleSource,/deliveryMarkup\(o,related\)/);
 assert.match(moduleSource,/rel="noopener noreferrer"/);
});

test("hosted project workflow uses explicit owner approval and public opt-in",()=>{
 const sql=readFileSync(resolve(root,"supabase/migrations/20261206062227_hosted_project_release_workflow.sql"),"utf8");
 for(const x of ["preview_approval_required","published_project_required","project_release_owner_read","preview_outdated","public_consent","350*1024*1024","hosting_project_quota"])assert.ok(sql.includes(x),x);
 assert.match(moduleSource,/customer_project_decision/);
 assert.match(moduleSource,/projectReleaseMarkup\(o\)/);
 assert.match(moduleSource,/data-release-version/);
 const moderator=readFileSync(resolve(root,"moderator.html"),"utf8"),reports=readFileSync(resolve(root,"reports.html"),"utf8");
 assert.match(moderator,/staff_project_release/);
 assert.match(moderator,/hosting_capacity/);
 assert.match(reports,/from\("hosted_project_reports"\)/);
 assert.doesNotMatch(reports,/from\("orders"\)/);
});

test("account data export uses explicit granted columns and includes customer project data",()=>{
 const account=readFileSync(resolve(root,"account.html"),"utf8");
 const start=account.indexOf('action("export-account"'),end=account.indexOf("async function initializeAuth",start);
 assert.ok(start>=0&&end>start);
 const source=readFileSync(resolve(root,"assets/account-export.mjs"),"utf8");
 assert.match(account.slice(start,end),/collectAccountExport\(supabase,\{current,expectedOwner:identity\}\)/);
 assert.doesNotMatch(source,/\.select\("\*"\)/);
 assert.match(source,/orders:\{columns:"id,customer_id,project_title/);
 for(const table of ["order_events","order_customer_replies","order_questionnaires","order_project_releases"])assert.ok(source.includes('table:"'+table+'"'),table);
});
test("order progress is rendered by a real reusable function",()=>{
 assert.match(moduleSource,/function progressMarkup\(o,related,label\)/);
 assert.match(moduleSource,/const progress=progressMarkup\(o,related,label\)/);
});

test("live customer projects require independent hosting attestation and never reuse the portal origin",()=>{
 const sql=readFileSync(resolve(root,"supabase/migrations/20261206072741_isolated_hosting_release_gate.sql"),"utf8");
 for(const marker of ["isolated_hosting_verification_required","hosting_deployments","artifact_sha256","provider_deployment_id","release_version=r.version","interval '24 hours'","revoke all on veyrost_ops.hosting_deployments from public,anon,authenticated"])assert.ok(sql.includes(marker),marker);
 assert.match(moduleSource,/safeHostedUrl\(r\.external_url\)/);
 assert.doesNotMatch(moduleSource,/live=safeProjectPath\(r\.live_path\)/);
 const reports=readFileSync(resolve(root,"reports.html"),"utf8");
 assert.match(reports,/safeHostedUrl\(r\.external_url\)/);
});


test("latest official update is safely visible before opening the order history", async () => {
  const html=readFileSync(new URL("../orders.html",import.meta.url),"utf8");
  assert.match(html,/related\.filter\(e=>e\.event_type!=="submitted"&&e\.message\?\.trim\(\)\)\.reverse\(\)/);
  assert.match(html,/order-latest-update">'\+esc\(updateMessage\(updates\[0\]\)\)/);
  assert.match(html,/class="customer-updates"><summary><strong>'\+esc\(copy\.updates\)\+'<\/strong>'\+latest/);
  assert.match(html,/customer-updates\[open\] \.order-latest-update\{display:none\}/);
});
