// Pure rules for alerting the team when the website assistant (Andrei) starts failing.
// No Deno/DB imports: tested from src/lib/chatErrorAlertPolicy.test.ts.

export type ChatErrorType =
  | "credits_exhausted" // gateway 402
  | "rate_limited" // gateway 429
  | "gateway_5xx"
  | "gateway_other" // any other non-OK gateway status
  | "timeout"
  | "network";

export type ChatAlertType = "credits_exhausted" | "error_burst";

export const BURST_THRESHOLD = 3;
export const BURST_WINDOW_MIN = 30;
export const ALERT_COOLDOWN_MIN = 60;
export const ALERT_DAILY_CAP = 6;
/** A gateway call still unanswered after this long is recorded as a timeout (the call itself is not cut). */
export const SLOW_CALL_MS = 60_000;

export function classifyGatewayStatus(status: number): ChatErrorType {
  if (status === 402) return "credits_exhausted";
  if (status === 429) return "rate_limited";
  if (status >= 500) return "gateway_5xx";
  return "gateway_other";
}

export function classifyThrown(err: unknown): ChatErrorType {
  const e = err as { name?: string; message?: string } | null;
  const text = `${e?.name ?? ""} ${e?.message ?? ""}`;
  return /timeout|timed out|abort/i.test(text) ? "timeout" : "network";
}

export interface AlertDecisionInput {
  errorType: ChatErrorType;
  now: Date;
  /** Errors of any type recorded in the last BURST_WINDOW_MIN minutes, the current one included. */
  errorsInWindow: number;
  /** When each alert type was last sent (null/undefined = never). */
  lastAlertAt: Partial<Record<ChatAlertType, Date | null>>;
  /** Alerts of any type sent in the last 24 hours. */
  alertsLast24h: number;
}

export interface AlertDecision {
  send: boolean;
  alertType: ChatAlertType | null;
  reason: "credits_402" | "burst" | "below_threshold" | "cooldown" | "daily_cap";
}

export function decideChatErrorAlert(i: AlertDecisionInput): AlertDecision {
  const alertType: ChatAlertType | null = i.errorType === "credits_exhausted"
    ? "credits_exhausted"
    : i.errorsInWindow >= BURST_THRESHOLD ? "error_burst" : null;
  if (!alertType) return { send: false, alertType: null, reason: "below_threshold" };
  const last = i.lastAlertAt[alertType];
  if (last && i.now.getTime() - last.getTime() < ALERT_COOLDOWN_MIN * 60_000) {
    return { send: false, alertType, reason: "cooldown" };
  }
  if (i.alertsLast24h >= ALERT_DAILY_CAP) return { send: false, alertType, reason: "daily_cap" };
  return { send: true, alertType, reason: alertType === "credits_exhausted" ? "credits_402" : "burst" };
}

/** Concurrency guard: one row per alert type and clock hour (UTC). */
export const alertHourKey = (alertType: ChatAlertType, now: Date) => `${alertType}:${now.toISOString().slice(0, 13)}`;

const TYPE_LABEL: Record<ChatErrorType, string> = {
  credits_exhausted: "credite epuizate (402)",
  rate_limited: "prea multe cereri (429)",
  gateway_5xx: "eroare a serviciului AI (5xx)",
  gateway_other: "cerere respinsă de serviciul AI",
  timeout: "fără răspuns la timp (timeout)",
  network: "conexiune eșuată către serviciul AI",
};

export interface AlertEmailInput {
  alertType: ChatAlertType;
  errorType: ChatErrorType;
  httpStatus: number | null;
  model: string | null;
  errorsInWindow: number;
  now: Date;
}

export function buildChatErrorAlertEmail(i: AlertEmailInput): { subject: string; html: string } {
  const when = new Intl.DateTimeFormat("ro-RO", { timeZone: "Europe/Bucharest", dateStyle: "short", timeStyle: "short" }).format(i.now);
  const credits = i.alertType === "credits_exhausted";
  const subject = credits
    ? "Andrei (asistent site): credite Lovable epuizate — eroare 402"
    : `Andrei (asistent site): ${i.errorsInWindow} erori în ${BURST_WINDOW_MIN} de minute`;
  const what = credits
    ? "Asistentul Andrei de pe realtrust.ro a primit răspunsul 402 de la serviciul AI."
    : `Asistentul Andrei de pe realtrust.ro a înregistrat ${i.errorsInWindow} erori în ultimele ${BURST_WINDOW_MIN} de minute. Ultima: ${TYPE_LABEL[i.errorType]}.`;
  const cause = credits
    ? "Creditele Lovable sunt probabil epuizate."
    : i.errorType === "rate_limited"
      ? "Probabil prea multe cereri într-un timp scurt către serviciul AI."
      : "Probabil o problemă temporară a serviciului AI (indisponibilitate sau răspuns întârziat).";
  const action = credits
    ? "Reîncărcați creditele; până atunci Andrei răspunde doar cu răspunsurile predefinite și fallback WhatsApp."
    : "Verificați chatul pe site peste câteva minute. Dacă erorile continuă, verificați soldul de credite Lovable; până la remediere vizitatorii primesc răspunsurile predefinite și fallback WhatsApp.";
  const row = (k: string, v: string) => `<tr><td style="padding:4px 12px 4px 0;color:#555">${k}</td><td style="padding:4px 0"><strong>${v}</strong></td></tr>`;
  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;color:#111;background:#ffffff;padding:16px">
<h2 style="margin:0 0 12px">${subject}</h2>
<p><strong>Ce s-a întâmplat:</strong> ${what}</p>
<p><strong>Cauza probabilă:</strong> ${cause}</p>
<p><strong>Acțiune recomandată:</strong> ${action}</p>
<table style="border-collapse:collapse;margin-top:8px">
${row("Ora (România)", when)}${row("Tip eroare", TYPE_LABEL[i.errorType])}${row("Status HTTP", i.httpStatus ? String(i.httpStatus) : "—")}${row("Model", i.model ?? "—")}${row(`Erori în ${BURST_WINDOW_MIN} min`, String(i.errorsInWindow))}
</table>
<p style="color:#666;font-size:13px;margin-top:16px">Cel mult o alertă pe oră pentru același tip și cel mult ${ALERT_DAILY_CAP} pe zi. Alerta nu conține date despre vizitatori sau conversații.</p>
</div>`;
  return { subject, html };
}
