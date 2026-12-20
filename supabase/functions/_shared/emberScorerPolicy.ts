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

/**
 * Criteriile scorerului, sursă unică pentru prompt și gardă.
 * Diagnostic 20 dec 2026: vechile criterii însumau maxim 75
 * (30+20+15+10), deci un proprietar direct, pretabil hotelier, cu
 * telefon primea exact 60 și nu trecea pragul de contactare >60
 * fără semnale de urgență — criteriul cel mai rar. Scorurile proaspete
 * ale proprietarilor reali s-au oprit la 15/30/35/38/60, zero eligibili
 * noi. Rebalansat la sumă 100: proprietarul verificat cu telefon și
 * anunț complet trece pragul fără urgență (40+15+10=65), urgența și
 * potențialul hotelier rămân bonusuri care urcă în clasament.
 * Pragurile decise de Adrian nu se schimbă: contactare >60, agenție 85.
 */
export const SCORER_CRITERIA = {
  proprietarDirect: 40,
  pretabilHotelier: 20,
  urgenta: 15,
  dateContact: 15,
  anuntComplet: 10,
  copyAgentie: -25,
} as const;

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
  /** Clasificarea internă deja cunoscută (privat/agentie/de_verificat):
   * fără ea scorerul re-ghicea proprietarul din text și se contrazicea
   * (is_owner_direct=true cu sentiment „agentie”). Niciun date personale. */
  seller_type?: string | null;
  /** Suspiciunea de agenție 0-100 din clasificare; pragul 85 neschimbat. */
  agency_suspicion_score?: number | null;
  floor?: string | number | null;
  features?: string[] | null;
  images_count?: number | null;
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

const classificationLabel = (p: ScorerListingInput): string => {
  const suspicion = typeof p.agency_suspicion_score === "number"
    ? `, suspiciune agenție ${Math.max(0, Math.min(100, Math.round(p.agency_suspicion_score)))}/100`
    : "";
  if (p.seller_type === "privat") return `proprietar verificat${suspicion}`;
  if (p.seller_type === "agentie") return `agenție${suspicion}`;
  return `neverificat${suspicion}`;
};

/** Promptul scorerului, anonimizat: niciun nume de contact, telefon sau URL. */
export function buildEmberScorerPrompt(p: ScorerListingInput): string {
  const desc = cleanText(p.description, 600);
  const c = SCORER_CRITERIA;
  const features = (p.features ?? []).map((f) => cleanText(f, 40)).filter(Boolean).slice(0, 8);
  const schema =
    '{"lead_score":0,"category":"vanzare|inchiriere|hotelier","is_owner_direct":false,' +
    '"hotel_potential":0,"urgency_signals":[],"owner_sentiment":"presat|deschis|agentie|neutru",' +
    '"urgency_level":0,"reasoning":"1-2 propoziții","recommended_pitch":"sugestie de abordare"}';
  return `Anunț Timișoara → scor lead RealTrust.
${cleanText(p.title, 160) || "?"} | ${cleanText(p.zone || p.location, 80) || "?"} | ${p.price || "?"} ${cleanText(p.currency, 10) || "EUR"} | ${p.rooms || "?"}cam ${p.size || "?"}mp | an ${p.year_built || "?"} | etaj ${cleanText(p.floor, 10) || "?"} | ${cleanText(p.source_platform, 40) || "?"} | telefon: ${p.has_contact ? "da" : "nu"} | poze: ${p.images_count ?? "?"} | clasificare internă: ${classificationLabel(p)}${features.length ? ` | dotări: ${features.join(", ")}` : ""}
Descriere: ${desc || "-"}
Criterii, puncte parțiale permise, lead_score = suma lor (0-100): proprietar direct +${c.proprietarDirect} (clasificare „proprietar verificat” = puncte întregi; neverificat = parțial după semnalele din text; agenție = 0); pretabil hotelier +${c.pretabilHotelier} (centru sau complex nou, 1-3 camere, mobilat; mobilare nemenționată = jumătate din partea de mobilare, necunoscutul nu e absent); urgență/negociabil +${c.urgenta} (bonus: lipsa urgenței nu coboară un proprietar verificat cu telefon sub prag); date contact +${c.dateContact} (telefon: da), telefon: nu +0; anunț complet +${c.anuntComplet} (preț, suprafață, camere, poze; parțial proporțional cu ce lipsește); copy de agenție ${c.copyAgentie} doar cu semnale concrete (nume de agenție, comision, text-șablon pentru multe proprietăți) — un text îngrijit singur nu e copy de agenție.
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
