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

test("public table defaults deny anon and authenticated for supabase_admin-created tables", () => {
  assert.match(
    migration,
    /alter default privileges for role supabase_admin in schema public\s+revoke all privileges on tables from anon, authenticated/i,
  );
});

test("default-ACL migration is narrowly scoped and does not alter managed schemas or other object types", () => {
  const executableSql = migration.replace(/^\s*--.*$/gm, "").trim();
  assert.equal((executableSql.match(/;/g) || []).length, 2);
  assert.equal((executableSql.match(/alter default privileges/gi) || []).length, 2);
  assert.doesNotMatch(executableSql, /global|on sequences|on functions|schema (?:storage|graphql)/i);
});
