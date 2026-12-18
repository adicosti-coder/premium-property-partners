/**
 * Estimarea de vânzare, proiecția la 5 ani, intenția, pre-completarea din link și
 * mesajul WhatsApp ale calculatorului unificat. Funcții pure, testate.
 *
 * Preț €/mp în 3 niveluri: (1) mediana a minimum 10 anunțuri curate pe zona și camerele cerute, (2) tabelul de referință
 * `timisoara_market_indices` — ambele prin RPC-ul `get_calculator_sale_benchmark` —
 * și (3) `gridSaleBenchmark` — Indicele Imobiliare.ro, octombrie 2026.
 */
import { MANAGEMENT_POLICY } from "./managementPolicy";
import { PROPERTY_TYPES, type PropertyTypeValue } from "./ownerIncomeEstimate";
import { REFINEMENTS, refinementFactors, type Refinements } from "./calculatorRefinements";
import { isValidPropertySurface, matchUnifiedZone, type UnifiedZoneValue } from "./unifiedCalculator";

export type SaleTier = "listings" | "index" | "grid";
export interface SaleBenchmark { eurSqm: number; tier: SaleTier; sample?: number; source?: string; collectedSample?: number; minSample?: number; roomsMatched?: boolean }

/**
 * Ultimul nivel (folosit și pe /evaluare-gratuita): Indicele Imobiliare.ro, octombrie 2026,
 * prețuri cerute la vânzare în Timișoara, €/mp. Indicele e la nivel de oraș (fără defalcare pe cartiere),
 * deci aceeași valoare pentru toate zonele. Baza este fondul vechi; bifa „Bloc nou (după 2018)”
 * adaugă procentul aprobat. Nou, pentru referință: mediu 2.277, 2 camere 2.286, 3 camere 2.234 €/mp.
 */
export const SALE_INDEX_SOURCE = "Indicele Imobiliare.ro, octombrie 2026";
export const SALE_INDEX_EUR_SQM = {
  cityAverage: 1997,
  old: { average: 1951, rooms2: 1950, rooms3: 1927 },
  new: { average: 2277, rooms2: 2286, rooms3: 2234 },
} as const;

export function cityAverageSqm(): number {
  return SALE_INDEX_EUR_SQM.cityAverage;
}

/** €/mp din indicele Imobiliare.ro (fond vechi) după numărul de camere; zona nu schimbă valoarea. */
export function gridSaleBenchmark(_zone: UnifiedZoneValue | string, rooms?: number | null): SaleBenchmark {
  const o = SALE_INDEX_EUR_SQM.old;
  const eurSqm = rooms === 2 ? o.rooms2 : rooms != null && rooms >= 3 ? o.rooms3 : o.average;
  return { eurSqm, tier: "grid", source: SALE_INDEX_SOURCE };
}

/** Răspunsul RPC-ului devine nivelul 1/2; orice răspuns invalid cade pe grilă. */
export function resolveSaleBenchmark(rpc: unknown, zone: UnifiedZoneValue, rooms?: number | null): SaleBenchmark {
  const r = rpc as { eur_sqm?: unknown; tier?: unknown; sample?: unknown; source?: unknown; collected_sample?: unknown; min_sample?: unknown; rooms_matched?: unknown } | null;
  const eurSqm = Number(r?.eur_sqm);
  const eligibleListings = r?.rooms_matched === true && typeof r.sample === "number" && r.sample >= Math.max(10, Number(r.min_sample) || 10);
  if (r && (r.tier === "listings" || r.tier === "index") && (r.tier !== "listings" || eligibleListings) && Number.isFinite(eurSqm) && eurSqm >= 300 && eurSqm <= 8000) {
    return { eurSqm: Math.round(eurSqm), tier: r.tier, ...(typeof r.sample === "number" ? { sample: r.sample } : {}), ...(typeof r.source === "string" ? { source: r.source } : {}), ...(typeof r.collected_sample === "number" ? { collectedSample: r.collected_sample } : {}), ...(typeof r.min_sample === "number" ? { minSample: r.min_sample } : {}), ...(typeof r.rooms_matched === "boolean" ? { roomsMatched: r.rooms_matched } : {}) };
  }
  return gridSaleBenchmark(zone, rooms);
}

/** Factor pe tip, identic cu evaluarea gratuită; pensiunile, hotelurile și vilele de vacanță cer evaluare individuală. */
const SALE_TYPE_FACTOR: Partial<Record<PropertyTypeValue, number>> = {
  garsoniera: 1, "2-camere": 1, "3-camere": 1, penthouse: 1, "casa-vila": 1.1,
};

