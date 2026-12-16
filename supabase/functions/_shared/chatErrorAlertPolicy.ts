// Pure rules for alerting the team when the website assistant (Andrei) starts failing.
// No Deno/DB imports: tested from src/lib/chatErrorAlertPolicy.test.ts.

export type ChatErrorType =
  | "credits_exhausted" // 402 on either route: Lovable credits, or Gemini prepaid balance exhausted
  | "provider_config" // Gemini direct: 400/401/403, usually a bad or restricted API key
  | "rate_limited" // 429 on either route (Google: quota / spend cap)
  | "gateway_5xx"
  | "gateway_other" // any other non-OK provider status
  | "timeout"
  | "network";

export type ChatAlertType = "credits_exhausted" | "provider_config" | "error_burst";

/** Which route Andrei called: the Lovable gateway or Google Gemini directly. */
export type ChatAiProviderName = "gemini" | "lovable";

export const BURST_THRESHOLD = 3;
export const BURST_WINDOW_MIN = 30;
export const ALERT_COOLDOWN_MIN = 60;
export const ALERT_DAILY_CAP = 6;
/** A gateway call still unanswered after this long is recorded as a timeout (the call itself is not cut). */
export const SLOW_CALL_MS = 60_000;

export function classifyGatewayStatus(status: number, provider: ChatAiProviderName = "lovable"): ChatErrorType {
  if (status === 429) return "rate_limited";
  // 402 means the money ran out on either route: Lovable credits, or the
  // Gemini project's prepaid balance (seen live 2026-12-16, project linked
  // to a billing account with zero balance). Alert immediately.
  if (status === 402) return "credits_exhausted";
  if (provider === "gemini") {
    // 400/401/403 almost always mean the API key or its restrictions.
    if (status === 400 || status === 401 || status === 403) return "provider_config";
  }
  if (status >= 500) return "gateway_5xx";
  return "gateway_other";
}

/** Cap for the stored provider error body: enough for the cause, never the whole payload. */
export const PROVIDER_ERROR_DETAIL_MAX = 500;

/**
 * Provider error body, safe to store and e-mail: whitespace collapsed,
 * API-key-shaped tokens redacted, truncated. Null when nothing usable.
 * The body is the provider's own error text, never visitor/conversation data.
 */
export function sanitizeProviderErrorDetail(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw
    .replace(/AIza[0-9A-Za-z_-]{10,}/g, "[cheie redactată]")
    .replace(/\b(sk|key)-[0-9A-Za-z_-]{10,}/gi, "[cheie redactată]")
    .replace(/Bearer\s+[0-9A-Za-z._-]+/gi, "Bearer [redactat]")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return null;
  return cleaned.length > PROVIDER_ERROR_DETAIL_MAX
    ? `${cleaned.slice(0, PROVIDER_ERROR_DETAIL_MAX)}…`
    : cleaned;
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
  reason: "credits_402" | "provider_config" | "burst" | "below_threshold" | "cooldown" | "daily_cap";
}

export function decideChatErrorAlert(i: AlertDecisionInput): AlertDecision {
  const alertType: ChatAlertType | null = i.errorType === "credits_exhausted"
    ? "credits_exhausted"
    : i.errorType === "provider_config"
      ? "provider_config"
      : i.errorsInWindow >= BURST_THRESHOLD ? "error_burst" : null;
  if (!alertType) return { send: false, alertType: null, reason: "below_threshold" };
  const last = i.lastAlertAt[alertType];
  if (last && i.now.getTime() - last.getTime() < ALERT_COOLDOWN_MIN * 60_000) {
    return { send: false, alertType, reason: "cooldown" };
  }
  if (i.alertsLast24h >= ALERT_DAILY_CAP) return { send: false, alertType, reason: "daily_cap" };
  return {
    send: true, alertType,
    reason: alertType === "credits_exhausted" ? "credits_402" : alertType === "provider_config" ? "provider_config" : "burst",
  };
}

/** Concurrency guard: one row per alert type and clock hour (UTC). */
export const alertHourKey = (alertType: ChatAlertType, now: Date) => `${alertType}:${now.toISOString().slice(0, 13)}`;

const TYPE_LABEL: Record<ChatErrorType, string> = {
  credits_exhausted: "credite epuizate (402)",
  provider_config: "cheie API respinsă de furnizor (400/401/403)",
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
  /** Route Andrei called; absent means the historical Lovable gateway. */
  provider?: ChatAiProviderName | null;
  /** Sanitized provider error body, when captured. */
  providerErrorDetail?: string | null;
  errorsInWindow: number;
  now: Date;
}

