import test from 'node:test';
import assert from 'node:assert/strict';
import { readProtectedHtml, PROTECTED_HTML_MAX_BYTES } from '../hosting/portal-protected-body.mjs';
const encoder = new TextEncoder();
const stream = chunks => new Response(new ReadableStream({ start(c) { for (const chunk of chunks) c.enqueue(chunk); c.close(); } }));
test('protected HTML preserves split UTF-8 and accepts the exact byte limit', async () => {
  const bytes = encoder.encode('<p>Салом</p>');
  assert.equal(await readProtectedHtml(stream([bytes.slice(0, 4), bytes.slice(4)])), '<p>Салом</p>');
  assert.equal((await readProtectedHtml(new Response('a'.repeat(PROTECTED_HTML_MAX_BYTES)))).length, PROTECTED_HTML_MAX_BYTES);
});
test('protected HTML rejects excessive bytes, invalid UTF-8 and empty documents', async () => {
  await assert.rejects(readProtectedHtml(stream([new Uint8Array(PROTECTED_HTML_MAX_BYTES), new Uint8Array(1)])));
  await assert.rejects(readProtectedHtml(stream([new Uint8Array([0xc3, 0x28])])));
  await assert.rejects(readProtectedHtml(new Response('')));
  await assert.rejects(readProtectedHtml(new Response(null)));
});
test('protected HTML times out and does not await stalled cancellation', async () => {
  let cancelled = 0;
  const body = new ReadableStream({ cancel() { cancelled++; return new Promise(() => {}); } });
  await assert.rejects(readProtectedHtml(new Response(body), undefined, { deadlineMs: 20 }), /unavailable/);
  assert.equal(cancelled, 1);
  assert.equal(body.locked, false);
});
test('protected HTML checks cancellation before reading and during a pending read', async () => {
  for (const early of [true, false]) {
    const controller = new AbortController();
    let cancelled = 0;
    const body = new ReadableStream({ cancel() { cancelled++; } });
    if (early) controller.abort();
    const pending = readProtectedHtml(new Response(body), controller.signal);
    if (!early) controller.abort();
    await assert.rejects(pending, /unavailable/);
    assert.equal(cancelled, 1);
    assert.equal(body.locked, false);
  }
});
test('immediately ready empty chunks cannot starve the deadline', async () => {
  let cancelled = 0;
  const body = new ReadableStream({ pull(c) { c.enqueue(new Uint8Array(0)); }, cancel() { cancelled++; } });
  await assert.rejects(readProtectedHtml(new Response(body), undefined, { deadlineMs: 20 }), /unavailable/);
  assert.equal(cancelled, 1);
});