export function roomsForType(type: PropertyTypeValue): number | null {
  return type === "garsoniera" ? 1 : type === "2-camere" ? 2 : type === "3-camere" ? 3 : null;
}

export interface SaleEstimate { eurSqm: number; mid: number; min: number; max: number; tier: SaleTier }

const round500 = (v: number) => Math.round(v / 500) * 500;

/** Valoare de vânzare: €/mp × suprafață × bife (procente aprobate), interval ±8% ca evaluarea gratuită. */
export function estimateSale(b: SaleBenchmark | null, surface: number, type: PropertyTypeValue, refinements?: Refinements): SaleEstimate | null {
  const typeFactor = SALE_TYPE_FACTOR[type];
  if (!b || !typeFactor || !isValidPropertySurface(surface)) return null;
  const eurSqm = Math.round(b.eurSqm * typeFactor * refinementFactors(refinements).sale);
  const mid = round500(eurSqm * surface);
  return { eurSqm, mid, min: round500(mid * 0.92), max: round500(mid * 1.08), tier: b.tier };
}

/** Randament net anual = venit net lunar × 12 / valoarea de vânzare. */
export function annualNetYieldPct(netMonthly: number, saleValue: number): number | null {
  if (!(saleValue > 0) || !(netMonthly > 0)) return null;
  return Math.round(((netMonthly * 12) / saleValue) * 1000) / 10;
}

export const YIELD_RANGE = { min: 6.5, max: 9.4 } as const;
export type YieldDisplay = { kind: "exact"; value: number } | { kind: "above"; value: number } | { kind: "none" };
/** Afișare (decizie 13 dec 2026): până la 9,4% cifra exactă; peste, „până la 9,4%” + media istorică. `value` rămâne cifra calculată, neafișată. */
export function yieldDisplay(pct: number | null): YieldDisplay {
  if (pct === null || !Number.isFinite(pct)) return { kind: "none" };
  return pct > YIELD_RANGE.max ? { kind: "above", value: pct } : { kind: "exact", value: pct };
}

const pctText = (v: number, language: "ro" | "en") => (language === "ro" ? String(v).replace(".", ",") : String(v));

/** „7,6% net” sau „până la 9,4% net” + nota istorică separată, ca UI-ul să le afișeze una după alta. */
export function yieldTexts(d: YieldDisplay, language: "ro" | "en" = "ro"): { main: string; note: string | null } {
  const ro = language === "ro";
  if (d.kind === "none") return { main: ro ? "calcul individual" : "individual calculation", note: null };
  if (d.kind === "exact") return { main: `${pctText(d.value, language)}% net`, note: null };
  const main = ro ? `până la ${pctText(YIELD_RANGE.max, language)}% net` : `up to ${pctText(YIELD_RANGE.max, language)}% net`;
  const range = `${pctText(YIELD_RANGE.min, language)}% – ${pctText(YIELD_RANGE.max, language)}%`;
  return { main, note: ro ? `(media istorică a portofoliului: ${range})` : `(historical portfolio average: ${range})` };
}

/** Explicație afișată pe cardul de rezultat când estimarea individuală depășește media istorică a portofoliului. */
export function yieldAboveExplanation(language: "ro" | "en" = "ro"): string {
  const range = `${pctText(YIELD_RANGE.min, language)}% – ${pctText(YIELD_RANGE.max, language)}%`;
  return language === "ro"
    ? `De ce afișăm cel mult ${pctText(YIELD_RANGE.max, language)}%: calculul pentru acest apartament iese peste media istorică a portofoliului (${range}), dar este o estimare, nu o garanție de venit. El împarte venitul net estimat la valoarea de vânzare estimată din prețurile cerute în zonă; dacă prețul real al apartamentului e mai mare decât media zonei, randamentul scade. Media portofoliului include și luni slabe, perioade de lansare, renovări și unități cu tarife mai mici, pe care o simulare pentru un singur apartament nu le surprinde. Discutăm cifrele pe datele reale ale apartamentului tău.`
    : `Why we show at most ${pctText(YIELD_RANGE.max, language)}%: the calculation for this apartment comes out above the historical portfolio average (${range}), but it is an estimate, not an income guarantee. It divides the estimated net income by an estimated sale value based on asking prices in the area; if your apartment's real price is higher than the area average, the yield falls. The portfolio average also includes weak months, launch periods, renovations and lower-rate units that a single-apartment simulation does not capture. We review the figures with your apartment's real data.`;
}

