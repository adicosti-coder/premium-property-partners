// Knowledge Base pe regula de benchmark (decizie Adrian, 18 dec 2026).
//
// Regula: mediana colectată doar cu minimum 10 anunțuri curate, zonă și
// număr de camere exacte; altfel indicele extern
// (`timisoara_market_indices`), cu sursa numită; fără indice, null —
// Andrei nu primește nicio cifră de piață inventată sau din eșantion mic.
// Agențiile nu intră în mediane (seller_type agenție sau scor de suspiciune
// ≥ 85, pragul aprobat; proprietarul confirmat privat rămâne), nici
// anunțurile inactive, duplicatele sau suprafețele suspecte. Mediana e
// normalizată pe suprafață (€/mp), nu preț brut amestecat între camere.
//
// Același fragment ajunge pe toate canalele: voce (chunk-urile din
// `voice_agent_knowledge_chunks`), WhatsApp (`wa-andrei-reply`) și mesajul
// personalizat (`outreach-dispatch` prin `andreiListingMessagePrompt`).
// Modul pur (fără Deno), testat din src/lib/knowledgeBaseBenchmark.test.ts;
// singura funcție cu DB primește clientul ca parametru.

import { plausibleSurfaceSqm } from "./listingSurface.ts";

export const KB_MIN_SAMPLE = 10;
export const KB_AGENCY_SCORE_THRESHOLD = 85;

export interface KbListingRow {
  zone?: unknown;
  category?: unknown;
  price?: unknown;
  rooms?: unknown;
  size?: unknown;
  is_active?: unknown;
  duplicate_of?: unknown;
  seller_type?: unknown;
  agency_suspicion_score?: unknown;
  private_confirmed_at?: unknown;
}

export interface KbIndexRow {
  zone_key?: unknown;
  rooms?: unknown;
  sale_eur_sqm?: unknown;
  rent_eur_month?: unknown;
  source?: unknown;
}

export interface KbChunk {
  content: string;
  metadata: Record<string, unknown>;
  tags: string[];
  zone: string | null;
  listing_type: string | null;
  source: string;
  confidence: number;
}

