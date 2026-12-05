import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const migration = readFileSync(
  resolve(root, "supabase/migrations/20261205020000_revoke_public_table_default_acl.sql"),
  "utf8",
);

test("postgres-created public tables do not inherit anon/authenticated grants", () => {
  assert.match(migration, /alter default privileges for role postgres in schema public\s+revoke all privileges on tables from anon, authenticated/i);
});

test("ordinary migration never alters defaults owned by a role postgres cannot administer", () => {
  assert.doesNotMatch(migration, /alter default privileges for role supabase_admin/i);
});

test("migration changes only one public TABLE default ACL", () => {
  const sql = migration.replace(/^\s*--.*$/gm, "").trim();
  assert.equal((sql.match(/;/g) || []).length, 1);
  assert.equal((sql.match(/alter default privileges/gi) || []).length, 1);
  assert.doesNotMatch(sql, /global|on sequences|on functions|schema (?:storage|graphql)/i);
});
