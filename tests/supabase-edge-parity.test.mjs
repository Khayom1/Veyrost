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
  entrypoint_path: "file:///tmp/user_fn_fixture/source/index.ts",
  files: [
    { name: "user_fn_fixture/source/index.ts", content: modules.get(src + slug + "/index.ts") },
    { name: "user_fn_fixture/_shared/limit.ts", content: shared }
  ]
}));
test("compares each function and its shared imports using exact Git bytes", () => {
  const report = compareEdgeExport(fixture(), sha, blob);
  assert.equal(report.ok, true);
  assert.deepEqual(report.functions.map(f => f.expectedFiles), [2,2]);
  assert.deepEqual(report.functions.map(f => f.entrypointMatches), [true,true]);
});
test("accepts the authenticated file URL and absolute Supabase entrypoint layouts", () => {
  for (const prefix of ["file:///tmp/", "file:///", "/tmp/"]) {
    const value = fixture();
    for (const live of value) live.entrypoint_path = prefix + "user_fn_fixture/source/index.ts";
    assert.equal(compareEdgeExport(value, sha, blob).ok, true, prefix);
  }
});
test("rejects a different runtime entrypoint even when every source byte matches", () => {
  for (const index of [0,1]) {
    for (const module of ["source/wrong-entrypoint.ts", "_shared/limit.ts"]) {
      const value = fixture();
      value[index].entrypoint_path = "file:///tmp/user_fn_fixture/" + module;
      const report = compareEdgeExport(value, sha, blob);
      assert.equal(report.ok, false);
      assert.equal(report.functions[index].entrypointMatches, false);
      assert.equal(report.functions[index].ok, false);
      assert.equal(report.functions[1 - index].ok, true);
      for (const field of ["missing", "changed", "extra"]) assert.deepEqual(report.functions[index][field], []);
    }
  }
});
test("requires entrypoint metadata and rejects unrecognized or ambiguous locations", () => {
  const locations = [
    undefined, null, false, 4, "", "user_fn_fixture/source/index.ts",
    "file://localhost/tmp/user_fn_fixture/source/index.ts",
    "file:////tmp/user_fn_fixture/source/index.ts",
    "https://example.test/user_fn_fixture/source/index.ts",
    "file:///unreviewed/user_fn_fixture/source/index.ts",
    "file:///tmp/user_fn_fixture/source/index.ts?alternate=1",
    "file:///tmp/user_fn_fixture/source/index.ts#alternate",
    "file:///tmp/user_fn_fixture/source/%69ndex.ts",
    "file:///tmp/user_fn_fixture/source/%2e%2e/source/index.ts",
    "file:///tmp/user_fn_fixture/source/%252e%252e/source/index.ts",
    "file:///tmp/user_fn_fixture/source%2findex.ts",
    "file:///tmp/user_fn_fixture/source/./index.ts",
    "file:///tmp/user_fn_fixture/source/nested/../index.ts",
    "file:///tmp/user_fn_fixture/source//index.ts",
    "file:///tmp/user_fn_fixture/source\\index.ts",
    "file:///tmp/user_fn_fixture/source/index.ts\n",
    "file:///tmp/user_fn_fixture/source/index.ts\0",
    "file:///tmp/user_fn_fixture/source/" + "a".repeat(512)
  ];
  for (const location of locations) {
    const value = fixture();
    value[0].entrypoint_path = location;
    assert.throws(() => compareEdgeExport(value, sha, blob), undefined, String(location));
  }
});
test("binds wrapped source files to the configured entrypoint bundle", () => {
  const value = fixture();
  value[0].entrypoint_path = "file:///tmp/user_fn_another/source/index.ts";
  assert.throws(() => compareEdgeExport(value, sha, blob), /bundle differ/);
  value[0].entrypoint_path = "file:///tmp/user_fn_fixture/source/index.ts";
  value[0].files[1].name = "user_fn_another/_shared/limit.ts";
  assert.throws(() => compareEdgeExport(value, sha, blob), /bundle differ/);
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
  value[0].files[1].name = "user_fn_fixture/_shared/limit.ts\n";
  assert.throws(() => compareEdgeExport(value, sha, blob));
});
