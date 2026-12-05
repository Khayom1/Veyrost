import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const migration = readFileSync(resolve(root, "supabase/migrations/20261205085223_harden_customer_order_table_privileges.sql"), "utf8");
const verifier = readFileSync(resolve(root, "supabase/verification/customer_order_privileges.sql"), "utf8");

test("production ACL migration applies the least-privilege order portal contract", () => {
  assert.match(migration, /revoke all privileges[\s\S]*from anon, authenticated/i);
  assert.match(migration, /grant select, insert, update on table public\.orders to authenticated/i);
  assert.match(migration, /grant select on table public\.order_staff to authenticated/i);
  assert.match(migration, /grant select on table public\.order_events to authenticated/i);
  assert.match(migration, /alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated/i);
});

test("high-impact table privileges are not restored", () => {
  assert.doesNotMatch(migration, /grant[^;]*(truncate|trigger|references|maintain)/i);
  assert.match(migration, /revoke all privileges[\s\S]*from anon, authenticated/i);
});

test("effective privilege verifier enumerates 48 unique role/table/privilege contracts", () => {
  const rows = [...verifier.matchAll(/\('(anon|authenticated)', '(orders|order_staff|order_events)', '(SELECT|INSERT|UPDATE|DELETE|TRUNCATE|REFERENCES|TRIGGER|MAINTAIN)', (true|false)\)/g)];
  assert.equal(rows.length, 48);
  assert.equal(new Set(rows.map(([, role, table, privilege]) => [role, table, privilege].join(":"))).size, 48);
  assert.match(verifier, /has_table_privilege/i);
  assert.match(verifier, /actual_privilege is distinct from expected_privilege/i);
  const executable = verifier.replace(/^\s*--.*$/gm, "").trim();
  assert.match(executable, /^with expected\(/i);
  assert.equal((executable.match(/;/g) || []).length, 1);
});

test("expected authenticated operations remain narrowly scoped", () => {
  const allowed = (table) => [...verifier.matchAll(new RegExp("\\('authenticated', '" + table + "', '(SELECT|INSERT|UPDATE|DELETE|TRUNCATE|REFERENCES|TRIGGER|MAINTAIN)', true\\)", "g"))].map(([, , , privilege]) => privilege);
  assert.deepEqual(new Set(allowed("orders")), new Set(["SELECT", "INSERT", "UPDATE"]));
  assert.deepEqual(new Set(allowed("order_staff")), new Set(["SELECT"]));
  assert.deepEqual(new Set(allowed("order_events")), new Set(["SELECT"]));
});
