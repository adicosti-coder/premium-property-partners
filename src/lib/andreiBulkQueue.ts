/** Reguli pentru selecția în masă „Trimite către Andrei”. */
import { isAgencyProspect, OUTREACH_MIN_SCORE } from "../../supabase/functions/_shared/ownerOutreachEligibility";

export interface AndreiQueueRow {
  phone_normalized: string | null;
  contact_phone: string | null;
  lifecycle_status: string | null;
  seller_type: string | null;
  andrei_queued_at: string | null;
  tags: string[] | null;
  category?: string | null;
  outreach_status?: string | null;
  // Semnale de agenție și scorul (regula: agențiile niciodată, doar particular cu scor > 60).
  lead_score?: number | null;
  agency_suspicion_score?: number | null;
  owner_sentiment?: string | null;
  prospect_type?: string | null;
  contact_name?: string | null;
  title?: string | null;
}

export function toRoE164(p?: string | null): string {
  const d = (p ?? "").replace(/\D/g, "").replace(/^0040/, "40");
  const n = d.startsWith("40") ? d : d.startsWith("0") ? `40${d.slice(1)}` : d;
  return n ? `+${n}` : "";
}

/** Motivul pentru care rândul nu poate fi trimis, sau null dacă e eligibil. */
export function andreiIneligibleReason(r: AndreiQueueRow): string | null {
  if (r.andrei_queued_at || (r.tags ?? []).includes("apelat-andrei")) return "Trimis la Andrei";
  if (r.outreach_status === "blocked_agency" || isAgencyProspect(r)) return "Agenție blocată";
  if (r.outreach_status) return "Trimis pe WhatsApp";
  const phone = toRoE164(r.phone_normalized || r.contact_phone);
  // Fără cifre salvate = numărul trebuie dezvăluit manual pe portal; nu intră în coadă.
  if (!/\d{6,}/.test(phone)) return "Necesită dezvăluire manuală";
  if (!/^\+407\d{8}$/.test(phone)) return "Telefon invalid";
  if (r.seller_type !== "privat") return "Neconfirmat";
  if (!(Number(r.lead_score ?? 0) > OUTREACH_MIN_SCORE)) return `Scor ≤ ${OUTREACH_MIN_SCORE}`;
  if (!["new", "callback"].includes(r.lifecycle_status ?? "")) return "Procesat";
  return null;
}

export function andreiScenario(category?: string | null): string {
  const c = (category ?? "").toLowerCase();
  if (c.includes("hotel")) return "Scenariu Preluare în Regim Hotelier";
  if (c.includes("rent") || c.includes("inchiri")) return "Scenariu Închiriere";
  return "Scenariu Vânzare";
}

/** Plafonul comun de prim contact (aceeași valoare ca pe server). */
export const ANDREI_DAILY_CAP = 10;

/** Sursele de prim contact din contorul comun (oglindă a FIRST_CONTACT_SOURCES de pe server). */
export const ANDREI_FIRST_CONTACT_SOURCES = [
  "owner_outreach_auto", "scraper", "auto_import", "auto_score", "publish_consent_request",
] as const;

/**
 * Decodifică entitățile HTML rămase în titlurile vechi colectate
 * (ex. „de &#238;nchir…” → „de închir…”). Doar afișare: textul decodat
 * trece prin React ca text, niciodată ca HTML.
 */
export function decodeHtmlEntities(text?: string | null): string {
  return String(text ?? "")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
}

/** Tipul anunțului pentru insignă și preț: închiriere are „/lună”, vânzarea nu. */
export function andreiListingKind(category?: string | null): "vânzare" | "închiriere" {
  const c = (category ?? "").toLowerCase();
  return c.includes("rent") || c.includes("inchiri") ? "închiriere" : "vânzare";
}

export interface AndreiDisplayRow extends AndreiQueueRow {
  id: string;
  zone?: string | null;
  rooms?: number | null;
  price?: number | null;
  surface?: number | null;
  created_at?: string | null;
}

