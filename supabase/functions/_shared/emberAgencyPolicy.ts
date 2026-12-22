// Muse Ember agency/owner classification policy (production, from 2026-12-15).
// Validated on a 200-listing anonymized sample: stage A agency recall 92.5%,
// precision 97.4% on clear cases, critical owner-as-agency error 1/55 at
// threshold 85. The input shape below is exactly the tested one: platform,
// contact signal "necunoscut", title truncated to 120 chars, description to
// 240 chars. Phone numbers, URLs and contact names never reach the model;
// listing ids are replaced with opaque batch ids and mapped back locally.

export const EMBER_AGENCY_MODEL = "muse-ember-1.1"; // Standard mode; never a Contributor variant.
export const EMBER_AGENCY_BATCH = 40;

export const EMBER_AGENCY_SYSTEM_PROMPT =
  "Ești un clasificator și evaluator de anunțuri imobiliare din Timișoara pentru RealTrust, firmă de administrare în regim hotelier. Agențiile imobiliare nu intră în catalogul RealTrust. Răspunzi STRICT cu JSON valid conform schemei, fără text liber. Nu inventa valori: dacă un câmp nu apare în anunț, pune null. Semnale de agenție: nume de firmă, «agenție», «imobiliare» ca nume de firmă, «real estate», «broker», comision cerut de ofertant, descriere generică/template, multiple anunțuri identice. Atenție: «fără agenții», «fără comision», «proprietar», «persoană fizică» sunt semnale de proprietar, nu de agenție. «Imobiliare» în numele platformei nu e semnal.";

export interface AgencyListingInput {
  id: string;
  title: string | null;
  description: string | null;
  source_platform: string;
}

export interface EmberAgencyItem {
  batch_id: string;
  listing_id: string;
  source_platform: string;
  title: string;
  description: string;
}

export interface EmberAgencyResult {
  id: string;
  score: number;
  reason: string;
}

