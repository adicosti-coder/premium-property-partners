// Relay pentru automatizările Make.com (scenarii Custom webhook).
// URL-ul webhook-ului e secret: MAKE_WA_WEBHOOK_URL (fallback MAKE_WEBHOOK_URL).
// Dacă nu e configurat, relay-ul e no-op (nu blochează fluxul WhatsApp).

import {
  circuitIsOpen,
  isMakeTerminalStatus,
  MAKE_WEBHOOK_GONE_METRIC,
  makeRelayDlqLastStatus,
} from "./makeRelayPolicy.ts";

export type MakeRelayResult = {
  ok: boolean;
  skipped?: "not_configured" | "circuit_open";
  status?: number;
  error?: string;
};

// Circuit breaker: după primul 410/404 (webhook șters/dezactivat) nu mai
// trimitem spre webhook-ul mort. Starea trăiește în DLQ, ca să supraviețuiască
// între izolatele edge; memoria de modul acoperă apelurile fără client.
let circuitOpenedAt: number | null = null;

async function raiseWebhookGoneAnomaly(supabase: DlqClient, status: number) {
  try {
    const since = new Date(Date.now() - 24 * 3600_000).toISOString();
    const { data: existing } = await supabase
      .from("automation_anomalies")
      .select("id")
      .eq("metric", MAKE_WEBHOOK_GONE_METRIC)
      .is("acknowledged_at", null)
      .gte("created_at", since)
      .limit(1);
    if (existing?.length) return;
    await supabase.from("automation_anomalies").insert({
      metric: MAKE_WEBHOOK_GONE_METRIC,
      observed: status,
      baseline: 200,
      delta_pct: null,
      severity: "critical",
      notified: false,
      context: {
        status,
        detail: "Webhook-ul Make răspunde 410/404, scenariul nu mai ascultă. Trimiterea e oprită de circuit breaker; evenimentele rămân în make_relay_dlq cu status terminal. Reactivarea scenariilor se face în contul Make, apoi secretul webhook se actualizează în Lovable.",
      },
    });
  } catch (e) {
    console.error("[make-relay] anomaly insert failed:", e);
  }
}

async function circuitOpen(supabase?: DlqClient): Promise<boolean> {
  if (circuitOpenedAt && circuitIsOpen(new Date(circuitOpenedAt).toISOString())) return true;
  if (!supabase) return false;
  try {
    const { data } = await supabase
      .from("make_relay_dlq")
      .select("created_at, last_status")
      .eq("status", "failed")
      .in("last_status", [410, 404])
      .order("created_at", { ascending: false })
      .limit(1);
    const last = data?.[0];
    if (last && circuitIsOpen(last.created_at)) {
      circuitOpenedAt = new Date(last.created_at).getTime();
      return true;
    }
  } catch (e) {
    console.error("[make-relay] circuit check failed:", e);
  }
  return false;
}

export function makeWebhookUrl(): string {
  return (
    Deno.env.get("MAKE_ACTIVE_WEBHOOK_URL") ||
    Deno.env.get("MAKE_WA_WEBHOOK_URL") ||
    Deno.env.get("MAKE_WEBHOOK_URL") ||
    ""
  );
}

/** Minimal shape of the service-role Supabase client we need for the DLQ. */
type DlqClient = {
  from: (table: string) => any;
};

/** Backoff in minutes per attempt count — 5m, 15m, 45m, 2h, 6h. */
const BACKOFF_MIN = [5, 15, 45, 120, 360];
const MAX_RELAY_ATTEMPTS = 6;

function nextAttemptAt(attempts: number): string {
  const min = BACKOFF_MIN[Math.min(attempts - 1, BACKOFF_MIN.length - 1)];
  return new Date(Date.now() + min * 60_000).toISOString();
}

async function pushToDlq(
  supabase: DlqClient,
  event: string,
  payload: Record<string, unknown>,
  status: number | undefined,
  error: string,
  blockedByCircuit = false,
) {
  // 410/404 = webhook deleted/disabled: keep the data but don't queue retries.
  const terminal = isMakeTerminalStatus(status);
  try {
    await supabase.from("make_relay_dlq").insert({
      event,
      payload,
      attempts: 1,
      ...(terminal ? { status: "failed" } : {}),
      last_status: makeRelayDlqLastStatus(status, blockedByCircuit),
      last_error: error.slice(0, 500),
      next_attempt_at: nextAttemptAt(1),
    });
  } catch (e) {
    console.error("[make-relay] dlq insert failed:", e);
  }
}

