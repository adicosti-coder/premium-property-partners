// Mirror of the DB trigger public.prospect_data_quality() (migrations 0193/0194).
// The trigger is the final authority on every insert/update; this module lets
// ingestion code reject obvious non-listings before spending work on them and
// gives unit tests for the rules. Keep both in sync.

export type ProspectCategory = "vanzare" | "inchiriere" | "hotelier";
export type QualityStatus = "ok" | "incomplete" | "review" | "stale" | "agency" | "duplicate" | "junk";

export const TITLE_MAX_CHARS = 500; // technical cap, never adds an ellipsis
export const MEDIAN_MIN_SAMPLE = 10;
export const STALE_DAYS = 90;
export const DISABLED_SOURCES_FALLBACK = ["BursaImobiliara.ro", "Facebook Marketplace", "Grupuri Facebook", "Facebook"];

export const RANGES: Record<ProspectCategory, { price: [number, number]; size: [number, number]; ppsqm: [number, number] | null }> = {
  vanzare: { price: [10_000, 3_000_000], size: [12, 1000], ppsqm: [300, 8000] },
  inchiriere: { price: [100, 10_000], size: [10, 1000], ppsqm: [1, 80] },
  hotelier: { price: [10, 20_000], size: [10, 1000], ppsqm: null },
};

const norm = (s: string) =>
  (s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ş/g, "s").replace(/ţ/g, "t").trim();

const NAMED_HTML_ENTITIES: Record<string, string> = {
  quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " ", ensp: " ", emsp: " ", thinsp: " ",
  euro: "€", middot: "·", ndash: "–", mdash: "—", hellip: "…", deg: "°", sup2: "²", sup3: "³",
  times: "×", plusmn: "±", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", bdquo: "„",
  acirc: "â", Acirc: "Â", icirc: "î", Icirc: "Î", abreve: "ă", Abreve: "Ă",
  scedil: "ș", Scedil: "Ș", tcedil: "ț", Tcedil: "Ț", scaron: "ș", Scaron: "Ș",
  aacute: "á", Aacute: "Á", eacute: "é", Eacute: "É", ouml: "ö", Ouml: "Ö", uuml: "ü", Uuml: "Ü",
};

/**
 * Decodifică entitățile HTML la colectare, nu doar la afișare: portalurile
 * trimit titluri ca „de &#238;nchir…” sau dublu-codate „&amp;#238;nchir…”,
 * iar textul salvat trebuie să fie cel real (căutare, clasificare, mesaje).
 * Două treceri, mărginite: a doua prinde dubla codare, fără buclă infinită.
 * Codurile numerice invalide rămân ca atare, nu aruncă.
 */
export function decodeHtmlEntities(raw: string | null | undefined): string {
  let text = String(raw ?? "");
  for (let pass = 0; pass < 2; pass++) {
    const before = text;
    text = text
      .replace(/&#x([0-9a-f]+);/gi, (m, h) => {
        const cp = parseInt(h, 16);
        return cp > 0 && cp <= 0x10ffff && !(cp >= 0xd800 && cp <= 0xdfff) ? String.fromCodePoint(cp) : m;
      })
      .replace(/&#(\d+);/g, (m, n) => {
        const cp = Number(n);
        return cp > 0 && cp <= 0x10ffff && !(cp >= 0xd800 && cp <= 0xdfff) ? String.fromCodePoint(cp) : m;
      })
      .replace(/&([A-Za-z][A-Za-z0-9]+);/g, (m, name) => NAMED_HTML_ENTITIES[name] ?? m)
      .replace(/&amp;/gi, "&");
    if (text === before) break;
  }
  return text;
}


// Limbaj de vânzător privat („Proprietar…", „Persoană fizică", „fără
// comision", „fără agenție") nu are ce căuta în titlul public al ofertei
// preluate — oferta e prezentată de RealTrust. Semnalele de proprietar se
// calculează din textul brut înainte de salvare, deci curățarea titlului
// salvat nu slăbește clasificarea. Oglindă a src/lib/publicListingText.ts.
const PROPRIETAR = String.raw`proprietar(?:i|ul|ului|a|ei|ele)?`;
const COMISION = String.raw`comision(?:ul|ului|e|a)?`;
const AGENTIE = String.raw`agen[tțţ]i(?:e|a|ei|i|ile|ilor)`;

