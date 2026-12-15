import test from "node:test";
import assert from "node:assert/strict";
import worker from "../hosting/portal-worker.mjs";

const sample = "Тоҷикӣ — Русский — English";
const env = { ASSETS: { async fetch() { return new Response(sample, { headers: { "Content-Type": "text/plain" } }); } } };

test("public press kit uses UTF-8 for multilingual GET and HEAD", async () => {
  for (const method of ["GET", "HEAD"]) {
    const response = await worker.fetch(new Request("https://veyrost.com/press-kit.md", { method }), env);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("Content-Type"), "text/plain; charset=utf-8");
    assert.equal(response.headers.get("X-Content-Type-Options"), "nosniff");
    assert.equal(await response.text(), method === "GET" ? sample : "");
  }
});

test("trusted plain-text assets declare UTF-8 and preserve multilingual GET and HEAD", async () => {
  for (const method of ["GET", "HEAD"]) {
    const response = await worker.fetch(new Request("https://veyrost.com/llms.txt", { method }), env);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("Content-Type"), "text/plain; charset=utf-8");
    assert.equal(await response.text(), method === "GET" ? sample : "");
  }
});

test("press-kit charset fix preserves preview noindex", async () => {
  const response = await worker.fetch(new Request("https://preview.example.com/press-kit.md"), env);
  assert.equal(response.headers.get("X-Robots-Tag"), "noindex, nofollow");
});

// Press resources must agree with the public product-first direction.
test("press page and all three press-kit editions disclose the current order pause", async()=>{
  const {readFile}=await import("node:fs/promises");
  const read=p=>readFile(new URL("../"+p,import.meta.url),"utf8");
  const page=await read("press.html"),kit=await read("press-kit.md");
  for(const text of [page,kit]){
    assert.match(text,/new orders are paused/);
    assert.doesNotMatch(text,/Accepted development work is (?:currently )?free/);
  }
  assert.match(kit,/қабули фармоишҳои нав қатъ аст/);
  assert.match(kit,/приём новых заказов приостановлен/);
});
