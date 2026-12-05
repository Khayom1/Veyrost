import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const migration = readFileSync(resolve(root, "supabase/migrations/20261205134703_revoke_public_sequence_function_defaults.sql"), "utf8");
const verifier = readFileSync(resolve(root, "supabase/verification/public_default_object_privileges.sql"), "utf8");
const executableMigration = migration.replace(/^\\s*--.*$/gm, "");

test("postgres public sequence defaults are revoked for API roles", () => {
  assert.match(executableMigration, /alter default privileges for role postgres in schema public[\\s\\S]*revoke all on sequences from anon, authenticated/i);
});

test("postgres global PUBLIC and public-schema function EXECUTE defaults are revoked", () => {
  assert.match(executableMigration, /alter default privileges for role postgres\\s+revoke execute on functions from public/i);
  assert.match(executableMigration, /alter default privileges for role postgres in schema public[\\s\\S]*revoke execute on functions from anon, authenticated/i);
});

test("default ACL migration does not alter existing objects or managed creator roles", () => {
  assert.doesNotMatch(executableMigration, /grant\\s/i);
  assert.doesNotMatch(executableMigration, /revoke[\\s\\S]*on (all )?tables/i);
  assert.doesNotMatch(executableMigration, /supabase_admin|storage|graphql|veyrost_ops/i);
});

test("read-only verifier detects schema API grants and implicit or explicit global PUBLIC function EXECUTE", () => {
  assert.match(verifier, /d\\.defaclrole = 'postgres'::regrole/i);
  assert.match(verifier, /n\\.nspname = 'public'/i);
  assert.match(verifier, /d\\.defaclobjtype in \\('S', 'f'\\)/i);
  assert.match(verifier, /to_regrole\\('anon'\\)/i);
  assert.match(verifier, /to_regrole\\('authenticated'\\)/i);
  assert.match(verifier, /d\\.defaclnamespace = 0/i);
  assert.match(verifier, /acl\\.grantee = 0/i);
  assert.match(verifier, /acldefault\\('f', creator\\.role_oid\\)/i);
  assert.match(verifier, /global_public_function_defaults/i);
  assert.match(verifier, /union all/i);
  assert.match(verifier, /aclexplode\\(/i);
  assert.match(verifier, /expected output: zero rows/i);
});