const cleanText = (value: unknown, max: number): string =>
  String(value ?? "")
    .replace(/https?:\/\/\S+/gi, "[url]")
    .replace(/(?:\+?40|0)\s?7(?:[\s.-]?\d){8}/g, "[telefon]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);

/** Anonymize a batch: opaque ids, no phone/URL/contact name, tested truncations. */
export function buildEmberAgencyItems(listings: AgencyListingInput[]): EmberAgencyItem[] {
  return listings.slice(0, EMBER_AGENCY_BATCH).map((listing, index) => ({
    batch_id: `L${String(index + 1).padStart(3, "0")}`,
    listing_id: listing.id,
    source_platform: cleanText(listing.source_platform, 40) || "necunoscut",
    title: cleanText(listing.title, 120),
    description: cleanText(listing.description, 240),
  }));
}

export function buildEmberAgencyPrompt(items: EmberAgencyItem[]): string {
  const schema =
    '{"results":[{"id_test":"L001","agency_probability":0,"seller_class":"agentie|proprietar|neclar","reasoning":"max 160 caractere"}]}';
  const rows = items
    .map(
      (i) =>
        `- id=${i.batch_id} | platformă=${i.source_platform} | contact=necunoscut | titlu=${i.title} | descriere=${i.description}`,
    )
    .join("\n");
  return `Evaluează fiecare anunț. Pentru treapta A, probabilitatea de agenție e 0-100. Returnează exact un rezultat pentru fiecare id, în formatul ${schema}.\n\nAnunțuri:\n${rows}`;
}

/**
 * Parse and validate model output, mapping opaque batch ids back to listing
 * ids. Unknown or duplicate ids are format errors and are dropped; listings
 * missing from the output stay unclassified for the next run instead of
 * receiving a guessed score.
 */
export function parseEmberAgencyResults(
  content: string,
  items: EmberAgencyItem[],
): { results: EmberAgencyResult[]; missingIds: string[]; formatErrors: number } {
  const parsed = JSON.parse(
    content.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim(),
  );
  const raw = Array.isArray(parsed?.results) ? parsed.results : [];
  const byBatchId = new Map(items.map((i) => [i.batch_id, i.listing_id]));
  const seen = new Set<string>();
  const results: EmberAgencyResult[] = [];
  let formatErrors = Array.isArray(parsed?.results) ? 0 : 1;
  for (const row of raw) {
    const batchId = cleanText(row?.id_test, 20);
    const listingId = byBatchId.get(batchId);
    if (!listingId || seen.has(batchId)) {
      formatErrors++;
      continue;
    }
    seen.add(batchId);
    results.push({
      id: listingId,
      score: Math.max(0, Math.min(100, Math.round(Number(row.agency_probability) || 0))),
      reason: cleanText(row.reasoning, 160),
    });
  }
  const missingIds = items
    .filter((i) => !seen.has(i.batch_id))
    .map((i) => i.listing_id);
  return { results, missingIds, formatErrors: formatErrors + missingIds.length };
}

// ── Rezerva Gemini la eroare de furnizor (decizie Adrian, 22 dec 2026) ──────
// Ember rămâne clasificatorul principal, validat pe eșantionul din
// 2026-12-15. Gemini gratuit direct intră DOAR când Ember eșuează ca
// furnizor (402 billing_not_configured, alt HTTP de eroare, rețea/timeout
// sau răspuns neparsabil) — niciodată ca rută obișnuită și niciodată prin
// gateway-ul Lovable. Aceeași intrare anonimizată, același prompt, aceeași
// schemă de ieșire și același prag 85; blacklistul rămâne propunere spre
// aprobarea lui Adrian, iar rezultatul poartă modelul care a clasificat.

export type AgencyClassifierProvider = "ember" | "gemini";

export interface AgencyClassifierAttempt {
  provider: AgencyClassifierProvider;
  model: string;
}

/**
 * Ordinea încercărilor: Ember întâi (dacă cheia există), rezerva Gemini
 * după (dacă cheia gratuită există). Fără nicio cheie, lista e goală și
 * apelantul se oprește curat, fără scoruri aplicate.
 */
export function agencyClassifierAttempts(env: {
  modelApiKey?: string | null;
  geminiApiKey?: string | null;
  geminiModel: string;
}): AgencyClassifierAttempt[] {
  const attempts: AgencyClassifierAttempt[] = [];
  if ((env.modelApiKey ?? "").trim()) {
    attempts.push({ provider: "ember", model: EMBER_AGENCY_MODEL });
  }
  if ((env.geminiApiKey ?? "").trim()) {
    attempts.push({ provider: "gemini", model: env.geminiModel });
  }
  return attempts;
}

export interface AgencyClassificationRun<T> {
  value: T;
  attempt: AgencyClassifierAttempt;
  /** True doar când principalul a eșuat și a clasificat rezerva. */
  fellBack: boolean;
  /** Erorile încercărilor eșuate înainte de reușită (diagnostic, fără secrete). */
  primaryErrors: string[];
}

/**
 * Rulează încercările în ordine: prima reușită câștigă și rezerva nu e
 * apelată deloc după o reușită Ember. O eroare de furnizor trece la
 * următoarea încercare; dacă toate eșuează, eroarea finală le numește pe
 * toate, ca anomalia să arate cauza reală, nu doar ultima verigă.
 */
export async function runAgencyClassification<T>(
  attempts: AgencyClassifierAttempt[],
  runner: (attempt: AgencyClassifierAttempt) => Promise<T>,
): Promise<AgencyClassificationRun<T>> {
  if (attempts.length === 0) {
    throw new Error("MODEL_API_KEY și GEMINI_API_KEY lipsesc — clasificarea agențiilor nu poate rula");
  }
  const primaryErrors: string[] = [];
  for (let i = 0; i < attempts.length; i++) {
    try {
      const value = await runner(attempts[i]);
      return { value, attempt: attempts[i], fellBack: i > 0, primaryErrors };
    } catch (e) {
      primaryErrors.push(
        `${attempts[i].provider} (${attempts[i].model}): ${e instanceof Error ? e.message : String(e)}`,
      );
    }
  }
  throw new Error(`Clasificarea agențiilor a eșuat pe toți furnizorii — ${primaryErrors.join(" | ")}`);
}

/**
 * Motivul stocat poartă modelul care a clasificat, ca Adrian să vadă la
 * propunerea de blacklist dacă scorul vine de la Ember sau de la rezerva
 * Gemini. Plafonul de 200 de caractere al coloanei rămâne respectat.
 */
export function markAgencyReason(
  reason: string,
  attempt: AgencyClassifierAttempt,
  fellBack: boolean,
): string {
  const marker = fellBack
    ? ` [clasificat: ${attempt.model}, rezervă după eroare Ember]`
    : ` [clasificat: ${attempt.model}]`;
  const base = (reason ?? "").trim();
  return `${base.slice(0, Math.max(0, 200 - marker.length))}${marker}`.trim();
}
