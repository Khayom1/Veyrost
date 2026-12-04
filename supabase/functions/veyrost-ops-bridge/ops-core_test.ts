import { createOpsBridgeHandler } from "./ops-core.ts";

const SECRET = "test-secret-that-is-longer-than-32-characters";
const envValues: Record<string, string> = {
  SUPABASE_URL: "https://ops.example.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "service-role-test-only",
  VEYROST_GPT01_STRATEGIC_KEY: SECRET,
  VEYROST_GPT01_ENGINEERING_KEY: "engineering-secret-that-is-longer-than-32-chars",
  VEYROST_GPT01_RELIABILITY_KEY: "reliability-secret-that-is-longer-than-32-chars",
};
const env = { get: (name: string) => envValues[name] };
function request(body: unknown, token = SECRET) {
  return new Request("https://edge.test/veyrost-ops-bridge", {
    method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}
function assert(value: unknown, message: string) { if (!value) throw new Error(message); }

Deno.test("rejects missing, unknown and undersized automation credentials", async () => {
  const handler = createOpsBridgeHandler({ env });
  assert((await handler(request({ action: "read_queue" }, ""))).status === 401, "missing key rejected");
  assert((await handler(request({ action: "read_queue" }, "not-a-real-key"))).status === 401, "unknown key rejected");
  assert((await handler(new Request("https://edge.test", { method: "GET" }))).status === 405, "GET rejected");
});

Deno.test("queue reads are restricted to GPT-01 work and use operations schema headers", async () => {
  let url = "", profile = "", authorization = "";
  const handler = createOpsBridgeHandler({ env, fetchImpl: async (input, init) => {
    url = String(input);
    const headers = new Headers(init?.headers);
    profile = headers.get("accept-profile") || "";
    authorization = headers.get("authorization") || "";
    return Response.json([{ id: "item-1", assigned_agent: "GPT-01" }]);
  }});
  const response = await handler(request({ action: "read_queue" }));
  const data = await response.json();
  assert(response.status === 200 && data.items[0].assigned_agent === "GPT-01", "queue returned");
  assert(url.includes("assigned_agent=eq.GPT-01") && url.includes("limit=50"), "queue scope and limit enforced");
  assert(profile === "veyrost_ops", "operations schema selected explicitly");
  assert(authorization === "Bearer service-role-test-only", "service credential remains server-side");
});

Deno.test("rejects a credential configured for more than one automation", async () => {
  const duplicatedValues: Record<string, string> = {
    ...envValues,
    VEYROST_GPT01_ENGINEERING_KEY: SECRET,
  };
  let databaseCalls = 0;
  const handler = createOpsBridgeHandler({
    env: { get: (name: string) => duplicatedValues[name] },
    fetchImpl: async () => {
      databaseCalls++;
      return Response.json([]);
    },
  });
  const response = await handler(request({ action: "read_queue" }));
  assert(response.status === 401, "ambiguous shared credential is rejected");
  assert(databaseCalls === 0, "ambiguous credential cannot reach the database");
});

Deno.test("each GPT-01 automation key maps to its own immutable automation label", async () => {
  const labels: string[] = [];
  const handler = createOpsBridgeHandler({ env, fetchImpl: async (_input, init) => {
    labels.push(String(JSON.parse(String(init?.body)).automation_label));
    return Response.json([{ id: "run-1" }], { status: 201 });
  }});
  for (const [token, label] of [
    [SECRET, "gpt-01-strategic-product-delivery"],
    [envValues.VEYROST_GPT01_ENGINEERING_KEY, "gpt-01-engineering-delivery"],
    [envValues.VEYROST_GPT01_RELIABILITY_KEY, "gpt-01-reliability-release-engineering"],
  ]) {
    const response = await handler(request({ action: "start_run" }, token));
    assert(response.status === 201, "run created");
  }
  assert(labels.join("|") === "gpt-01-strategic-product-delivery|gpt-01-engineering-delivery|gpt-01-reliability-release-engineering", "labels cannot be caller-forged");
});

Deno.test("run completion delegates run and heartbeat writes to one atomic database operation", async () => {
  const calls: Array<{ url: string; method: string; body: any }> = [];
  const handler = createOpsBridgeHandler({ env, now: () => 1_800_000_000_000, fetchImpl: async (input, init) => {
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    calls.push({ url: String(input), method: String(init?.method), body });
    return Response.json(true);
  }});
  const response = await handler(request({ action: "finish_run", run_id: "123e4567-e89b-42d3-a456-426614174000", status: "succeeded", summary: "done", evidence: { sha: "abc" } }));
  assert(response.status === 200, "run completion succeeds");
  assert(calls.length === 1, "completion uses exactly one database request");
  assert(calls[0].url.endsWith("/rest/v1/rpc/complete_gpt01_run") && calls[0].method === "POST", "completion uses the atomic RPC");
  assert(calls[0].body.p_run_id === "123e4567-e89b-42d3-a456-426614174000", "run id passed to transaction");
  assert(calls[0].body.p_automation_label === "gpt-01-strategic-product-delivery", "automation identity is server-derived");
  assert(calls[0].body.p_status === "succeeded" && calls[0].body.p_summary === "done" && calls[0].body.p_evidence.sha === "abc", "completion metadata passed intact");
});

Deno.test("atomic completion returns conflict when the run is missing or already closed", async () => {
  const handler = createOpsBridgeHandler({ env, fetchImpl: async () => Response.json(false) });
  const response = await handler(request({ action: "finish_run", run_id: "123e4567-e89b-42d3-a456-426614174000", status: "succeeded" }));
  assert(response.status === 409, "missing or previously completed run is a conflict");
});

Deno.test("atomic completion does not report success when the database transaction fails", async () => {
  let calls = 0;
  const handler = createOpsBridgeHandler({ env, fetchImpl: async () => {
    calls++;
    return new Response("database error", { status: 500 });
  }});
  const response = await handler(request({ action: "finish_run", run_id: "123e4567-e89b-42d3-a456-426614174000", status: "succeeded" }));
  assert(response.status === 503 && calls === 1, "failed transaction is surfaced without a second write");
});

Deno.test("rejects invalid IDs, invalid statuses, unsupported actions and oversized bodies", async () => {
  const handler = createOpsBridgeHandler({ env });
  assert((await handler(request({ action: "finish_run", run_id: "bad", status: "succeeded" }))).status === 400, "invalid UUID rejected");
  assert((await handler(request({ action: "finish_run", run_id: "123e4567-e89b-42d3-a456-426614174000", status: "started" }))).status === 400, "invalid terminal status rejected");
  assert((await handler(request({ action: "drop_database" }))).status === 400, "unknown action rejected");
  const large = new Request("https://edge.test", { method: "POST", headers: { authorization: `Bearer ${SECRET}` }, body: "x".repeat(33_000) });
  assert((await handler(large)).status === 413, "oversized body rejected");
});

Deno.test("refuses to attach a run or report to work owned by another agent", async () => {
  const handler = createOpsBridgeHandler({ env, fetchImpl: async () => Response.json([]) });
  const id = "123e4567-e89b-42d3-a456-426614174000";
  const run = await handler(request({ action: "start_run", work_item_id: id }));
  const report = await handler(request({ action: "write_report", title: "Evidence", report_type: "audit", work_item_id: id }));
  assert(run.status === 403 && report.status === 403, "foreign work item must not be linked");
});

Deno.test("each automation writes a distinct, server-derived heartbeat identity", async () => {
  const stored: any[] = [];
  const handler = createOpsBridgeHandler({ env, fetchImpl: async (_input, init) => {
    stored.push(JSON.parse(String(init?.body)));
    return Response.json([stored[stored.length - 1]]);
  }});
  const credentials = [
    [SECRET, "gpt-01-strategic-product-delivery"],
    [envValues.VEYROST_GPT01_ENGINEERING_KEY, "gpt-01-engineering-delivery"],
    [envValues.VEYROST_GPT01_RELIABILITY_KEY, "gpt-01-reliability-release-engineering"],
  ];
  for (const [token, label] of credentials) {
    const response = await handler(request({ action: "heartbeat", details: { automation_label: "forged", note: "ok" } }, token));
    assert(response.status === 200, "heartbeat succeeds for each automation");
    assert(stored[stored.length - 1].automation_label === label, "heartbeat key is derived from credential");
    assert(stored[stored.length - 1].agent_id === "GPT-01", "heartbeat is scoped to GPT-01");
    assert(stored[stored.length - 1].details.automation_label === label, "details label cannot be forged");
    assert(stored[stored.length - 1].details.note === "ok", "non-sensitive details preserved");
  }
  assert(new Set(stored.map((row) => row.automation_label)).size === 3, "three independent heartbeat rows are produced");
  assert(stored.every((row) => row.agent_id === "GPT-01"), "all heartbeat rows retain the parent agent identity");
});

Deno.test("report writes are append-only and label the originating automation", async () => {
  let stored: any = null;
  const handler = createOpsBridgeHandler({ env, fetchImpl: async (_input, init) => {
    stored = JSON.parse(String(init?.body));
    return Response.json([{ id: "report-1", title: stored.title }], { status: 201 });
  }});
  const response = await handler(request({ action: "write_report", title: "Strategic delivery", report_type: "progress", severity: "info", body: "Evidence", evidence: { sha: "abc" } }));
  assert(response.status === 201, "report created");
  assert(stored.agent_id === "GPT-01" && stored.evidence.automation_label === "gpt-01-strategic-product-delivery", "report ownership and label fixed by server");
  assert(stored.evidence.sha === "abc", "caller evidence preserved");
});

Deno.test("rate limits failed authentication attempts before key identification", async () => {
  const handler = createOpsBridgeHandler({ env });
  let last = 0;
  for (let i = 0; i < 31; i++) last = (await handler(request({ action: "read_queue" }, "invalid-token"))).status;
  assert(last === 429, "repeated invalid keys are rate limited");
});


Deno.test("valid requests do not consume the failed-authentication rate limit", async () => {
  const handler = createOpsBridgeHandler({ env, fetchImpl: async () => Response.json([]) });
  let last = 0;
  for (let i = 0; i < 35; i++) {
    last = (await handler(request({ action: "heartbeat" }))).status;
  }
  assert(last === 200, "valid calls remain governed by the separate automation limit");
  const invalid = await handler(request({ action: "heartbeat" }, "invalid-token"));
  assert(invalid.status === 401, "a first invalid key is still rejected normally");
});

Deno.test("expired failed-authentication buckets are reclaimed at capacity", async () => {
  let clock = 1_800_000_000_000;
  const handler = createOpsBridgeHandler({ env, now: () => clock });
  for (let i = 0; i < 10_000; i++) {
    const response = await handler(new Request("https://edge.test/veyrost-ops-bridge", {
      method: "POST",
      headers: { authorization: "Bearer invalid-token", "cf-connecting-ip": `198.51.100.${i}` },
      body: JSON.stringify({ action: "read_queue" }),
    }));
    assert(response.status === 401, "each new source is initially rejected");
  }
  clock += 60_000;
  const afterExpiry = await handler(new Request("https://edge.test/veyrost-ops-bridge", {
    method: "POST",
    headers: { authorization: "Bearer invalid-token", "cf-connecting-ip": "203.0.113.10" },
    body: JSON.stringify({ action: "read_queue" }),
  }));
  assert(afterExpiry.status === 401, "expired buckets are reclaimed instead of permanently exhausting capacity");
});


Deno.test("untrusted x-forwarded-for cannot rotate failed-authentication buckets", async () => {
  const handler = createOpsBridgeHandler({ env });
  let last = 0;
  for (let i = 0; i < 31; i++) {
    last = (await handler(new Request("https://edge.test/veyrost-ops-bridge", {
      method: "POST",
      headers: { authorization: "Bearer invalid-token", "x-forwarded-for": "198.51.100." + i },
      body: JSON.stringify({ action: "read_queue" }),
    }))).status;
  }
  assert(last === 429, "spoofed forwarding addresses share the unknown-source budget");
});

Deno.test("trusted Cloudflare client addresses retain independent failure budgets", async () => {
  const handler = createOpsBridgeHandler({ env });
  for (const ip of ["198.51.100.10", "198.51.100.11"]) {
    for (let i = 0; i < 30; i++) {
      const response = await handler(new Request("https://edge.test/veyrost-ops-bridge", {
        method: "POST",
        headers: { authorization: "Bearer invalid-token", "cf-connecting-ip": ip },
        body: JSON.stringify({ action: "read_queue" }),
      }));
      assert(response.status === 401, "each trusted address receives its own budget");
    }
  }
});

Deno.test("report types are rejected before database writes when absent from the live schema contract", async () => {
  let databaseCalls = 0;
  const handler = createOpsBridgeHandler({ env, fetchImpl: async () => {
    databaseCalls++;
    return Response.json([{ id: "report-1" }], { status: 201 });
  }});
  const unsupported = await handler(request({ action: "write_report", title: "Incident report", report_type: "incident", severity: "high" }));
  assert(unsupported.status === 400, "schema-unsupported incident type is rejected as client input");
  assert(databaseCalls === 0, "invalid report type never reaches PostgREST");
  const supported = await handler(request({ action: "write_report", title: "Audit report", report_type: "audit", severity: "info" }));
  assert(supported.status === 201, "schema-supported report type is accepted");
  assert(databaseCalls === 1, "only the valid report reaches PostgREST");
});
