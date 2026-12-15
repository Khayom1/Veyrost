#!/usr/bin/env node
import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildOutputs } from "./template.mjs";

const root = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
if (args.length > 1 || (args.length === 1 && args[0] !== "--check")) {
  console.error("Usage: node hosting/devkit-site/build.mjs [--check]");
  process.exitCode = 2;
} else {
  const data = JSON.parse(await readFile(path.join(root, "site-data.json"), "utf8"));
  const outputs = buildOutputs(data);
  const changed = [];
  for (const [relative, content] of Object.entries(outputs)) {
    const destination = path.join(root, "public", relative);
    if (args[0] === "--check") {
      const actual = await readFile(destination, "utf8").catch(error => {
        if (error.code === "ENOENT") return null;
        throw error;
      });
      if (actual !== content) changed.push(relative);
    } else {
      await mkdir(path.dirname(destination), { recursive: true });
      await writeFile(destination, content, "utf8");
    }
  }
  if (changed.length) {
    console.error("Generated hub files need rebuilding: " + changed.join(", "));
    process.exitCode = 1;
  } else {
    console.log(args[0] === "--check"
      ? "All " + Object.keys(outputs).length + " generated hub files match their reviewed source."
      : "Built " + Object.keys(outputs).length + " static hub files.");
  }
}
