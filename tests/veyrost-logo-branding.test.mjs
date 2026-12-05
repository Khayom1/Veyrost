import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("one canonical original VEYROST emblem backs every legacy logo alias", async () => {
  const png = await readFile(new URL("../assets/veyrost-emblem.png", import.meta.url));
  assert.equal(png.toString("ascii", 1, 4), "PNG");
  assert.equal(png.readUInt32BE(16), 256);
  assert.equal(png.readUInt32BE(20), 256);

  for (const alias of ["veyrost-emblem.svg", "veyrost-mark.svg", "veyrost-symbol.svg"]) {
    const source = await readFile(new URL("../assets/" + alias, import.meta.url), "utf8");
    assert.match(source, /<image href="veyrost-emblem\.png"/);
  }
});