export function yieldLabel(d: YieldDisplay, language: "ro" | "en" = "ro"): string {
  const t = yieldTexts(d, language);
  return t.note ? `${t.main} ${t.note}` : t.main;
}

export interface FiveYearProjection { years: number; saleToday: number; hotelTotal: number; classicTotal: number }
/** Fără creșteri de preț sau indexări presupuse: sumele de azi × 12 × ani. */
export function fiveYearProjection(input: { saleValue: number | null; hotelNetMonthly: number; classicRentMonthly: number; years?: number }): FiveYearProjection {
  const years = input.years ?? 5;
  return {
    years,
    saleToday: Math.max(0, Math.round(input.saleValue ?? 0)),
    hotelTotal: Math.max(0, Math.round(input.hotelNetMonthly * 12 * years)),
    classicTotal: Math.max(0, Math.round(input.classicRentMonthly * 12 * years)),
  };
}

export const INTENTS = [
  { value: "vanzare", ro: "Vreau să vând", en: "I want to sell" },
  { value: "hotelier", ro: "Administrare regim hotelier", en: "Short-term rental management" },
  { value: "chirie", ro: "Chirie clasică", en: "Long-term rent" },
  { value: "toate", ro: "Analizez toate variantele", en: "Comparing all options" },
] as const;
export type Intent = (typeof INTENTS)[number]["value"];

export type LeadCalculatorEvent = "lead_calculator_vanzare" | "lead_calculator_hotelier" | "lead_calculator_chirie";
/** Un singur eveniment per cerere; „toate” se raportează ca hotelier (serviciul principal). */
export function leadEventForIntent(intent: Intent, v: { saleValue: number | null; hotelNetMonthly: number; classicRentMonthly: number }): { event: LeadCalculatorEvent; value: number } {
  if (intent === "vanzare") return { event: "lead_calculator_vanzare", value: Math.round(v.saleValue ?? 0) };
  if (intent === "chirie") return { event: "lead_calculator_chirie", value: Math.round(v.classicRentMonthly * 12) };
  return { event: "lead_calculator_hotelier", value: Math.round(v.hotelNetMonthly * 12) };
}

const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

