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