export function buildChatErrorAlertEmail(i: AlertEmailInput): { subject: string; html: string } {
  const when = new Intl.DateTimeFormat("ro-RO", { timeZone: "Europe/Bucharest", dateStyle: "short", timeStyle: "short" }).format(i.now);
  const credits = i.alertType === "credits_exhausted";
  const config = i.alertType === "provider_config";
  const gemini = i.provider === "gemini";
  const providerLabel = gemini ? "Google Gemini (API direct)" : "Lovable AI Gateway";
  const subject = credits
    ? gemini
      ? "Andrei (asistent site): sold Gemini epuizat — eroare 402"
      : "Andrei (asistent site): credite Lovable epuizate — eroare 402"
    : config
      ? "Andrei (asistent site): cheia Gemini API a fost respinsă — verificați configurarea"
      : `Andrei (asistent site): ${i.errorsInWindow} erori în ${BURST_WINDOW_MIN} de minute`;
  const what = credits
    ? "Asistentul Andrei de pe realtrust.ro a primit răspunsul 402 de la serviciul AI."
    : config
      ? `Asistentul Andrei de pe realtrust.ro a primit răspunsul ${i.httpStatus ?? "4xx"} de la Google Gemini API.`
      : `Asistentul Andrei de pe realtrust.ro a înregistrat ${i.errorsInWindow} erori în ultimele ${BURST_WINDOW_MIN} de minute. Ultima: ${TYPE_LABEL[i.errorType]}.`;
  const cause = credits
    ? gemini
      ? "Soldul preplătit al proiectului Gemini este probabil epuizat, ori proiectul cheii este legat de un cont de facturare cu sold zero."
      : "Creditele Lovable sunt probabil epuizate."
    : config
      ? "Probabil cheia GEMINI_API_KEY este invalidă, restricționată sau facturarea/plafonul din Google AI Studio blochează apelurile."
      : i.errorType === "rate_limited"
        ? gemini
          ? "Probabil cota sau plafonul lunar de cheltuială din Google AI Studio a fost atins, ori prea multe cereri într-un timp scurt."
          : "Probabil prea multe cereri într-un timp scurt către serviciul AI."
        : "Probabil o problemă temporară a serviciului AI (indisponibilitate sau răspuns întârziat).";
  const action = credits
    ? gemini
      ? "Verificați în Google AI Studio proiectul cheii GEMINI_API_KEY: folosiți un proiect fără facturare legată, pentru nivelul gratuit, sau alimentați soldul. Până la remediere vizitatorii primesc răspunsurile predefinite și fallback WhatsApp."
      : "Reîncărcați creditele; până atunci Andrei răspunde doar cu răspunsurile predefinite și fallback WhatsApp."
    : config
      ? "Verificați cheia GEMINI_API_KEY și plafonul din Google AI Studio; la nevoie comutați AI_CHAT_PROVIDER înapoi pe lovable și redeployați funcția. Până la remediere vizitatorii primesc răspunsurile predefinite și fallback WhatsApp."
      : gemini
        ? "Verificați chatul pe site peste câteva minute. Dacă erorile continuă, verificați cota și plafonul de cheltuială din Google AI Studio; până la remediere vizitatorii primesc răspunsurile predefinite și fallback WhatsApp."
        : "Verificați chatul pe site peste câteva minute. Dacă erorile continuă, verificați soldul de credite Lovable; până la remediere vizitatorii primesc răspunsurile predefinite și fallback WhatsApp.";
  const row = (k: string, v: string) => `<tr><td style="padding:4px 12px 4px 0;color:#555">${k}</td><td style="padding:4px 0"><strong>${v}</strong></td></tr>`;
  const detail = i.providerErrorDetail
    ? `<p><strong>Detaliu furnizor:</strong> ${i.providerErrorDetail.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}</p>`
    : "";
  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;color:#111;background:#ffffff;padding:16px">
<h2 style="margin:0 0 12px">${subject}</h2>
<p><strong>Ce s-a întâmplat:</strong> ${what}</p>
<p><strong>Cauza probabilă:</strong> ${cause}</p>
<p><strong>Acțiune recomandată:</strong> ${action}</p>
${detail}
<table style="border-collapse:collapse;margin-top:8px">
${row("Ora (România)", when)}${row("Tip eroare", TYPE_LABEL[i.errorType])}${row("Status HTTP", i.httpStatus ? String(i.httpStatus) : "—")}${row("Furnizor", providerLabel)}${row("Model", i.model ?? "—")}${row(`Erori în ${BURST_WINDOW_MIN} min`, String(i.errorsInWindow))}
</table>
<p style="color:#666;font-size:13px;margin-top:16px">Cel mult o alertă pe oră pentru același tip și cel mult ${ALERT_DAILY_CAP} pe zi. Alerta nu conține date despre vizitatori sau conversații.</p>
</div>`;
  return { subject, html };
}
