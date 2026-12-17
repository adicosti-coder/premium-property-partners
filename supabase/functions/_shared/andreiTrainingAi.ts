// Antrenamentul lui Andrei pe Gemini gratuit direct (decizie Adrian,
// 17 dec 2026): Training Lab, drill-uri, optimizarea promptului și
// analiza post-apel nu mai trec prin gateway-ul Lovable — zero credite
// Lovable, același model și aceeași cheie ca Andrei cel viu pe WhatsApp
// (GEMINI_API_KEY, proiectul gratuit fără facturare). Fără rezervă pe
// Lovable: dacă cheia lipsește sau cota gratuită e epuizată, antrenamentul
// se oprește cu eroare clară, nu consumă credite pe ascuns.

export const ANDREI_TRAINING_MODEL = "gemini-3.6-flash";
export const ANDREI_TRAINING_ENDPOINT =
  "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";

export class TrainingAiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export interface TrainingMessage { role: string; content: string }

/**
 * Un apel de antrenament pe Gemini direct. Întoarce textul răspunsului.
 * Eroarea păstrează statusul HTTP (429 = cota gratuită epuizată, circuit
 * breaker în apelanți).
 */
export async function callTrainingAi(
  messages: TrainingMessage[],
  opts: { temperature?: number; json?: boolean } = {},
): Promise<string> {
  const key = (Deno.env.get("GEMINI_API_KEY") ?? "").trim();
  if (!key) throw new TrainingAiError(500, "GEMINI_API_KEY lipsește — antrenamentul nu trece pe Lovable");
  const body: Record<string, unknown> = {
    model: ANDREI_TRAINING_MODEL,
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
  if (!r.ok) {
    const t = await r.text().catch(() => "");
    throw new TrainingAiError(r.status, `Gemini direct ${r.status}: ${t.slice(0, 200)}`);
  }
  const j = await r.json().catch(() => null);
  return String(j?.choices?.[0]?.message?.content ?? "").trim();
}
