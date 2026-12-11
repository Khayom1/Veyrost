import { readBoundedRequestBody } from "./request-body.ts";

Deno.test("bounded body reader joins chunks within the configured byte limit", async () => {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('{"action":'));
      controller.enqueue(new TextEncoder().encode('"health"}'));
      controller.close();
    },
  });
  const result = await readBoundedRequestBody(new Request("https://edge.test", { method: "POST", body }), 32);
  if (!result.ok || result.text !== '{"action":"health"}') throw new Error("chunked body was not read correctly");
});

Deno.test("bounded body reader rejects an oversized declared length before consuming the stream", async () => {
  let consumed = false;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      consumed = true;
      controller.enqueue(new TextEncoder().encode("{}"));
      controller.close();
    },
  });
  const request = new Request("https://edge.test", {
    method: "POST",
    headers: { "content-length": "4096" },
    body,
  });
  const result = await readBoundedRequestBody(request, 16);
  if (result.ok || result.reason !== "too_large") throw new Error("declared oversized body was accepted");
  if (consumed) throw new Error("body stream was consumed despite oversized Content-Length");
});

Deno.test("bounded body reader cancels a chunked stream as soon as actual bytes exceed the limit", async () => {
  let cancelled = false;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array(8));
      controller.enqueue(new Uint8Array(8));
    },
    cancel() {
      cancelled = true;
    },
  });
  const result = await readBoundedRequestBody(new Request("https://edge.test", { method: "POST", body }), 10);
  if (result.ok || result.reason !== "too_large") throw new Error("oversized streamed body was accepted");
  if (!cancelled) throw new Error("oversized stream was not cancelled");
});

Deno.test("bounded body reader rejects invalid UTF-8 rather than silently replacing bytes", async () => {
  const body = new Uint8Array([0xc3, 0x28]);
  const result = await readBoundedRequestBody(new Request("https://edge.test", { method: "POST", body }), 8);
  if (result.ok || result.reason !== "invalid_body") throw new Error("invalid UTF-8 body was accepted");
});

Deno.test("bounded body reader accepts an empty body", async () => {
  const result = await readBoundedRequestBody(new Request("https://edge.test", { method: "POST" }), 8);
  if (!result.ok || result.text !== "") throw new Error("empty body result is incorrect");
});

Deno.test("body admission rejects malformed and inconsistent lengths", async () => {
  for (const declared of ["1", "3", "2.0", "2, 2"]) {
    const request = new Request("https://edge.test", {
      method: "POST", headers: { "content-length": declared }, body: "{}",
    });
    const result = await readBoundedRequestBody(request, 8);
    if (result.ok || result.reason !== "invalid_body") throw new Error("invalid length accepted");
  }
  const result = await readBoundedRequestBody(new Request("https://edge.test", {
    method: "POST", headers: { "content-length": "2" }, body: "{}",
  }), 8);
  if (!result.ok || result.text !== "{}") throw new Error("valid length rejected");
});

Deno.test("body admission stops waiting at its deadline even when cleanup is pending", async () => {
  let cancelled = false;
  const body = new ReadableStream<Uint8Array>({
    cancel() { cancelled = true; return new Promise<void>(() => {}); },
  });
  const result = await readBoundedRequestBody(new Request("https://edge.test", { method: "POST", body }), 8, 15);
  if (result.ok || result.reason !== "invalid_body" || !cancelled || body.locked) {
    throw new Error("deadline did not cleanly terminate admission");
  }
});

Deno.test("body admission rejects a cancelled request and preserves valid split UTF-8", async () => {
  const abort = new AbortController();
  abort.abort();
  const rejected = await readBoundedRequestBody(new Request("https://edge.test", {
    method: "POST", body: "{}", signal: abort.signal,
  }), 8);
  if (rejected.ok) throw new Error("cancelled request accepted");
  const bytes = new TextEncoder().encode("тоҷикӣ");
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const byte of bytes) controller.enqueue(Uint8Array.of(byte));
      controller.close();
    },
  });
  const result = await readBoundedRequestBody(new Request("https://edge.test", { method: "POST", body }), 32);
  if (!result.ok || result.text !== "тоҷикӣ") throw new Error("split UTF-8 was corrupted");
});