const PHRASE_PATTERNS: Array<[RegExp, string]> = [
  // Paranteze care conțin doar limbaj de vânzător: „(proprietar, fără comision)"
  [new RegExp(String.raw`\(\s*[^)]*(?:${PROPRIETAR}|persoan[aă]\s+fizic[aă]|f[aă]r[aă]\s+${COMISION})[^)]*\)`, "gi"), " "],
  // „proprietar vând / închiriez" → verbul rămâne
  [new RegExp(String.raw`\b${PROPRIETAR}\s+(v[aâ]nd|vinde|închiriez|inchiriez|închiriaz[aă]|inchiriaza)\b`, "gi"), "$1"],
  // „direct de proprietar", „de la proprietar", „sunt proprietar"
  [new RegExp(String.raw`\b(?:direct\s+)?(?:de\s+la|de|c[aă]tre|sunt|suntem|este)\s+${PROPRIETAR}\b`, "gi"), " "],
  [/\bpersoan[aă]\s+fizic[aă](?![a-zăâîșț])/gi, " "],
  [/\bpers\.?\s+fizic[aă](?![a-zăâîșț])/gi, " "],
  [new RegExp(String.raw`\bf[aă]r[aă]\s+(?:niciun\s+|nici\s+un\s+)?${COMISION}\b`, "gi"), " "],
  // „Comision proprietar: 0%", „Comision: 0%", „comision de 0%" — echivalent „fără comision"
  [new RegExp(String.raw`\b${COMISION}(?:\s+(?:${PROPRIETAR}|chiria[sș]|v[aâ]nz[aă]tor|cump[aă]r[aă]tor))?\s*[:\-–—]?\s*(?:de\s*)?0\s*%`, "gi"), " "],
  [new RegExp(String.raw`\b0\s*%\s*${COMISION}(?:\s+${PROPRIETAR})?\b`, "gi"), " "],
  [new RegExp(String.raw`\bnu\s+(?:percep|percepem|se\s+percepe)\s+${COMISION}\b`, "gi"), " "],
  [new RegExp(String.raw`\bf[aă]r[aă]\s+${AGENTIE}\b`, "gi"), " "],
  [new RegExp(String.raw`\bnu\s+(?:sunt|suntem)\s+${AGENTIE}\b`, "gi"), " "],
  [new RegExp(String.raw`\bnu\s+colabor[aă]m\s+cu\s+${AGENTIE}\b`, "gi"), " "],
  // Cuvântul rămas singur, oriunde în text
  [new RegExp(String.raw`\b${PROPRIETAR}\b`, "gi"), " "],
];

function cleanupTitlePunctuation(text: string): string {
  return text
    .replace(/\(\s*\)/g, " ")
    .replace(/[ \t]+([,.;:!?])/g, "$1")
    .replace(/([,;:])(?:\s*[,;:])+/g, "$1")
    .replace(/,\s*([.!?])/g, "$1")
    .replace(/([.!?])\s*\.+/g, "$1")
    .replace(/([.!?])\s*,\s*/g, "$1 ")
    .replace(/(^|\n)\s*[,;:\-–—|·]\s*/g, "$1")
    .replace(/\s*[,;:\-–—|·]\s*($|\n)/g, "$1")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/(^|\n)[ \t]*[.!?]+[ \t]*/g, "$1")
    .replace(/ \n/g, "\n")
    .trim();
}

const capitalizeFirst = (text: string) =>
  text ? text.charAt(0).toUpperCase() + text.slice(1) : text;


export function stripSellerMarketingText(raw: string | null | undefined): string {
  let text = String(raw ?? "");
  for (const [pattern, replacement] of PHRASE_PATTERNS) {
    text = text.replace(pattern, replacement);
  }
  text = cleanupTitlePunctuation(text);
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}

