import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const migration = readFileSync(resolve(root, "supabase/migrations/20261205010000_harden_customer_order_table_privileges.sql"), "utf8");
const verifier = readFileSync(resolve(root, "supabase/verification/customer_order_privileges.sql"), "utf8");

test("order ACL migration revokes inherited grants before restoring the minimum contract", () => {
  assert.match(migration, /revoke all privileges[\\s\\S]*from anon, authenticated/i);
  assert.match(migration, /grant select on table public\\.order_staff to authenticated/i);
  assert.match(migration, /grant select, insert, update on table public\\.orders to authenticated/i);
  assert.match(migration, /grant select on table public\\.order_events to authenticated/i);
  assert.match(migration, /revoke all privileges[\\s\\S]*from anon/i);
  assert.match(migration, /revoke truncate, trigger, references, maintain[\\s\\S]*from anon, authenticated/i);
});

test("effective-privilege verifier enumerates exactly 48 unique role/table/privilege cases", () => {
  const rows = [...verifier.matchAll(/\\('(anon|authenticated)', '(orders|order_staff|order_events)', '(SELECT|INSERT|UPDATE|DELETE|TRUNCATE|REFERENCES|TRIGGER|MAINTAIN)', (true|false)\\)/g)];
  assert.equal(rows.length, 48);
  const keys = rows.map(([, role, table, privilege]) => [role, table, privilege].join(":"));
  assert.equal(new Set(keys).size, 48);
  assert.match(verifier, /has_table_privilege/i);
  assert.match(verifier, /actual_privilege is distinct from expected_privilege/i);
});

test("verifier is read-only and defines the exact allowed authenticated operations", () => {
  const executableSql = verifier.replace(/^\\s*--.*$/gm, "").trim();
  assert.match(executableSql, /^with expected\\(/i);
  assert.equal((executableSql.match(/;/g) || []).length, 1);
  const allowed = new Set(rowsFor("authenticated", "orders"));
  assert.deepEqual(allowed, new Set(["SELECT", "INSERT", "UPDATE"]));
  assert.deepEqual(new Set(rowsFor("authenticated", "order_staff")), new Set(["SELECT"]));
  assert.deepEqual(new Set(rowsFor("authenticated", "order_events")), new Set(["SELECT"]));
  assert.equal(rowsFor("anon", "orders").length, 0);
  assert.equal(rowsFor("anon", "order_staff").length, 0);
  assert.equal(rowsFor("anon", "order_events").length, 0);
});

function rowsFor(role, table) {
  return [...verifier.matchAll(new RegExp("\\\\('" + role + "', '" + table + "', '(SELECT|INSERT|UPDATE|DELETE|TRUNCATE|REFERENCES|TRIGGER|MAINTAIN)', (true|false)\\\\)", "g"))]
    .filter(([, , expected]) => expected === "true")
    .map(([, privilege]) => privilege);
}
