// TEMPORARY (2026-12-15): pure helpers for the Muse Ember qualification test.
// Delete this folder after the test verdict; it must not become a production path.

export type EmberStage = "A" | "B";

export interface EmberTestItem {
  id_test: string;
  source_platform: string;
  contact_signal: string;
  title: string;
  description: string;
  zone: string | null;
  price: number | null;
  currency: string | null;
  rooms: number | null;
  surface_sqm: number | null;
  year_built: number | null;
}

const text = (value: unknown, max: number): string =>
  String(value ?? "")
    .replace(/https?:\/\/\S+/gi, "[url]")
    .replace(/(?:\+?40|0)\s?7(?:[\s.-]?\d){8}/g, "[telefon]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);

const numberOrNull = (value: unknown): number | null => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
};

/** Keep only anonymized test fields; phone, URL and contact names never pass through. */
export function sanitizeItems(raw: unknown, stage: EmberStage): EmberTestItem[] {
  if (!Array.isArray(raw)) return [];
  const limit = stage === "A" ? 40 : 10;
  const seen = new Set<string>();
  const items: EmberTestItem[] = [];
  for (const row of raw.slice(0, limit)) {
    if (!row || typeof row !== "object") continue;
    const r = row as Record<string, unknown>;
    const id = text(r.id_test ?? r.tid, 20);
    if (!/^T\d{3}$/.test(id) || seen.has(id)) continue;
    seen.add(id);
    items.push({
      id_test: id,
      source_platform: text(r.source_platform, 40) || "necunoscut",
      contact_signal: text(r.contact_signal, 40) || "necunoscut",
      title: text(r.title, stage === "A" ? 120 : 240),
      description: text(r.description, stage === "A" ? 240 : 600),
      zone: text(r.zone, 80) || null,
      price: numberOrNull(r.price),
      currency: text(r.currency, 8) || null,
      rooms: numberOrNull(r.rooms),
      surface_sqm: numberOrNull(r.surface_sqm ?? r.size),
      year_built: numberOrNull(r.year_built),
    });
  }
  return items;
}

export const EMBER_SYSTEM_PROMPT =
  "Ești un clasificator și evaluator de anunțuri imobiliare din Timișoara pentru RealTrust, firmă de administrare în regim hotelier. Agențiile imobiliare nu intră în catalogul RealTrust. Răspunzi STRICT cu JSON valid conform schemei, fără text liber. Nu inventa valori: dacă un câmp nu apare în anunț, pune null. Semnale de agenție: nume de firmă, «agenție», «imobiliare» ca nume de firmă, «real estate», «broker», comision cerut de ofertant, descriere generică/template, multiple anunțuri identice. Atenție: «fără agenții», «fără comision», «proprietar», «persoană fizică» sunt semnale de proprietar, nu de agenție. «Imobiliare» în numele platformei nu e semnal.";

export function buildEmberPrompt(items: EmberTestItem[], stage: EmberStage): string {
  const schema = stage === "A"
    ? '{"results":[{"id_test":"T001","agency_probability":0,"seller_class":"agentie|proprietar|neclar","reasoning":"max 160 caractere"}]}'
    : '{"results":[{"id_test":"T001","agency_probability":0,"seller_class":"agentie|proprietar|neclar","agency_signals":[],"owner_signals":[],"extracted":{"zone":null,"rooms":null,"price_eur":null,"surface_sqm":null,"features":[],"furnished":null},"hotel_fit_score":0,"urgency_level":0,"reasoning":"max 240 caractere"}]}';
  const rows = items.map((i) => stage === "A"
    ? `- id=${i.id_test} | platformă=${i.source_platform} | contact=${i.contact_signal} | titlu=${i.title} | descriere=${i.description}`
    : `- id=${i.id_test} | platformă=${i.source_platform} | contact=${i.contact_signal} | titlu=${i.title} | zonă declarată=${i.zone ?? "null"} | preț=${i.price ?? "null"} ${i.currency ?? ""} | camere=${i.rooms ?? "null"} | suprafață=${i.surface_sqm ?? "null"} mp | an=${i.year_built ?? "null"} | descriere=${i.description}`
  ).join("\n");
  return `Evaluează fiecare anunț. Pentru treapta ${stage}, probabilitatea de agenție e 0-100${stage === "B" ? ", extrage datele din text, scorul de potrivire hotelieră e 0-100 (centru/zone cerute, 1–3 camere, mobilat/utilat, stare bună), urgența e 0-10" : ""}. Returnează exact un rezultat pentru fiecare id, în formatul ${schema}.\n\nAnunțuri:\n${rows}`;
}

const clamp = (value: unknown, max: number): number =>
  Math.max(0, Math.min(max, Math.round(Number(value) || 0)));

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.map((v) => text(v, 80)).filter(Boolean).slice(0, 12) : [];

/** Parse and validate model output; unknown or duplicate ids are format errors. */
export function parseEmberResults(content: string, items: EmberTestItem[], stage: EmberStage) {
  const parsed = JSON.parse(content.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim());
  const raw = Array.isArray(parsed?.results) ? parsed.results : [];
  const wanted = new Set(items.map((i) => i.id_test));
  const seen = new Set<string>();
  const predictions: Record<string, unknown>[] = [];
  let formatErrors = Array.isArray(parsed?.results) ? 0 : 1;
  for (const row of raw) {
    const id = text(row?.id_test, 20);
    if (!wanted.has(id) || seen.has(id)) { formatErrors++; continue; }
    seen.add(id);
    const base: Record<string, unknown> = {
      id_test: id,
      agency_probability: clamp(row.agency_probability, 100),
      seller_class: ["agentie", "proprietar", "neclar"].includes(row.seller_class) ? row.seller_class : "neclar",
      reasoning: text(row.reasoning, stage === "A" ? 160 : 240),
    };
    if (stage === "B") {
      const ex = row.extracted && typeof row.extracted === "object" ? row.extracted : {};
      base.agency_signals = strings(row.agency_signals);
      base.owner_signals = strings(row.owner_signals);
      base.extracted = {
        zone: text(ex.zone, 80) || null,
        rooms: numberOrNull(ex.rooms),
        price_eur: numberOrNull(ex.price_eur),
        surface_sqm: numberOrNull(ex.surface_sqm),
        features: strings(ex.features),
        furnished: typeof ex.furnished === "boolean" ? ex.furnished : null,
      };
      base.hotel_fit_score = clamp(row.hotel_fit_score, 100);
      base.urgency_level = clamp(row.urgency_level, 10);
    }
    predictions.push(base);
  }
  const missingIds = items.map((i) => i.id_test).filter((id) => !seen.has(id));
  return { predictions, missingIds, formatErrors: formatErrors + missingIds.length };
}