export async function relayToMake(
  event: string,
  payload: Record<string, unknown>,
  /** Pass the service-role client to persist failures for automatic retry. */
  supabase?: DlqClient,
): Promise<MakeRelayResult> {
  const url = makeWebhookUrl();
  if (!url) return { ok: false, skipped: "not_configured" };

  if (await circuitOpen(supabase)) {
    // Circuit deschis: evenimentul se păstrează terminal în DLQ, fără
    // trimitere spre webhook-ul mort și fără pierdere tăcută. last_status rămâne
    // null: nu am primit un nou 410, deci această blocare nu prelungește circuitul.
    if (supabase) {
      await pushToDlq(supabase, event, payload, 410, "circuit_open: webhook Make 410/404", true);
      await raiseWebhookGoneAnomaly(supabase, 410);
    }
    return { ok: false, skipped: "circuit_open", status: 410, error: "circuit_open" };
  }

  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 10_000);
    const resp = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        event,
        sent_at: new Date().toISOString(),
        source: "realtrust-whatsapp",
        ...payload,
      }),
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    if (!resp.ok) {
      const body = (await resp.text().catch(() => "")).slice(0, 300);
      console.error(`[make-relay] ${event} failed http_${resp.status}: ${body}`);
      const error = body || `http_${resp.status}`;
      if (isMakeTerminalStatus(resp.status)) circuitOpenedAt = Date.now();
      if (supabase) {
        await pushToDlq(supabase, event, payload, resp.status, error);
        if (isMakeTerminalStatus(resp.status)) await raiseWebhookGoneAnomaly(supabase, resp.status);
      }
      return { ok: false, status: resp.status, error };
    }
    return { ok: true, status: resp.status };
  } catch (e) {
    console.error(`[make-relay] ${event} error:`, e);
    const error = String(e).slice(0, 300);
    if (supabase) await pushToDlq(supabase, event, payload, undefined, error);
    return { ok: false, error };
  }
}

/**
 * Retries relay events that Make.com rejected earlier (e.g. "Queue is full").
 * Called at the start of the WhatsApp outbound worker, so retries piggyback on
 * the existing 15-minute cron — no extra function or schedule needed.
 */
export async function drainMakeRelayDlq(
  supabase: DlqClient,
  limit = 20,
): Promise<{ retried: number; delivered: number; failed: number }> {
  const out = { retried: 0, delivered: 0, failed: 0 };
  const url = makeWebhookUrl();
  if (!url) return out;

  let rows: Array<{
    id: string;
    event: string;
    payload: Record<string, unknown>;
    attempts: number;
  }> = [];
  try {
    const { data, error } = await supabase
      .from("make_relay_dlq")
      .select("id, event, payload, attempts")
      .eq("status", "pending")
      .lte("next_attempt_at", new Date().toISOString())
      .order("next_attempt_at", { ascending: true })
      .limit(limit);
    if (error) throw error;
    rows = (data ?? []) as typeof rows;
  } catch (e) {
    console.error("[make-relay] dlq fetch failed:", e);
    return out;
  }

  for (const row of rows) {
    out.retried += 1;
    const attempts = (row.attempts ?? 1) + 1;
    let ok = false;
    let status: number | undefined;
    let error = "";
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 10_000);
      const resp = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          event: row.event,
          sent_at: new Date().toISOString(),
          source: "realtrust-whatsapp",
          retry_attempt: attempts,
          ...(row.payload ?? {}),
        }),
        signal: ctrl.signal,
      });
      clearTimeout(timer);
      status = resp.status;
      ok = resp.ok;
      if (!ok) error = (await resp.text().catch(() => "")).slice(0, 300) || `http_${resp.status}`;
    } catch (e) {
      error = String(e).slice(0, 300);
    }

    const exhausted = !ok && (attempts >= MAX_RELAY_ATTEMPTS || isMakeTerminalStatus(status));
    if (!ok && isMakeTerminalStatus(status)) {
      circuitOpenedAt = Date.now();
      await raiseWebhookGoneAnomaly(supabase, status as number);
    }
    if (ok) out.delivered += 1;
    else if (exhausted) out.failed += 1;

    try {
      await supabase
        .from("make_relay_dlq")
        .update({
          status: ok ? "delivered" : exhausted ? "failed" : "pending",
          attempts,
          last_status: status ?? null,
          last_error: ok ? null : error,
          delivered_at: ok ? new Date().toISOString() : null,
          next_attempt_at: ok || exhausted ? new Date().toISOString() : nextAttemptAt(attempts),
          updated_at: new Date().toISOString(),
        })
        .eq("id", row.id);
    } catch (e) {
      console.error("[make-relay] dlq update failed:", e);
    }
  }

  if (out.retried) {
    console.log(
      `[make-relay] dlq drain: retried=${out.retried} delivered=${out.delivered} failed=${out.failed}`,
    );
  }
  return out;
}
