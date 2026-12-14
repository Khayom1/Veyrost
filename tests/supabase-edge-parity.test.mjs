import assert from "node:assert/strict";
import test from "node:test";
import { compareEdgeExport } from "../scripts/supabase-edge-parity.mjs";

const sha = "1".repeat(40);
const src = "supabase/functions/";
const shared = "export const cap = 16;";
const modules = new Map([
  ["supabase/config.toml", "[functions.veyrost-auth]\nverify_jwt = false\n\n[functions.veyrost-proxy]\nverify_jwt = true\n"],
  [src + "veyrost-auth/index.ts", 'import "../_shared/limit.ts";\n'],
  [src + "veyrost-proxy/index.ts", 'import "../_shared/limit.ts";\n'],
  [src + "_shared/limit.ts", shared]
]);
const blob = (_, path) => Buffer.from(modules.get(path));
const fixture = () => ["veyrost-auth", "veyrost-proxy"].map((slug, i) => ({
  slug, version: 4, verify_jwt: i === 1, import_map: false,
  files: [
    { name: "user_fn_fixture/source/index.ts", content: modules.get(src + slug + "/index.ts") },
    { name: "user_fn_fixture/_shared/limit.ts", content: shared }
  ]
}));
test("compares each function and its shared imports using exact Git bytes", () => {
  const report = compareEdgeExport(fixture(), sha, blob);
  assert.equal(report.ok, true);
  assert.deepEqual(report.functions.map(f => f.expectedFiles), [2,2]);
});
test("flags content drift independently in either function, plus extra and missing modules", () => {
  const value = fixture();
  value[0].files[1].content += "\n";
  value[1].files.splice(1, 1, { name: "veyrost-proxy/unused.ts", content: "" });
  const result = compareEdgeExport(value, sha, blob);
  assert.equal(result.ok, false);
  assert.deepEqual(result.functions[0].changed, [src + "_shared/limit.ts"]);
  assert.deepEqual(result.functions[1].missing, [src + "_shared/limit.ts"]);
  assert.deepEqual(result.functions[1].extra, [src + "veyrost-proxy/unused.ts"]);
});
test("flags runtime JWT and import-map metadata independently from exact source", () => {
  const value = fixture();
  value[0].import_map = true;
  value[1].verify_jwt = false;
  const result = compareEdgeExport(value, sha, blob);
  assert.equal(result.ok, false);
  assert.equal(result.functions[0].jwtMatches, true);
  assert.equal(result.functions[0].importMapAbsent, false);
  assert.equal(result.functions[1].jwtMatches, false);
});
test("requires a full approved SHA, distinct exports and unambiguous paths", () => {
  assert.throws(() => compareEdgeExport(fixture(), "main", blob));
  const value = fixture();
  assert.throws(() => compareEdgeExport([value[0],value[0]], sha, blob));
  value[0].files[1].name = "user_fn_fixture/_shared/../index.ts";
  assert.throws(() => compareEdgeExport(value, sha, blob));
  value[0].files[1].name = "veyrost-auth/index.ts";
  assert.throws(() => compareEdgeExport(value, sha, blob));
});
