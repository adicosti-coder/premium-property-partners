// Antrenamentul lui Andrei pe Gemini gratuit direct (decizie Adrian,
// 17 dec 2026): Training Lab, drill-uri, optimizarea promptului și
// analiza post-apel nu mai trec prin gateway-ul Lovable — zero credite
// Lovable, același model și aceeași cheie ca Andrei cel viu pe WhatsApp
// (GEMINI_API_KEY, proiectul gratuit fără facturare). Fără rezervă pe
// Lovable: dacă cheia lipsește sau cota gratuită e epuizată, antrenamentul
// se oprește cu eroare clară, nu consumă credite pe ascuns.
//
// Limita pe minut a nivelului gratuit (429, văzută de Adrian la
// re-antrenare pe 19 dec 2026 seara, când aceeași cheie servea colectarea,
// clasificarea, recuperarea telefoanelor și îmbogățirea) nu mai oprește
// antrenamentul din prima: apelul se reia o dată cu așteptare (Retry-After
// respectat, plafonat), apoi trece pe modelul lite gratuit, cu cotă
// separată pe același nivel gratuit, și se reia o dată și acolo. Tot
// gratuit, tot fără gateway Lovable și fără cost nou.

export const ANDREI_TRAINING_MODEL = "gemini-3.6-flash";
export const ANDREI_TRAINING_FALLBACK_MODEL = "gemini-3.1-flash-lite";
export const ANDREI_TRAINING_ENDPOINT =
  "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";

/** Plafonul așteptării între reluări, ca re-antrenarea manuală să nu atârne. */
export const TRAINING_RETRY_MAX_DELAY_MS = 20_000;

export class TrainingAiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export interface TrainingMessage { role: string; content: string }

/** Doar limita de ritm (429) și indisponibilitatea trecătoare (503) se reiau. */
export function isTrainingRetryableStatus(status: number): boolean {
  return status === 429 || status === 503;
}

/**
 * Așteptarea înainte de reluare: Retry-After (secunde sau dată HTTP)
 * respectat, dar plafonat; fără antet, backoff scurt pe încercare.
 */
export function trainingRetryDelayMs(
  retryAfter: string | null,
  attempt: number,
  now: number = Date.now(),
): number {
  const backoff = Math.min(2_000 * 2 ** Math.max(0, attempt), TRAINING_RETRY_MAX_DELAY_MS);
  if (!retryAfter) return backoff;
  const seconds = Number(retryAfter);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(Math.max(seconds * 1_000, 500), TRAINING_RETRY_MAX_DELAY_MS);
  }
  const at = Date.parse(retryAfter);
  if (Number.isFinite(at)) {
    return Math.min(Math.max(at - now, 500), TRAINING_RETRY_MAX_DELAY_MS);
  }
  return backoff;
}

/**
 * Ordinea încercărilor: modelul principal, reluare pe el, rezerva lite
 * gratuită, reluare pe ea. Patru apeluri cel mult, toate pe nivelul
 * gratuit al aceleiași chei.
 */
export function trainingAttemptModels(): string[] {
  return [
    ANDREI_TRAINING_MODEL,
    ANDREI_TRAINING_MODEL,
    ANDREI_TRAINING_FALLBACK_MODEL,
    ANDREI_TRAINING_FALLBACK_MODEL,
  ];
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Un apel de antrenament pe Gemini direct. Întoarce textul răspunsului.
 * Eroarea păstrează statusul HTTP (429 = cota gratuită epuizată, circuit
 * breaker în apelanți) — dar numai după reluări și rezerva lite.
 */
export async function callTrainingAi(
  messages: TrainingMessage[],
  opts: { temperature?: number; json?: boolean } = {},
): Promise<string> {
  // Acces prin globalThis: helperul e importat și de testele aplicației (fără tipurile Deno).
  const key = ((globalThis as { Deno?: { env: { get(name: string): string | undefined } } }).Deno?.env.get("GEMINI_API_KEY") ?? "").trim();
  if (!key) throw new TrainingAiError(500, "GEMINI_API_KEY lipsește — antrenamentul nu trece pe Lovable");
  const models = trainingAttemptModels();
  let lastError: TrainingAiError | null = null;
  for (let attempt = 0; attempt < models.length; attempt++) {
    const body: Record<string, unknown> = {
      model: models[attempt],
      messages,
      ...(opts.temperature !== undefined ? { temperature: opts.temperature } : {}),
      ...(opts.json ? { response_format: { type: "json_object" } } : {}),
    };
    const r = await fetch(ANDREI_TRAINING_ENDPOINT, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(60_000),
    });
    if (r.ok) {
      const j = await r.json().catch(() => null);
      return String(j?.choices?.[0]?.message?.content ?? "").trim();
    }
    const t = await r.text().catch(() => "");
    lastError = new TrainingAiError(r.status, `Gemini direct ${r.status}: ${t.slice(0, 200)}`);
    if (!isTrainingRetryableStatus(r.status) || attempt === models.length - 1) {
      throw lastError;
    }
    // La trecerea pe rezerva lite nu așteptăm: cota ei e separată.
    // Așteptarea e doar între reluările aceluiași model.
    if (models[attempt + 1] === models[attempt]) {
      await sleep(trainingRetryDelayMs(r.headers.get("retry-after"), attempt));
    }
  }
  throw lastError ?? new TrainingAiError(500, "Gemini direct: nicio încercare reușită");
}
