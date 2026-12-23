import test from "node:test";
import assert from "node:assert/strict";
import { corporateContentTypeReason } from "../scripts/corporate-content-media-type.mjs";

const reason = (header, file = "products.html") => corporateContentTypeReason(new Headers({ "content-type": header }).get("content-type"), file);

test("accepts UTF-8 HTML, JavaScript and plain-text corporate responses", () => {
  assert.equal(reason("text/html; charset=utf-8"), null);
  assert.equal(reason('Text/HTML; CHARSET="UTF-8"'), null);
  assert.equal(reason("application/javascript; charset=utf-8", "assets/projects-data.js"), null);
  assert.equal(reason("text/javascript; charset=utf-8", "assets/veyrost-i18n.js"), null);
  assert.equal(reason("text/plain; charset=utf-8", "llms.txt"), null);
});

test("rejects byte-identical multilingual bodies with missing or incompatible charset", async () => {
  for (const [type, file] of [["text/html", "products.html"], ["text/javascript", "assets/veyrost-i18n.js"], ["text/plain", "llms.txt"]]) {
    for (const header of [type, type + "; charset=iso-8859-1", type + '; charset="windows-1251"']) {
      const response = new Response("\u0421\u0430\u043b\u043e\u043c / \u041f\u0440\u0438\u0432\u0435\u0442 / caf\u00e9", { headers: { "content-type": header } });
      assert.deepEqual(new Uint8Array(await response.arrayBuffer()), new TextEncoder().encode("\u0421\u0430\u043b\u043e\u043c / \u041f\u0440\u0438\u0432\u0435\u0442 / caf\u00e9"));
      assert.equal(corporateContentTypeReason(response.headers.get("content-type"), file), "CHARSET_MISMATCH");
    }
  }
});

test("does not mistake quoted parameter contents for a charset declaration", () => {
  assert.equal(reason('text/html; note="literal; charset=utf-8"'), "CHARSET_MISMATCH");
  assert.equal(reason('text/html; note="literal; charset=wrong"; charset=utf-8'), null);
  assert.equal(reason('text/html; note="escaped \\"quote\\"; charset=wrong"; charset="UTF-8"'), null);
});

test("rejects duplicate, malformed and combined media-type declarations", () => {
  for (const header of ["text/html; charset=utf-8; CHARSET=windows-1251", "text/html; charset=utf-8; charset=utf-8", 'text/html; charset="utf-8', "text/html; charset=utf-8, text/html; charset=utf-8", "text/html; charset=utf-8; broken"]) {
    assert.equal(reason(header), "MEDIA_TYPE_MISMATCH", header);
  }
});

test("preserves existing rejection of incorrect media types", () => {
  assert.equal(reason("application/octet-stream; charset=utf-8"), "MEDIA_TYPE_MISMATCH");
  assert.equal(reason("text/html; charset=utf-8", "llms.txt"), "MEDIA_TYPE_MISMATCH");
  assert.equal(corporateContentTypeReason(null, "products.html"), "MEDIA_TYPE_MISMATCH");
});
