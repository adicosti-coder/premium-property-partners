// Scorul de calificare a proprietarilor pe Muse Ember (decizie Adrian,
// 17 dec 2026): verificarea era oprită din 15 dec pe cota gratuită Gemini,
// deci `prospect-ai-scorer` trece pe Ember direct (secret MODEL_API_KEY,
// mod Standard), același model ca clasificarea agențiilor.
//
// Intrare anonimizată ca în testul din 2026-12-15: fără telefon, URL sau
// nume de contact; titlu/descriere trunchiate, telefoanele și URL-urile
// din text mascate. Ieșirea păstrează exact câmpurile scorerului Gemini,
// ca restul fluxului (lead_score, owner_sentiment, prospect_type) să nu
// se schimbe.
//
// Cost măsurat în testul Ember (200 de anunțuri, 400 de predicții):
// 0,0186–0,0567 USD total, adică 0,00009–0,00028 USD/anunț; la ~600 de
// anunțuri/lună ≈ 0,06–0,17 USD/lună, fără abonament nou.

export const EMBER_SCORER_MODEL = "muse-ember-1.1"; // Standard mode; never a Contributor variant.

export const EMBER_SCORER_SYSTEM_PROMPT =
  "Ești expert în scoring lead-uri imobiliare pentru agenții premium din Timișoara. Răspunzi STRICT cu JSON valid conform schemei, niciodată text liber.";

export interface ScorerListingInput {
  title?: string | null;
  description?: string | null;
  price?: number | null;
  currency?: string | null;
  location?: string | null;
  zone?: string | null;
  rooms?: number | null;
  size?: number | null;
  year_built?: number | null;
  source_platform?: string | null;
  /** Doar boolean, niciodată numărul: criteriul „date contact” din
   * prompt era imposibil de acordat pe intrarea anonimizată fără el. */
  has_contact?: boolean;
}

export interface EmberScorerResult {
  lead_score: number;
  category: "vanzare" | "inchiriere" | "hotelier";
  is_owner_direct: boolean;
  hotel_potential: number;
  urgency_signals: string[];
  owner_sentiment: "presat" | "deschis" | "agentie" | "neutru";
  urgency_level: number;
  reasoning: string;
  recommended_pitch: string;
}

const cleanText = (value: unknown, max: number): string =>
  String(value ?? "")
    .replace(/https?:\/\/\S+/gi, "[url]")
    .replace(/(?:\+?40|0)\s?7(?:[\s.-]?\d){8}/g, "[telefon]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);

/** Promptul scorerului, anonimizat: niciun nume de contact, telefon sau URL. */
export function buildEmberScorerPrompt(p: ScorerListingInput): string {
  const desc = cleanText(p.description, 600);
  const schema =
    '{"lead_score":0,"category":"vanzare|inchiriere|hotelier","is_owner_direct":false,' +
    '"hotel_potential":0,"urgency_signals":[],"owner_sentiment":"presat|deschis|agentie|neutru",' +
    '"urgency_level":0,"reasoning":"1-2 propoziții","recommended_pitch":"sugestie de abordare"}';
  return `Anunț Timișoara → scor lead RealTrust.
${cleanText(p.title, 160) || "?"} | ${cleanText(p.zone || p.location, 80) || "?"} | ${p.price || "?"} ${cleanText(p.currency, 10) || "EUR"} | ${p.rooms || "?"}cam ${p.size || "?"}mp | an ${p.year_built || "?"} | ${cleanText(p.source_platform, 40) || "?"} | telefon: ${p.has_contact ? "da" : "nu"}
Descriere: ${desc || "-"}
Criterii: proprietar direct +30; pretabil hotelier (centru, 1-3 cam, mobilat) +20; urgență/negociabil +15; date contact (telefon: da) +10, telefon: nu +0; copy generic agenție -20.
Returnează exact JSON-ul ${schema}, cu lead_score și hotel_potential 0-100, urgency_level 0-10.`;
}

const clamp = (v: unknown, min: number, max: number): number =>
  Math.max(min, Math.min(max, Math.round(Number(v) || 0)));

/**
 * Parsează și validează ieșirea modelului. Valorile în afara intervalului
 * se taie la capete, enum-urile necunoscute cad pe valoarea neutră;
 * JSON-ul invalid aruncă, ca anunțul să rămână nescorat, nu ghicit.
 */
export function parseEmberScorerResult(content: string): EmberScorerResult {
  const parsed = JSON.parse(
    String(content ?? "").replace(/^```(?:json)?/i, "").replace(/```$/, "").trim(),
  );
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Invalid JSON in Ember scorer response");
  }
  const category = ["vanzare", "inchiriere", "hotelier"].includes(parsed.category)
    ? parsed.category
    : "vanzare";
  const ownerSentiment = ["presat", "deschis", "agentie", "neutru"].includes(parsed.owner_sentiment)
    ? parsed.owner_sentiment
    : "neutru";
  return {
    lead_score: clamp(parsed.lead_score, 0, 100),
    category,
    is_owner_direct: parsed.is_owner_direct === true,
    hotel_potential: clamp(parsed.hotel_potential, 0, 100),
    urgency_signals: Array.isArray(parsed.urgency_signals)
      ? parsed.urgency_signals.map((s: unknown) => cleanText(s, 80)).filter(Boolean).slice(0, 10)
      : [],
    owner_sentiment: ownerSentiment,
    urgency_level: clamp(parsed.urgency_level, 0, 10),
    reasoning: cleanText(parsed.reasoning, 400),
    recommended_pitch: cleanText(parsed.recommended_pitch, 400),
  };
}
