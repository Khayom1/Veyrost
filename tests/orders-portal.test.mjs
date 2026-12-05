import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const html = readFileSync(resolve(root, "orders.html"), "utf8");
const migration = readFileSync(resolve(root, "supabase/migrations/20261204230000_create_customer_order_portal.sql"), "utf8");
const authPage = readFileSync(resolve(root, "account.html"), "utf8");
const authModule = readFileSync(resolve(root, "assets/veyrost-auth.mjs"), "utf8");
const orderModule = html.match(/<script type="module">([\s\S]*?)<\/script>/i)?.[1] || "";

test("order portal inline module has valid JavaScript module syntax", () => {
  assert.ok(orderModule.length > 1000, "order page module should be present");
  const check = spawnSync(process.execPath, ["--check", "--input-type=module"], { input: orderModule, encoding: "utf8" });
  assert.equal(check.status, 0, check.stderr || check.stdout);
});

test("orders use the one shared Supabase session and do not collect credentials a second time", () => {
  assert.match(orderModule, /import \{ supabase \} from "\.\/assets\/veyrost-auth\.mjs"/);
  assert.match(authModule, /storageKey: "veyrost-orders-auth"/);
  assert.match(orderModule, /from\("orders"\)\.insert/);
  assert.doesNotMatch(html, /supabase\.auth\.(?:signUp|signInWithPassword|signInWithOAuth)/);
  assert.doesNotMatch(html, /id="(?:auth-form|auth-submit|google|password|email)"/);
});

test("the central account page provides registration, sign-in, Google OAuth and recovery", () => {
  const module = readFileSync(resolve(root, "assets/veyrost-account.mjs"), "utf8");
  assert.match(module, /supabase\.auth\.signUp/);
  assert.match(module, /supabase\.auth\.signInWithPassword/);
  assert.match(module, /signInWithOAuth\(\{provider:"google"/);
  assert.match(module, /resetPasswordForEmail/);
  assert.match(module, /updateUser\(\{password\}\)/);
  assert.match(authPage, /id="vyr-account-form"/);
  assert.match(authPage, /id="vyr-account-google"/);
});

test("customer request captures required scope, contact, consent and idempotency", () => {
  for (const id of ["service", "project-title", "details", "contact-method", "contact-value", "consent", "deadline", "budget-min", "budget-max"]) {
    assert.match(html, new RegExp('id="' + id + '"'));
  }
  assert.match(html, /minlength="30"/);
  assert.match(html, /maxlength="5000"/);
  assert.match(orderModule, /privacy_consent_at:new Date\(\)\.toISOString\(\)/);
  assert.match(orderModule, /pendingOrderKey=crypto\.randomUUID\(\)/);
  assert.match(orderModule, /eq\("idempotency_key",pendingOrderKey\)/);
  assert.match(orderModule, /from\("orders"\)\.insert/);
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

test("staff order review exposes the customer brief, contact details and safe status transitions", () => {
  assert.match(orderModule, /customer_email,preferred_contact,contact_value,project_title,description/);
  assert.match(orderModule, /class="staffcontact"/);
  assert.match(orderModule, /class="brief"/);
  assert.match(orderModule, /\[o\.status,\.\.\.allowed\]/);
  assert.match(orderModule, /from\("order_staff"\)/);
  assert.match(orderModule, /from\("orders"\)\.update\(\{status:next,customer_message:note\}\)/);
});

test("customers can see an ordered visual progress track and refreshed status history", () => {
  assert.match(orderModule, /const stages=\["submitted","reviewing","accepted","in_progress","completed"\]/);
  assert.match(orderModule, /class="order-progress"/);
  assert.match(orderModule, /from\("order_events"\)\.select/);
  assert.match(orderModule, /window\.setInterval\(\(\)=>\{if\(user&&document\.visibilityState==="visible"\)load\(\);\},30000\)/);
});

test("order form labels, service choices and automatic status messages are localized",()=>{
  assert.match(html,/data-i="website"/);
  assert.match(html,/data-i="web_app"/);
  assert.match(html,/data-i="telegram_bot"/);
  assert.match(html,/data-i="email"/);
  assert.match(html,/data-i="phone"/);
  assert.match(orderModule,/function localizeAutomaticMessage/);
  assert.match(orderModule,/automaticEventMessages/);
  assert.match(orderModule,/lex\[lang\]\.orderStatus/);
  assert.match(orderModule,/lex\[lang\]\.customerMessagePlaceholder/);
  assert.match(orderModule,/lex\[lang\]\.deadline/);
  assert.match(orderModule,/const placeholders=lang==="ru"/);
  assert.match(orderModule,/setLang\(lang\);/);
  assert.doesNotMatch(orderModule,/(?<!\$)\$\([^;\\n]*?\)\.forEach/);
});

test("order status transitions and event history are enforced by database triggers", () => {
  assert.match(migration, /create or replace function veyrost_ops\.record_order_change/);
  assert.match(migration, /invalid_order_status_transition/);
  assert.match(migration, /create trigger record_order_change/);
});