export interface CalculatorPrefill { zone?: UnifiedZoneValue; type?: PropertyTypeValue; surface?: number; name?: string; intent?: Intent }
/** Pre-completare din link outbound: ?zona=&camere=&mp=&nume=&intentie= (valori invalide ignorate). */
export function parseCalculatorPrefill(search: string): CalculatorPrefill {
  const q = new URLSearchParams(search);
  const out: CalculatorPrefill = {};
  const zona = q.get("zona");
  if (zona && zona.length <= 60) {
    const z = matchUnifiedZone(zona.replace(/[-_]+/g, " ")) ?? matchUnifiedZone(zona);
    if (z) out.zone = z;
  }
  const camere = fold(q.get("camere") ?? "");
  if (camere) {
    const exact = PROPERTY_TYPES.find((t) => t.value === camere);
    if (exact) out.type = exact.value;
    else if (/^(1|garsonier.*|studio)$/.test(camere)) out.type = "garsoniera";
    else if (camere === "2") out.type = "2-camere";
    else if (/^([3-9]|3\+|4\+)$/.test(camere)) out.type = "3-camere";
  }
  const mp = Number(q.get("mp"));
  if (isValidPropertySurface(mp)) out.surface = mp;
  const nume = (q.get("nume") ?? "").trim().replace(/\s+/g, " ");
  if (nume.length >= 2 && nume.length <= 40 && /^[\p{L}][\p{L} .'-]*$/u.test(nume)) out.name = nume;
  const intentie = fold(q.get("intentie") ?? "");
  const intentAlias: Record<string, Intent> = { vanzare: "vanzare", vand: "vanzare", vinde: "vanzare", hotelier: "hotelier", administrare: "hotelier", "regim-hotelier": "hotelier", chirie: "chirie", inchiriere: "chirie", toate: "toate" };
  if (intentAlias[intentie]) out.intent = intentAlias[intentie];
  return out;
}

const REFINEMENT_TIPS: Record<keyof Refinements, { ro: string; en: string }> = {
  parking: { ro: "Un loc de parcare inclus în ofertă: +5% la prețul de vânzare, +3% la tariful pe noapte.", en: "Include a parking space: +5% sale price, +3% nightly rate." },
  newBuild: { ro: "Pune în valoare anul construcției în anunț, dacă blocul e după 2018: +7% la vânzare, +5% la tarif.", en: "Highlight the build year if after 2018: +7% sale, +5% nightly rate." },
  heatingAc: { ro: "Centrală proprie și aer condiționat: +2% la vânzare, +4% la tariful pe noapte.", en: "Own boiler and air conditioning: +2% sale, +4% nightly rate." },
  furnished: { ro: "Mobilare completă și electrocasnice moderne: +3% la vânzare, +8% la tarif și ocupare mai bună.", en: "Full modern furnishing: +3% sale, +8% nightly rate and better occupancy." },
};

/** 2–3 recomandări: întâi cele din analiza foto AI, apoi bifele încă nebifate, după impactul pe tarif. */
export function buildOptimizationTips(refinements: Refinements, aiRecommendations: unknown, language: "ro" | "en" = "ro"): string[] {
  const ai = Array.isArray(aiRecommendations)
    ? aiRecommendations.filter((t): t is string => typeof t === "string").map((t) => t.replace(/\s+/g, " ").trim()).filter((t) => t.length >= 8 && t.length <= 220).slice(0, 2)
    : [];
  const missing = [...REFINEMENTS].filter((r) => !refinements[r.key]).sort((a, b) => b.nightly - a.nightly).map((r) => REFINEMENT_TIPS[r.key][language]);
  return [...ai, ...missing].slice(0, 3);
}

export interface WhatsappSummary {
  name?: string;
  locationSummary: string;
  surface: number;
  intentLabel: string;
  sale: SaleEstimate | null;
  classicRent: number;
  netMin: number;
  netMax: number;
  nightlyRate: number;
  occupancy: number;
  refinements: string[];
  photoScore?: number | null;
}

const eur = (n: number) => `${Math.round(n).toLocaleString("ro-RO")} €`;

export function buildCalculatorWhatsappMessage(s: WhatsappSummary): string {
  return [
    s.name ? `Salut, sunt ${s.name}. Am folosit calculatorul RealTrust:` : "Salut! Am folosit calculatorul RealTrust:",
    "",
    s.locationSummary,
    `🏠 Suprafață: ${s.surface} mp`,
    `🎯 Intenție: ${s.intentLabel}`,
    s.refinements.length ? `• Dotări: ${s.refinements.join(", ")}` : null,
    s.photoScore != null ? `• Scor foto AI: ${s.photoScore}/100` : null,
    "",
    "📊 Estimări:",
    s.sale ? `• Valoare de vânzare: ${eur(s.sale.min)} – ${eur(s.sale.max)} (~${s.sale.eurSqm.toLocaleString("ro-RO")} €/mp)` : "• Valoare de vânzare: evaluare individuală",
    `• Chirie clasică: ~${eur(s.classicRent)}/lună`,
    `• Venit net regim hotelier: ${eur(s.netMin)} – ${eur(s.netMax)}/lună (după administrare ${Math.round(MANAGEMENT_POLICY.commissionMin * 100)}–${Math.round(MANAGEMENT_POLICY.commissionMax * 100)}% + TVA din încasările nete Booking/Airbnb; utilități la proprietar, impozit ilustrativ 7% inclus; înainte de TVA pe comision)`,
    `• Scenariu: ~${s.nightlyRate} €/noapte, ocupare ${Math.round(s.occupancy * 100)}%`,
    "",
    "Aș vrea o discuție scurtă ca să rafinăm cifrele.",
  ].filter((l) => l !== null).join("\n");
}

/** /evaluare-gratuita: same-room eligible median, else the zone external index, then existing city fallback. */
export function pickNeighborhoodBenchmark(own: unknown, calculatorZone: unknown, rooms?: number | null): SaleBenchmark {
  for (const candidate of [own, calculatorZone]) {
    const b = resolveSaleBenchmark(candidate, "alta-zona", rooms);
    if (b.tier !== "grid") return b;
  }
  return gridSaleBenchmark("alta-zona", rooms);
}

/** Sursa afișată lângă estimare. */
export function saleBenchmarkSourceText(b: SaleBenchmark, language: "ro" | "en" = "ro"): string {
  if (b.tier === "listings") {
    const n = b.sample;
    return language === "en"
      ? `median of ${n ? `${n} ` : ""}sale listings collected by RealTrust in the last 180 days`
      : `mediana a ${n ? `${n} ` : ""}anunțuri de vânzare colectate de RealTrust în ultimele 180 de zile`;
  }
  if (b.tier === "index") return b.source ?? (language === "en" ? "External zone index" : "Indice extern al zonei");
  return language === "en" ? "Imobiliare.ro index, October 2026 (asking prices, Timișoara)" : `${SALE_INDEX_SOURCE} (prețuri cerute, Timișoara)`;
}
