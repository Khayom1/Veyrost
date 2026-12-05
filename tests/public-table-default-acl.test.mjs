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

test("public table defaults deny anon and authenticated for postgres-created tables", () => {
  assert.match(
    migration,
    /alter default privileges for role postgres in schema public\s+revoke all privileges on tables from anon, authenticated/i,
  );
});

test("migration does not attempt to change supabase_admin defaults without role membership", () => {
  assert.doesNotMatch(migration, /alter default privileges for role supabase_admin/i);
});

test("default-ACL migration is narrowly scoped to one public TABLE default ACL", () => {
  const executableSql = migration.replace(/^\s*--.*$/gm, "").trim();
  assert.equal((executableSql.match(/;/g) || []).length, 1);
  assert.equal((executableSql.match(/alter default privileges/gi) || []).length, 1);
  assert.doesNotMatch(executableSql, /global|on sequences|on functions|schema (?:storage|graphql)/i);
});