export function cleanTitle(raw: string | null | undefined): string {
  return stripSellerMarketingText(decodeHtmlEntities(raw).replace(/\s+/g, " ")).slice(0, TITLE_MAX_CHARS);
}

/** Text liber salvat la colectare (descriere, locație, nume): decodat, fără cap de titlu. */
export function cleanCollectedText(raw: string | null | undefined): string {
  return decodeHtmlEntities(raw).replace(/[ \t]+/g, " ").trim();
}

const DETAIL_RE = /(\/d\/oferta\/|storia\.ro\/ro\/oferta\/|imobiliare\.ro\/oferta|\/anunt\/[^?#]+\.html|bursaimobiliara\.ro\/.+-\d+\.html|homezz\.ro\/[a-z0-9-]+-\d{5,}\.html|anuntul\.ro\/anunt-|facebook\.com\/marketplace\/item\/\d+|facebook\.com\/groups\/[^/]+\/(posts|permalink)\/|imobiliare\.ro\/[^?#]*-\d{6,})/;

export function isDetailUrl(url: string): boolean { return DETAIL_RE.test((url || "").toLowerCase()); }
export function isSearchUrl(url: string): boolean {
  const u = (url || "").toLowerCase();
  return /(bing\.com\/ck\/|google\.[a-z.]+\/(search|url)|duckduckgo\.com|storia\.ro\/ro\/rezultate\/|\/q-[^/?#]+\/?($|\?))/.test(u)
    || (u.includes("publi24.ro/anunturi/") && !u.includes("/anunt/"))
    || (u.includes("olx.ro") && !u.includes("/d/oferta/"));
}

const ZONE_MAP: Record<string, string> = {
  "sagului": "Calea Șagului", "calea sagului": "Calea Șagului",
  "complexul studentesc": "Complex Studențesc", "complex studentesc": "Complex Studențesc",
  "circumvalatiunii": "Circumvalațiunii",
  "aradului": "Calea Aradului", "calea aradului": "Calea Aradului",
  "mosnita": "Moșnița", "kuncz": "Kuntz", "kuntz": "Kuntz",
  "centru": "Centru", "cetate": "Cetate", // never merged
};

export function canonicalZone(raw: string | null | undefined): string | null {
  if (!raw || !raw.trim()) return null;
  const n = norm(raw.replace(/[-_]+/g, " ")).replace(/\s+/g, " ").replace(/^(zona|cartierul|cartier)\s+/, "");
  return ZONE_MAP[n] ?? raw.trim();
}

export interface ProspectInput {
  title?: string | null; source_url?: string | null; source_platform?: string | null;
  category?: ProspectCategory | null; price?: number | null; size?: number | null; rooms?: number | null;
  zone?: string | null; phone_normalized?: string | null; duplicate_of?: string | null;
  last_seen_at?: string | Date | null; scraped_at?: string | Date | null;
  seller_type?: string | null; private_confirmed_at?: string | Date | null; phone_blocklisted?: boolean;
}
export const AGENCY_EXCLUSION_REASON = "agenție — exclus din catalog";
// Owner policy (13 Dec 2026): private owners only. Mirrors SQL prospect_agency_excluded():
// a clear agency classification or a blocklisted phone, never over a private classification/confirmation.
export function isAgencyExcluded(row: Pick<ProspectInput, "seller_type" | "private_confirmed_at" | "phone_blocklisted">): boolean {
  const st = row.seller_type ?? "";
  return !row.private_confirmed_at && st !== "privat" && (st === "agentie" || st === "agency" || row.phone_blocklisted === true);
}
export interface QualityResult {
  status: QualityStatus; flags: string[]; price: number | null; size: number | null; rooms: number | null;
  pricePerSqm: number | null; zone: string | null; medianEligible: boolean;
}

export function assessProspect(row: ProspectInput, opts: { disabledSources?: string[]; now?: Date; isInsert?: boolean } = {}): QualityResult {
  const junk: string[] = []; const flags: string[] = [];
  const t = row.title ?? ""; const tn = norm(t); const u = (row.source_url ?? "").toLowerCase();
  const cat: ProspectCategory = row.category ?? "vanzare"; const r = RANGES[cat];
  const disabled = opts.disabledSources ?? DISABLED_SOURCES_FALLBACK;
  if (opts.isInsert !== false && row.source_platform && disabled.includes(row.source_platform)) junk.push("source_disabled");
  const detail = isDetailUrl(u);
  if (/\{[^}]*:[^}]*;?\s*\}/.test(t) || /^\s*\.css-/.test(t) || /<\s*\/?\s*(div|span|style|script|html|a|img|p)\b/i.test(t)) junk.push("css_html_title");
  if (tn.length <= 40 && (/^(youtube|roblox|bing|outlook|facebook|google|instagram|tiktok|linkedin|gmail|yahoo|microsoft|cudominer|sign in|log in|login)([^a-z].*)?$/.test(tn)
      || /^(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)*\.(ro|com|eu|net|org|io|info)$/.test(tn))) junk.push("site_name_title");
  if (isSearchUrl(u) && !detail) junk.push("search_results_url");
  if (/(anunturi, oferte, preturi|anunturi gratuite - olx|\| storia\.ro$|- publi24\.ro$|• olx\.ro$)/.test(tn)
      || /^(apartamente|garsoniere|case|imobile|proprietati)( (cu )?[0-9] camere)? de (vanzare|inchiriat)/.test(tn)) {
    if (detail) flags.push("generic_title_on_detail_url"); else junk.push("results_page_title");
  }
  if (/\.pdf($|[?#])/.test(u) || /(^|[^a-z])(hcl|hotararea consiliului)([^a-z]|$)/.test(tn)) junk.push("pdf_or_hcl");
  if (cat === "vanzare" && /^(vand |vanzare |de vanzare |ofer |proprietar vand )?(teren|parcela|lot de)/.test(tn)) {
    if (/(apartament|garsonier|casa|vila|duplex)/.test(tn)) flags.push("land_or_house_ambiguous"); else junk.push("land_in_apartment_sale");
  }

  let price = row.price ?? null; let size = row.size ?? null; let rooms = row.rooms ?? null;
  if (price != null && size != null && Math.abs(price - size) < 1) { price = null; size = null; flags.push("size_equals_price"); }
  if (price != null && (price < r.price[0] || price > r.price[1])) {
    flags.push(cat === "vanzare" && price >= 300 && price <= 8000 ? "price_looks_per_sqm" : "price_out_of_range"); price = null;
  }
  if (size != null && rooms != null && size <= 10 && size === rooms) { size = null; flags.push("size_equals_rooms"); }
  if (size != null && (size < r.size[0] || size > r.size[1])) { size = null; flags.push("size_out_of_range"); }
  if (size != null && size > 300 && cat !== "hotelier" && /(apartament|garsonier|camere)/.test(tn) && !/(casa|vila|cladire|imobil)/.test(tn)) flags.push("size_large_for_apartment");
  if (rooms != null && (rooms < 1 || rooms > 15)) { rooms = null; flags.push("rooms_out_of_range"); }
  let pricePerSqm: number | null = null;
  if (r.ppsqm && price != null && size != null && size > 0) {
    pricePerSqm = Math.round(price / size);
    if (pricePerSqm < r.ppsqm[0] || pricePerSqm > r.ppsqm[1]) { pricePerSqm = null; flags.push("ppsqm_out_of_range"); }
  }
  const zone = canonicalZone(row.zone);
  if (!zone) flags.push("zone_unknown");
  if (row.duplicate_of) flags.push("duplicate");
  const seen = row.last_seen_at ?? row.scraped_at;
  const now = opts.now ?? new Date();
  if (seen && now.getTime() - new Date(seen).getTime() > STALE_DAYS * 86_400_000) flags.push("stale_90d");
  const agency = isAgencyExcluded(row);
  if (agency) flags.push("agency_excluded");

  const REVIEW = ["generic_title_on_detail_url", "land_or_house_ambiguous", "size_large_for_apartment", "ppsqm_out_of_range",
    "size_equals_price", "price_looks_per_sqm", "price_out_of_range", "size_equals_rooms", "size_out_of_range"];
  const status: QualityStatus = junk.length ? "junk" : flags.includes("duplicate") ? "duplicate" : flags.includes("stale_90d") ? "stale" : agency ? "agency"
    : flags.some((f) => REVIEW.includes(f)) ? "review" : price == null || size == null || !zone ? "incomplete" : "ok";
  return { status, flags: [...junk, ...flags], price, size, rooms, pricePerSqm, zone, medianEligible: status === "ok" && pricePerSqm != null };
}

/** Same shape as the DB key for rows without a phone. */
export async function titleDedupKey(category: ProspectCategory, title: string, price: number, size: number): Promise<string> {
  const base = norm(title).replace(/[^a-z0-9]+/g, "");
  const buf = await crypto.subtle.digest("MD5" as AlgorithmIdentifier, new TextEncoder().encode(base)).catch(() => null);
  const hex = buf ? [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("") : base;
  return `t|${category}|${hex}|${Math.round(price)}|${Math.round(size / 5) * 5}`;
}

export function phoneDedupKey(phone: string, zoneKey: string, rooms: number | null, size: number | null): string {
  return `${phone}|${zoneKey}|${rooms ?? 0}|${size == null ? 0 : Math.round(size / 5) * 5}`;
}

export interface DuplicateCandidate {
  phone?: string | null; price?: number | null; rooms?: number | null;
  zone?: string | null; category?: string | null; size?: number | null;
}

/**
 * Cheia duplicatului la colectare, dincolo de URL-ul exact: același
 * proprietar (ultimele 9 cifre), același preț, aceleași camere, aceeași
 * zonă și aceeași categorie = același apartament republicat (ex. cele două
 * rânduri Iosefin, 2 camere, 98.000 €, pe URL-uri diferite). Fără oricare
 * dintre fapte cheia e null — nu ghicim un duplicat din date incomplete.
 */
export function prospectDuplicateKey(row: DuplicateCandidate): string | null {
  const tail = String(row.phone ?? "").replace(/\D/g, "").slice(-9);
  const zone = canonicalZone(row.zone);
  const category = String(row.category ?? "").toLowerCase().trim();
  if (tail.length !== 9 || !row.price || row.price <= 0 || !row.rooms || !zone || !category) return null;
  return `${tail}|${Math.round(row.price)}|${row.rooms}|${norm(zone)}|${category}`;
}

/**
 * Același duplicat, cu suprafața ca martor negativ: dacă ambele suprafețe
 * sunt cunoscute și diferă clar, sunt apartamente diferite ale aceluiași
 * proprietar, nu republicări — nu le contopim.
 */
export function isSameProspectDuplicate(a: DuplicateCandidate, b: DuplicateCandidate): boolean {
  const ka = prospectDuplicateKey(a);
  if (!ka || ka !== prospectDuplicateKey(b)) return false;
  if (a.size && b.size && Math.abs(a.size - b.size) > 2) return false;
  return true;
}

/** Median source rule: collected only with >= MEDIAN_MIN_SAMPLE clean rows matching the requested rooms, else external index. */
export function pickMedianSource(cleanPpsqm: number[], indexEurSqm: number | null, roomsMatched: boolean) {
  if (roomsMatched && cleanPpsqm.length >= MEDIAN_MIN_SAMPLE) {
    const s = [...cleanPpsqm].sort((a, b) => a - b); const m = s.length / 2;
    const med = s.length % 2 ? s[Math.floor(m)] : (s[m - 1] + s[m]) / 2;
    return { eurSqm: Math.round(med), source: "collected" as const, n: s.length };
  }
  return { eurSqm: indexEurSqm, source: "external_index" as const, n: cleanPpsqm.length };
}

/** Reads the explicit source switch; falls back to the audited list when the table is unreachable. */
export async function loadDisabledSources(supabase: { from: (t: string) => any }): Promise<string[]> {
  try {
    const { data, error } = await supabase.from("prospect_ingest_sources").select("source_platform").eq("ingest_enabled", false);
    if (error || !data) return DISABLED_SOURCES_FALLBACK;
    return data.map((r: { source_platform: string }) => r.source_platform);
  } catch { return DISABLED_SOURCES_FALLBACK; }
}
