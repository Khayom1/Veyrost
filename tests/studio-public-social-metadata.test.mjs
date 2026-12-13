import test from "node:test";
import assert from "node:assert/strict";
import worker from "../studio/ide-worker.mjs";

const origin = "https://studio.veyrost.com";
const image = "https://veyrost.com/assets/veyrost-logo.png";

test("Studio public overview has canonical, social cards and official icons", async () => {
  const res = await worker.fetch(new Request(origin + "/about"), {});
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("X-Robots-Tag"), "index, follow");
  const html = await res.text();
  const head = html.slice(0, html.indexOf("</head>"));
  assert.ok(head.includes('<link rel="canonical" href="' + origin + '/about">'));
  assert.ok(head.includes('<meta property="og:url" content="' + origin + '/about">'));
  assert.ok(head.includes('<meta property="og:image" content="' + image + '">'));
  assert.ok(head.includes('<meta name="twitter:card" content="summary">'));
  assert.ok(head.includes('<meta name="twitter:image" content="' + image + '">'));
  assert.ok(head.includes('<meta property="og:image:alt" content="VEYROST logo">'));
  for (const icon of ['rel="icon" type="image/svg+xml" sizes="any" href="https://veyrost.com/assets/veyrost-emblem.svg"', 'rel="icon" type="image/png" sizes="256x256" href="https://veyrost.com/assets/veyrost-emblem.png"', 'rel="apple-touch-icon" href="https://veyrost.com/assets/veyrost-emblem.png"']) assert.ok(head.includes(icon), icon);
});

test("Studio HEAD and private workspace indexing policy remain unchanged", async () => {
  const about = await worker.fetch(new Request(origin + "/about", { method: "HEAD" }), {});
  assert.equal(about.status, 200);
  assert.equal(about.headers.get("X-Robots-Tag"), "index, follow");
  assert.equal(await about.text(), "");
  const workspace = await worker.fetch(new Request(origin + "/"), {});
  assert.match(workspace.headers.get("X-Robots-Tag") || "", /noindex/i);
  const html = await workspace.text();
  assert.doesNotMatch(html, /<meta property="og:image"/);
});