/** „Complex Studențesc” → „complex-studentesc”; cheia exactă de zonă. */
export function normalizeZoneKey(zone: unknown): string {
  return String(zone ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * Harta de aliasuri pentru zone (Adrian, 18 dec 2026), aceeași grupare ca
 * în calculator (`matchUnifiedZone`): anunțurile colectate spun „Centru”,
 * „Cetate”, „Iosefin”, „Elisabetin” sau „Fabric”, indicele extern spune
 * „central” — fără alias, potrivirea exactă rata cifra. Aliasul grupează
 * doar numele aceleiași zone canonice; regula de benchmark rămâne:
 * minimum 10 curate, zonă canonică + camere exacte, altfel indice, altfel
 * null. Zonele fără alias rămân cheia lor exactă, niciodată altă zonă.
 */
export const KB_ZONE_ALIASES: Record<string, string> = {
  "centru": "central",
  "ultracentral": "central",
  "cetate": "central",
  "iosefin": "central",
  "elisabetin": "central",
  "fabric": "central",
  "nord-one": "nordone",
  "x-city": "xcity",
  "x-city-towers": "xcity",
  "calea-torontalului": "torontalului",
  "complexul-studentesc": "complex-studentesc",
  "fructus-plaza": "fructus",
};

/** Cheia canonică de zonă: normalizare + alias, ca în calculator. */
export function canonicalZoneKey(zone: unknown): string {
  const key = normalizeZoneKey(zone);
  return KB_ZONE_ALIASES[key] ?? key;
}

/** Toate cheile care înseamnă aceeași zonă canonică (pentru chunk-uri vechi). */
export function zoneKeyVariants(zone: unknown): string[] {
  const canonical = canonicalZoneKey(zone);
  if (!canonical) return [];
  const variants = Object.entries(KB_ZONE_ALIASES)
    .filter(([, target]) => target === canonical)
    .map(([alias]) => alias);
  return [canonical, ...variants];
}

const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

export function kbMedian(nums: number[]): number {
  if (!nums.length) return 0;
  const s = [...nums].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/**
 * Anunț curat pentru mediană: activ, fără duplicat, fără agenție (prag 85),
 * zonă + camere + suprafață plauzibilă + preț în intervalul categoriei,
 * €/mp plauzibil. Aceleași filtre ca Harta prețuri (PR #64).
 */
export function isCleanBenchmarkListing(r: KbListingRow): boolean {
  if (r.is_active === false) return false;
  if (r.duplicate_of) return false;
  const seller = String(r.seller_type ?? "");
  if (!r.private_confirmed_at && seller !== "privat") {
    if (seller === "agentie" || seller === "agency") return false;
    if (num(r.agency_suspicion_score) >= KB_AGENCY_SCORE_THRESHOLD) return false;
  }
  const category = String(r.category ?? "");
  if (category !== "vanzare" && category !== "inchiriere") return false;
  if (!normalizeZoneKey(r.zone)) return false;
  const rooms = num(r.rooms);
  if (!Number.isInteger(rooms) || rooms < 1 || rooms > 6) return false;
  const size = plausibleSurfaceSqm(rooms, num(r.size));
  if (!size || size < 15) return false;
  const price = num(r.price);
  const eurSqm = price / size;
  if (category === "vanzare") {
    if (price < 20000 || price > 1500000) return false;
    if (eurSqm <= 600 || eurSqm >= 6000) return false;
  } else {
    if (price < 150 || price > 5000) return false;
    if (eurSqm <= 3 || eurSqm >= 40) return false;
  }
  return true;
}

const fmt = (n: number) => Math.round(n).toLocaleString("ro-RO");
const roomsLabel = (rooms: number) => (rooms === 1 ? "1 cameră" : `${rooms} camere`);

/**
 * Chunk-urile de piață: întâi medianele colectate (≥10 curate, zonă+camere
 * exacte, per categorie), apoi indicele extern pentru zonele/camerele fără
 * mediană colectată. Fără niciuna dintre ele nu se generează chunk (null).
 */
export function buildBenchmarkChunks(listings: KbListingRow[], indices: KbIndexRow[]): KbChunk[] {
  const chunks: KbChunk[] = [];
  const groups = new Map<string, { zone: string; rooms: number; category: string; eurSqm: number[]; prices: number[] }>();
  for (const r of listings) {
    if (!isCleanBenchmarkListing(r)) continue;
    const zone = canonicalZoneKey(r.zone);
    const rooms = num(r.rooms);
    const category = String(r.category);
    const size = plausibleSurfaceSqm(rooms, num(r.size))!;
    const key = `${zone}|${rooms}|${category}`;
    if (!groups.has(key)) groups.set(key, { zone, rooms, category, eurSqm: [], prices: [] });
    const g = groups.get(key)!;
    g.eurSqm.push(num(r.price) / size);
    g.prices.push(num(r.price));
  }

  const covered = new Set<string>();
  for (const g of groups.values()) {
    if (g.eurSqm.length < KB_MIN_SAMPLE) continue; // sub prag: indice extern sau null
    covered.add(`${g.zone}|${g.rooms}|${g.category}`);
    const medSqm = Math.round(kbMedian(g.eurSqm));
    const medPrice = Math.round(kbMedian(g.prices));
    const zoneLabel = g.zone.replace(/-/g, " ");
    const content = g.category === "vanzare"
      ? `Piață vânzare, zona ${zoneLabel}, ${roomsLabel(g.rooms)} (Timișoara, anunțuri colectate de RealTrust, ultimele 180 de zile): preț median cerut ${fmt(medSqm)} €/mp, preț median ${fmt(medPrice)} €, pe ${g.eurSqm.length} anunțuri curate (fără agenții).`
      : `Piață închiriere, zona ${zoneLabel}, ${roomsLabel(g.rooms)} (Timișoara, anunțuri colectate de RealTrust, ultimele 180 de zile): chirie mediană cerută ${fmt(medPrice)} €/lună (${Math.round(kbMedian(g.eurSqm) * 10) / 10} €/mp), pe ${g.eurSqm.length} anunțuri curate (fără agenții).`;
    chunks.push({
      content,
      metadata: {
        tier: "listings", zone_key: g.zone, rooms: g.rooms, category: g.category,
        median_eur_sqm: medSqm, median_price_eur: medPrice,
        sample_size: g.eurSqm.length, min_sample: KB_MIN_SAMPLE, rooms_matched: true,
      },
      tags: ["market_stat", "benchmark", g.zone, g.category, `camere-${g.rooms}`],
      zone: g.zone,
      listing_type: g.category,
      source: "scraper_leads_aggregate",
      confidence: Math.min(1, g.eurSqm.length / 20),
    });
  }

  // Indicele extern, doar unde mediana colectată lipsește. rooms=0 în indice
  // înseamnă toate camerele; un chunk pe camere exacte din colectare acoperă
  // doar combinația lui, indicele rămâne pentru restul.
  for (const idx of indices) {
    const zone = canonicalZoneKey(idx.zone_key);
    if (!zone) continue;
    const rooms = num(idx.rooms);
    const sourceLabel = String(idx.source ?? "").trim();
    if (!sourceLabel) continue;
    const saleSqm = num(idx.sale_eur_sqm);
    if (saleSqm > 0 && !covered.has(`${zone}|${rooms}|vanzare`)) {
      chunks.push({
        content: `Indice extern vânzare, zona ${zone.replace(/-/g, " ")}${rooms > 0 ? `, ${roomsLabel(rooms)}` : ""} (Timișoara): ${fmt(saleSqm)} €/mp. Sursa: ${sourceLabel}. Eșantionul colectat pe zonă și camere exacte e sub pragul de ${KB_MIN_SAMPLE} anunțuri curate, deci se folosește indicele extern, nu o mediană proprie.`,
        metadata: {
          tier: "index", zone_key: zone, rooms, category: "vanzare",
          median_eur_sqm: Math.round(saleSqm), source_label: sourceLabel,
          min_sample: KB_MIN_SAMPLE, rooms_matched: rooms > 0,
        },
        tags: ["market_stat", "benchmark", "indice-extern", zone, "vanzare"],
        zone,
        listing_type: "vanzare",
        source: "benchmark_index",
        confidence: 0.8,
      });
    }
    const rent = num(idx.rent_eur_month);
    if (rent > 0 && !covered.has(`${zone}|${rooms}|inchiriere`)) {
      chunks.push({
        content: `Indice extern închiriere, zona ${zone.replace(/-/g, " ")}${rooms > 0 ? `, ${roomsLabel(rooms)}` : ""} (Timișoara): chirie de referință ${fmt(rent)} €/lună. Sursa: ${sourceLabel}. Eșantionul colectat pe zonă și camere exacte e sub pragul de ${KB_MIN_SAMPLE} anunțuri curate, deci se folosește indicele extern, nu o mediană proprie.`,
        metadata: {
          tier: "index", zone_key: zone, rooms, category: "inchiriere",
          median_price_eur: Math.round(rent), source_label: sourceLabel,
          min_sample: KB_MIN_SAMPLE, rooms_matched: rooms > 0,
        },
        tags: ["market_stat", "benchmark", "indice-extern", zone, "inchiriere"],
        zone,
        listing_type: "inchiriere",
        source: "benchmark_index",
        confidence: 0.8,
      });
    }
  }
  return chunks;
}

export interface KbFragmentQuery {
  zone?: unknown;
  rooms?: unknown;
  category?: unknown;
}

interface KbChunkLike {
  content?: unknown;
  zone?: unknown;
  listing_type?: unknown;
  metadata?: Record<string, unknown> | null;
}

/**
 * Fragmentul relevant pentru un anunț concret: mediana colectată pe zonă +
 * camere exacte întâi, apoi indicele extern pe zonă (camere exacte, apoi
 * toate camerele). Fără potrivire exactă de zonă întoarce null — Andrei nu
 * primește cifre din altă zonă și nu inventează.
 */
export function selectKnowledgeFragment(chunks: KbChunkLike[], q: KbFragmentQuery): string | null {
  const zone = canonicalZoneKey(q.zone);
  const rooms = num(q.rooms);
  const category = String(q.category ?? "");
  if (!zone || (category !== "vanzare" && category !== "inchiriere")) return null;
  const mine = chunks.filter((c) =>
    canonicalZoneKey(c.metadata?.zone_key ?? c.zone) === zone &&
    String(c.metadata?.category ?? c.listing_type ?? "") === category &&
    typeof c.content === "string" && c.content.trim().length > 0
  );
  const pick = (tier: string, wantRooms: number) =>
    mine.find((c) => c.metadata?.tier === tier && num(c.metadata?.rooms) === wantRooms);
  const chosen =
    (rooms > 0 ? pick("listings", rooms) : undefined) ??
    (rooms > 0 ? pick("index", rooms) : undefined) ??
    pick("index", 0);
  if (!chosen) return null;
  return [
    "CONTEXT DE PIAȚĂ VERIFICAT (singura cifră de piață pe care o poți folosi, cel mult una, doar dacă ajută conversația):",
    `- ${String(chosen.content).trim()}`,
    "Dacă proprietarul întreabă de unde e cifra, numește sursa din frază (anunțuri colectate de RealTrust sau indicele extern numit). Nu vorbi despre tranzacții reale, nu garanta preț, chirie, ocupare sau randament; randamentul se spune cel mult „până la 9,4% net” estimat.",
  ].join("\n");
}

/** Fragmentul din baza de date pentru anunțul concret; null la orice eșec. */
// deno-lint-ignore no-explicit-any
export async function fetchKnowledgeFragment(supabase: any, q: KbFragmentQuery): Promise<string | null> {
  const variants = zoneKeyVariants(q.zone);
  if (!variants.length) return null;
  try {
    const { data } = await supabase
      .from("voice_agent_knowledge_chunks")
      .select("content, zone, listing_type, metadata")
      .in("zone", variants)
      .limit(20);
    return selectKnowledgeFragment(data ?? [], q);
  } catch {
    return null;
  }
}
