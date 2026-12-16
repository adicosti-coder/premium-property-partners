// Records assistant (Andrei) gateway failures and e-mails the team per chatErrorAlertPolicy.
// Stores no visitor data and no conversation content.
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { sendTeamEmail } from "./teamEmail.ts";
import {
  alertHourKey, buildChatErrorAlertEmail, BURST_WINDOW_MIN, decideChatErrorAlert,
  type ChatAiProviderName, type ChatAlertType, type ChatErrorType,
} from "./chatErrorAlertPolicy.ts";

const ALERT_TO = "info@realtrust.ro";

export interface ChatErrorInput {
  errorType: ChatErrorType;
  httpStatus?: number | null;
  model?: string | null;
  provider?: ChatAiProviderName | null;
  functionName: string;
  stage?: string | null;
  /** Sanitized provider error body, when captured. */
  providerErrorDetail?: string | null;
}

export async function recordChatError(sb: SupabaseClient, e: ChatErrorInput): Promise<void> {
  const now = new Date();
  const { error: insErr } = await sb.from("chatbot_error_events").insert({
    error_type: e.errorType, http_status: e.httpStatus ?? null, model: e.model ?? null,
    function_name: e.functionName, stage: e.stage ?? null,
    provider_error_detail: e.providerErrorDetail ?? null,
  });
  if (insErr) { console.error("[chat-error-alert] event insert failed:", insErr.message); return; }

  const windowStart = new Date(now.getTime() - BURST_WINDOW_MIN * 60_000).toISOString();
  const dayStart = new Date(now.getTime() - 24 * 3600_000).toISOString();
  const [{ count: inWindow }, { data: recentAlerts }] = await Promise.all([
    sb.from("chatbot_error_events").select("id", { count: "exact", head: true }).gte("occurred_at", windowStart),
    sb.from("chatbot_error_alerts").select("alert_type, sent_at").gte("sent_at", dayStart).order("sent_at", { ascending: false }).limit(50),
  ]);
  const lastAlertAt: Partial<Record<ChatAlertType, Date | null>> = {};
  for (const a of recentAlerts ?? []) {
    const t = a.alert_type as ChatAlertType;
    if (!lastAlertAt[t]) lastAlertAt[t] = new Date(a.sent_at);
  }
  const errorsInWindow = Math.max(1, inWindow ?? 1);
  const decision = decideChatErrorAlert({
    errorType: e.errorType, now, errorsInWindow, lastAlertAt, alertsLast24h: (recentAlerts ?? []).length,
  });
  if (!decision.send || !decision.alertType) return;

  // Atomic claim: a parallel request that hits the same type+hour loses on the unique key.
  const { data: claim, error: claimErr } = await sb.from("chatbot_error_alerts").insert({
    alert_type: decision.alertType, hour_key: alertHourKey(decision.alertType, now),
    reason: decision.reason, error_count: errorsInWindow,
  }).select("id").maybeSingle();
  if (claimErr || !claim) return;

  const { subject, html } = buildChatErrorAlertEmail({
    alertType: decision.alertType, errorType: e.errorType, httpStatus: e.httpStatus ?? null,
    model: e.model ?? null, provider: e.provider ?? null,
    providerErrorDetail: e.providerErrorDetail ?? null, errorsInWindow, now,
  });
  const res = await sendTeamEmail({ to: ALERT_TO, subject, html, source: "chatbot_error_alert", idempotencyKey: `chatbot-alert-${claim.id}` }, sb);
  await sb.from("chatbot_error_alerts").update({ email_sent: res.sent, email_error: res.sent ? null : (res.error ?? "unknown").slice(0, 300) }).eq("id", claim.id);
}
