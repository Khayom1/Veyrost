import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { posix, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const root = "supabase/functions/";
const slugs = ["veyrost-auth", "veyrost-proxy"];
const digest = bytes => createHash("sha256").update(bytes).digest("hex");
const maxExport = 8 * 1024 * 1024;

function expectedFiles(ref, slug, blob) {
  const files = new Map();
  const visit = relative => {
    if (files.has(relative)) return;
    if (files.size >= 64 || !relative.startsWith(root) ||
        ![root + slug + "/", root + "_shared/"].some(prefix => relative.startsWith(prefix))) {
      throw Error("Unreviewed runtime dependency");
    }
    const bytes = blob(ref, relative);
    files.set(relative, digest(bytes));
    // The Edge entrypoints and their imports use static statements at line start.
    // Reject dynamic imports rather than omit them from a release inventory.
    const code = bytes.toString("utf8");
    if (/\bimport\s*\(/.test(code)) throw Error("Runtime dependency requires explicit review");
    const imports = /^\s*(?:import|export)\s+(?:[^"';]*?\s+from\s+)?["']([^"'\n]+)["']/gm;
    for (const [,specifier] of code.matchAll(imports)) {
      if (specifier === "jsr:@supabase/functions-js/edge-runtime.d.ts") continue; // runtime type declarations
      if (!specifier.startsWith("./") && !specifier.startsWith("../")) throw Error("Unreviewed external runtime dependency");
      visit(posix.normalize(posix.join(posix.dirname(relative), specifier)));
    }
  };
  visit(root + slug + "/index.ts");
  return files;
}

function sourcePath(slug, raw) {
  if (typeof raw !== "string" || raw.length > 512 || !/^[a-z0-9_./-]+$/i.test(raw) ||
      raw.split("/").some(part => !part || part === "." || part === "..")) throw Error("Invalid exported module path");
  if (raw.startsWith(root)) return raw;
  if (raw.startsWith(slug + "/") || raw.startsWith("_shared/")) return root + raw;
  const exported = raw.match(/^user_fn_[^/]+\/(source|_shared)\/(.+)$/);
  if (exported) return root + (exported[1] === "source" ? slug : "_shared") + "/" + exported[2];
  throw Error("Unrecognized export layout");
}

/** Compares authenticated source exports with Git blobs; never prints source or credentials. */
export function compareEdgeExport(snapshot, ref, blob = readGitBlob) {
  if (!/^[0-9a-f]{40}$/.test(ref)) throw Error("Use the full reviewed Git commit SHA");
  if (!Array.isArray(snapshot) || snapshot.length !== slugs.length ||
      new Set(snapshot.map(entry => entry?.slug)).size !== slugs.length) throw Error("Two distinct function exports required");
  const config = blob(ref, "supabase/config.toml").toString("utf8");
  const functions = slugs.map(slug => {
    const live = snapshot.find(entry => entry?.slug === slug);
    if (!live || !Number.isSafeInteger(live.version) || live.version < 1 ||
        typeof live.verify_jwt !== "boolean" || typeof live.import_map !== "boolean" ||
        !Array.isArray(live.files) || !live.files.length || live.files.length > 64) throw Error("Incomplete deployed metadata");
    const declared = config.match(new RegExp("^\\[functions\\." + slug + "\\]\\s*\\nverify_jwt\\s*=\\s*(true|false)\\s*$", "m"))?.[1];
    if (declared === undefined) throw Error("Reviewed JWT policy missing");
    const expected = expectedFiles(ref, slug, blob);
    const observed = new Map();
    for (const file of live.files) {
      const path = sourcePath(slug, file.name);
      if (typeof file.content !== "string" || Buffer.byteLength(file.content) > maxExport || observed.has(path)) throw Error("Invalid exported module");
      observed.set(path, digest(Buffer.from(file.content, "utf8")));
    }
    const missing = [...expected.keys()].filter(path => !observed.has(path)).sort();
    const changed = [...expected.keys()].filter(path => observed.has(path) && expected.get(path) !== observed.get(path)).sort();
    const extra = [...observed.keys()].filter(path => !expected.has(path)).sort();
    const jwtMatches = live.verify_jwt === (declared === "true");
    return { slug, version: live.version, jwtMatches, importMapAbsent: !live.import_map, expectedFiles: expected.size, missing, changed, extra,
      ok: jwtMatches && !live.import_map && !missing.length && !changed.length && !extra.length };
  });
  return { commit: ref, ok: functions.every(f => f.ok), functions };
}
function readGitBlob(ref, name) {
  return execFileSync("git", ["cat-file", "blob", ref + ":" + name], { maxBuffer: maxExport, stdio: ["ignore", "pipe", "ignore"] });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const [ref, file, ...extra] = process.argv.slice(2);
    if (extra.length || !file || statSync(file).size > maxExport) throw Error("Supply a reviewed commit and private Edge export JSON");
    const result = compareEdgeExport(JSON.parse(readFileSync(file, "utf8")), ref);
    console.log(JSON.stringify(result, null, 2));
    if (!result.ok) process.exitCode = 1;
  } catch {
    console.error("Edge parity failed: missing or invalid reviewed Git data or hosted source export.");
    process.exitCode = 2;
  }
}
