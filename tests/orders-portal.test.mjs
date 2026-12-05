import test from "node:test";
import assert from "node:assert/strict";
import { getDushanbeDate } from "../assets/order-date.mjs";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const html = readFileSync(resolve(root, "orders.html"), "utf8");
const migration = readFileSync(resolve(root, "supabase/migrations/20261204230000_create_customer_order_portal.sql"), "utf8");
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
  assert.match(html, /privacy_consent_at:new Date\(\)\.toISOString\(\)/);
  assert.match(html, /let lang="en",user=null,staff=false,lastOrders=\[\],lastEvents=\[\],pendingOrderKey=null/);
  assert.match(html, /pendingOrderKey=crypto\.randomUUID\(\)/);
  assert.match(html, /eq\("idempotency_key",pendingOrderKey\)/);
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

test("staff order review exposes customer brief/contact details and safe terminal-state updates", () => {
  assert.match(html, /customer_email,preferred_contact,contact_value,project_title,description/);
  assert.match(html, /class="staffcontact"/);
  assert.match(html, /class="brief"/);
  assert.match(html, /\[o\.status,\.\.\.allowed\]/);
  assert.match(html, /\$\$\("\[data-i\]"\)\.forEach/);
  assert.match(html, /id="mobile-nav"/);
  assert.match(html, /account-summary-panel/);
  assert.doesNotMatch(html, /id="tab-up"/);
  assert.doesNotMatch(html, /id="google"/);
  assert.match(html, /assets\/site-shell\.mjs/);
  assert.match(html, /data-i="navOrders"/);
});

test("order status transitions and event history are enforced in the database", () => {
  assert.match(migration, /create or replace function veyrost_ops\.record_order_change/);
  assert.match(migration, /invalid_order_status_transition/);
  assert.match(migration, /create trigger record_order_change/);
  assert.match(html, /from\("order_events"\)\.select/);
});


test("deadline minimum follows the Tajikistan calendar across the UTC date boundary", () => {
  assert.equal(getDushanbeDate(new Date("2026-12-04T18:59:59.000Z")), "2026-12-04");
  assert.equal(getDushanbeDate(new Date("2026-12-04T19:00:00.000Z")), "2026-12-05");
  assert.equal(getDushanbeDate(new Date("2026-12-05T00:00:00.000Z")), "2026-12-05");
});

test("order portal uses the tested Dushanbe date helper for its deadline minimum", () => {
  assert.match(html, /import \\{ getDushanbeDate \\} from "\\.\\/assets\\/order-date\\.mjs"/);
  assert.match(html, /\\$\\("#deadline"\\)\\.min=getDushanbeDate\\(\\)/);
  assert.doesNotMatch(html, /\\$\\("#deadline"\\)\\.min=new Date\\(\\)\\.toISOString\\(\\)/);
});