/**
 * O singură definiție pentru cele trei liste ale ecranului: fiecare rând
 * intră într-una singură, deci contorul din tab este lungimea listei afișate.
 * „Trimiși” = deja plecat spre Andrei/WhatsApp; „Blocați” = restul motivelor.
 */
export function partitionAndreiRows<T extends AndreiQueueRow>(rows: T[]): {
  eligible: T[]; blocked: T[]; sent: T[];
} {
  const eligible: T[] = []; const blocked: T[] = []; const sent: T[] = [];
  for (const r of rows) {
    const reason = andreiIneligibleReason(r);
    if (!reason) eligible.push(r);
    else if (reason === "Trimis la Andrei" || reason === "Trimis pe WhatsApp") sent.push(r);
    else blocked.push(r);
  }
  return { eligible, blocked, sent };
}

/** Completitudinea faptelor de decizie (zonă, preț, suprafață, camere, telefon). */
export function andreiCompleteness(r: AndreiDisplayRow): number {
  return [r.zone, r.price, r.surface, r.rooms, r.phone_normalized || r.contact_phone]
    .filter((v) => v !== null && v !== undefined && v !== "").length;
}

/** Ordinea deciziei de contact: scor descrescător, apoi completitudine, apoi vechime (nou întâi). */
export function sortAndreiRows<T extends AndreiDisplayRow>(rows: T[]): T[] {
  return [...rows].sort((a, b) =>
    (Number(b.lead_score ?? 0) - Number(a.lead_score ?? 0))
    || (andreiCompleteness(b) - andreiCompleteness(a))
    || String(b.created_at ?? "").localeCompare(String(a.created_at ?? "")));
}

export interface AndreiRowGroup<T extends AndreiDisplayRow> {
  key: string;
  primary: T;
  duplicates: T[];
}

/**
 * Grupează duplicatele aceluiași proprietar (același telefon + preț + camere
 * + tip): pe ecran apare un singur card, cu numărul de duplicate afișat,
 * ca același apartament să nu fie selectat de două ori. Rândurile fără
 * telefon complet sau fără preț nu se grupează niciodată între ele.
 */
export function groupAndreiDuplicates<T extends AndreiDisplayRow>(rows: T[]): AndreiRowGroup<T>[] {
  const groups: AndreiRowGroup<T>[] = [];
  const byKey = new Map<string, AndreiRowGroup<T>>();
  for (const r of rows) {
    const tail = toRoE164(r.phone_normalized || r.contact_phone).replace(/\D/g, "").slice(-9);
    const key = tail.length === 9 && r.price
      ? `${tail}|${Math.round(r.price)}|${r.rooms ?? ""}|${andreiListingKind(r.category)}`
      : `row:${r.id}`;
    const existing = byKey.get(key);
    if (existing) existing.duplicates.push(r);
    else {
      const group = { key, primary: r, duplicates: [] as T[] };
      byKey.set(key, group);
      groups.push(group);
    }
  }
  return groups;
}

/** Capul rămas azi din contorul comun: trimise azi + deja în coadă, ca pe server. */
export function andreiCapRemaining(sentToday: number, pendingFirst: number, cap = ANDREI_DAILY_CAP): number {
  return Math.max(0, cap - Math.max(0, sentToday) - Math.max(0, pendingFirst));
}

/** Selecția se oprește la capul rămas; cap necunoscut (null) nu blochează, poarta rămâne serverul. */
export function andreiCanSelectMore(selectedCount: number, remaining: number | null): boolean {
  return remaining === null || selectedCount < remaining;
}

/** Începutul zilei Europe/Bucharest ca ISO UTC, pentru contorul „trimise azi”. */
export function bucharestDayStartIso(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Bucharest", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
  }).formatToParts(now);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour") % 24, get("minute"), get("second"));
  const offsetMs = asUtc - now.getTime();
  const midnightLocalAsUtc = Date.UTC(get("year"), get("month") - 1, get("day"));
  return new Date(midnightLocalAsUtc - offsetMs).toISOString();
}
