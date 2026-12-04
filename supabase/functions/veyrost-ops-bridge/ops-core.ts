type Env = { get(name: string): string | undefined };
type Options = { env: Env; fetchImpl?: typeof fetch; now?: () => number };
type Automation = { label: string; secretName: string };
const AUTOMATIONS: Automation[] = [
  { label: "gpt-01-strategic-product-delivery", secretName: "VEYROST_GPT01_STRATEGIC_KEY" },
  { label: "gpt-01-engineering-delivery", secretName: "VEYROST_GPT01_ENGINEERING_KEY" },
  { label: "gpt-01-reliability-release-engineering", secretName: "VEYROST_GPT01_RELIABILITY_KEY" },
];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const RUN_STATES = new Set(["succeeded", "failed", "partial", "skipped"]);
// Keep the exposed report types aligned with the live agent_reports CHECK constraint; handoff remains outside this GPT-01 bridge.\nconst REPORT_TYPES = new Set(["audit", "progress", "incident", "research", "release", "customer_delivery"]);
const SEVERITIES = new Set(["info", "low", "medium", "high", "critical"]);

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" },
  });
}
function equalSecret(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
function identify(token: string, env: Env): string | null {
  let matched: string | null = null;
  let matchCount = 0;
  for (const item of AUTOMATIONS) {
    const expected = env.get(item.secretName) || "";
    if (expected.length >= 32 && equalSecret(token, expected)) {
      matched = item.label;
      matchCount++;
    }
  }
  // A duplicated secret must never silently grant one automation another
  // automation's identity. Fail closed until all three credentials are unique.
  return matchCount === 1 ? matched : null;
}
function safeObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export function createOpsBridgeHandler(options: Options) {
  const fetchImpl = options.fetchImpl || fetch;
  const now = options.now || Date.now;
  const windows = new Map<string, { start: number; count: number }>();
  const authFailures = new Map<string, { start: number; count: number }>();

  async function db(path: string, method = "GET", body?: unknown, prefer?: string) {
    const url = (options.env.get("SUPABASE_URL") || "").replace(/\/+$/, "");
    const key = options.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
    if (!url || !key) throw new Error("database_not_configured");
    const headers = new Headers({
      apikey: key,
      authorization: `Bearer ${key}`,
      "accept-profile": "veyrost_ops",
      "content-profile": "veyrost_ops",
    });
    if (body !== undefined) headers.set("content-type", "application/json");
    if (prefer) headers.set("prefer", prefer);
    const response = await fetchImpl(`${url}/rest/v1/${path}`, {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(12_000), redirect: "error",
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`database_request_failed_${response.status}`);
    return text ? JSON.parse(text) : null;
  }

  return async (request: Request): Promise<Response> => {
    if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
    // Cloudflare supplies cf-connecting-ip at the Edge boundary. Never trust
    // caller-controlled forwarding headers: accepting x-forwarded-for here
    // lets unauthenticated clients rotate identities and bypass the IP budget.
    const trustedClientIp = request.headers.get("cf-connecting-ip")?.trim();
    const ip = trustedClientIp && !trustedClientIp.includes(",") ? trustedClientIp.slice(0, 80) : "unknown";
    const t = now();
    const match = /^Bearer ([^\s]+)$/i.exec(request.headers.get("authorization") || "");
    const token = match?.[1] || "";
    const label = token.length > 0 && token.length <= 512 ? identify(token, options.env) : null;
    if (!label) {
      let failureWindow = authFailures.get(ip);
      if (!failureWindow && authFailures.size >= 10_000) {
        // Expired client buckets must not permanently exhaust this isolate's
        // bounded map after a burst of one-off source addresses.
        for (const [source, bucket] of authFailures) {
          if (t - bucket.start >= 60_000) authFailures.delete(source);
        }
        failureWindow = authFailures.get(ip);
        if (!failureWindow && authFailures.size >= 10_000) {
          return json({ error: "rate_limit_capacity_reached" }, 503);
        }
      }
      if (!failureWindow || t - failureWindow.start >= 60_000) authFailures.set(ip, { start: t, count: 1 });
      else if (failureWindow.count >= 30) return json({ error: "rate_limit_exceeded" }, 429);
      else failureWindow.count++;
      return json({ error: "unauthorized" }, 401);
    }
    // Valid credentials must not consume the failed-authentication budget.
    authFailures.delete(ip);

    const key = label;
    const window = windows.get(key);
    if (!window || t - window.start >= 60_000) windows.set(key, { start: t, count: 1 });
    else if (window.count >= 60) return json({ error: "rate_limit_exceeded" }, 429);
    else window.count++;

    const length = Number(request.headers.get("content-length") || 0);
    if (length > 32_768) return json({ error: "request_too_large" }, 413);
    let input: Record<string, unknown>;
    try {
      const raw = await request.text();
      if (new TextEncoder().encode(raw).byteLength > 32_768) return json({ error: "request_too_large" }, 413);
      const parsed = JSON.parse(raw);
      if (!safeObject(parsed)) return json({ error: "invalid_body" }, 400);
      input = parsed;
    } catch { return json({ error: "invalid_json" }, 400); }

    const action = input.action;
    try {
      if (action === "read_queue") {
        const rows = await db("work_items?select=id,task_type,title,description,status,priority,assigned_agent,github_repo,github_issue_number,created_at,updated_at&assigned_agent=eq.GPT-01&status=in.(queued,claimed,in_progress,blocked,review)&order=priority.asc,created_at.asc&limit=50");
        return json({ ok: true, automation: label, items: rows });
      }

      if (action === "start_run") {
        const workItemId = input.work_item_id;
        if (workItemId !== undefined && (typeof workItemId !== "string" || !UUID.test(workItemId))) return json({ error: "invalid_work_item_id" }, 400);
        if (typeof workItemId === "string") {
          const owned = await db(`work_items?id=eq.${workItemId}&assigned_agent=eq.GPT-01&select=id&limit=1`);
          if (!Array.isArray(owned) || owned.length !== 1) return json({ error: "work_item_not_owned_by_gpt01" }, 403);
        }
        const rows = await db("agent_runs?select=id,agent_id,automation_label,status,started_at", "POST", {
          agent_id: "GPT-01", automation_label: label, status: "started",
          ...(workItemId ? { work_item_id: workItemId } : {}),
          evidence: { source: "gpt01_ops_bridge" },
        }, "return=representation");
        return json({ ok: true, run: Array.isArray(rows) ? rows[0] : rows }, 201);
      }

      if (action === "finish_run") {
        if (typeof input.run_id !== "string" || !UUID.test(input.run_id) || !RUN_STATES.has(String(input.status))) return json({ error: "invalid_run_completion" }, 400);
        const completed = await db("rpc/complete_gpt01_run", "POST", {
          p_run_id: input.run_id,
          p_automation_label: label,
          p_status: input.status,
          p_finished_at: new Date(t).toISOString(),
          p_summary: typeof input.summary === "string" ? input.summary.slice(0, 4000) : null,
          p_evidence: safeObject(input.evidence) ? input.evidence : {},
        });
        if (completed !== true) return json({ error: "run_not_found_or_already_finished" }, 409);
        return json({ ok: true, run_id: input.run_id, status: input.status });
      }

      if (action === "write_report") {
        if (typeof input.title !== "string" || input.title.trim().length < 3 || input.title.length > 240 ||
            !REPORT_TYPES.has(String(input.report_type)) || !SEVERITIES.has(String(input.severity ?? "info"))) {
          return json({ error: "invalid_report" }, 400);
        }
        if (input.work_item_id !== undefined && (typeof input.work_item_id !== "string" || !UUID.test(input.work_item_id))) return json({ error: "invalid_work_item_id" }, 400);
        if (typeof input.work_item_id === "string") {
          const owned = await db(`work_items?id=eq.${input.work_item_id}&assigned_agent=eq.GPT-01&select=id&limit=1`);
          if (!Array.isArray(owned) || owned.length !== 1) return json({ error: "work_item_not_owned_by_gpt01" }, 403);
        }
        const rows = await db("agent_reports?select=id,agent_id,title,report_type,severity,created_at", "POST", {
          agent_id: "GPT-01", title: input.title.trim(), body: typeof input.body === "string" ? input.body.slice(0, 20_000) : "",
          report_type: input.report_type, severity: input.severity || "info",
          ...(input.work_item_id ? { work_item_id: input.work_item_id } : {}),
          github_repo: "Khayom1/Veyrost",
          ...(typeof input.github_ref === "string" ? { github_ref: input.github_ref.slice(0, 200) } : {}),
          ...(typeof input.external_url === "string" ? { external_url: input.external_url.slice(0, 1000) } : {}),
          evidence: { ...(safeObject(input.evidence) ? input.evidence : {}), automation_label: label },
        }, "return=representation");
        return json({ ok: true, report: Array.isArray(rows) ? rows[0] : rows }, 201);
      }

      if (action === "heartbeat") {
        const health = String(input.health_status || "healthy");
        if (!new Set(["healthy", "degraded", "offline", "unknown"]).has(health)) return json({ error: "invalid_health_status" }, 400);
        const rows = await db("automation_heartbeats?on_conflict=agent_id,automation_label", "POST", {
          agent_id: "GPT-01", automation_label: label, last_seen_at: new Date(t).toISOString(), health_status: health,
          details: { ...(safeObject(input.details) ? input.details : {}), automation_label: label },
        }, "resolution=merge-duplicates,return=representation");
        return json({ ok: true, heartbeat: Array.isArray(rows) ? rows[0] : rows });
      }
      return json({ error: "unsupported_action" }, 400);
    } catch (error) {
      const message = error instanceof Error ? error.message : "internal_error";
      return json({ error: message.startsWith("database_request_failed_") ? "database_unavailable" : message === "database_not_configured" ? message : "internal_error" }, 503);
    }
  };
}
