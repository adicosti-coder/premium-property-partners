// Deduplicare între surse + semnal de scădere de preț — modul pur, testat.
// Reguli (decizia lui Adrian, 17.12.2026): același apartament pe mai multe
// portaluri apare o singură dată în coadă, cu datele cele mai complete,
// reversibil și cu jurnal. Niciun mesaj spre proprietari.

export interface DedupRow {
  id: string;
  source_platform?: string | null;
  source_url?: string | null;
  dedup_key?: string | null;
  duplicate_of?: string | null;
  contact_phone?: string | null;
  phone_normalized?: string | null;
  zone?: string | null;
  location?: string | null;
  rooms?: number | null;
  size?: number | null;
  price?: number | null;
  images?: unknown;
  created_at?: string | null;
  last_seen_at?: string | null;
  is_active?: boolean | null;
}

export function phoneTail(row: DedupRow): string {
  const digits = (row.phone_normalized || row.contact_phone || "").replace(/\D/g, "");
  return digits.length >= 9 ? digits.slice(-9) : "";
}

export function completeness(row: DedupRow): number {
  let score = 0;
  if (phoneTail(row)) score += 30;
  if (row.price) score += 20;
  if (row.size) score += 15;
  if (row.zone || row.location) score += 15;
  if (row.rooms) score += 10;
  if (Array.isArray(row.images) && row.images.length > 0) score += 10;
  return score;
}

function normZone(row: DedupRow): string {
  return (row.zone || row.location || "")
    .toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

// Cheie de încredere mare: același telefon + camere + suprafață apropiată.
// Fără telefon NU marcăm automat duplicate (risc de apartamente diferite
// în același bloc); acelea rămân doar grupare vizuală probabilă.
export function strongKey(row: DedupRow): string | null {
  const phone = phoneTail(row);
  if (!phone || !row.rooms) return null;
  const sizeBand = row.size ? Math.round(row.size / 5) * 5 : 0;
  return `${phone}|${normZone(row)}|${row.rooms}|${sizeBand}`;
}

export interface DedupGroup {
  key: string;
  primary: DedupRow;
  variants: DedupRow[];
}

export function groupDuplicates(rows: DedupRow[]): DedupGroup[] {
  const byKey = new Map<string, DedupRow[]>();
  for (const row of rows) {
    if (row.duplicate_of) continue;
    const key = strongKey(row);
    if (!key) continue;
    const arr = byKey.get(key) ?? [];
    arr.push(row);
    byKey.set(key, arr);
  }
  const groups: DedupGroup[] = [];
  for (const [key, arr] of byKey) {
    // Doar între surse diferite sau URL-uri diferite: același anunț
    // re-colectat de pe același portal e treaba colectorului.
    const sources = new Set(arr.map((r) => r.source_platform || r.source_url || r.id));
    if (arr.length < 2 || sources.size < 2) continue;
    const ordered = [...arr].sort((a, b) =>
      completeness(b) - completeness(a) ||
      String(a.created_at || "").localeCompare(String(b.created_at || "")));
    groups.push({ key, primary: ordered[0], variants: ordered.slice(1) });
  }
  return groups;
}

export interface JournalEntry {
  batch: string;
  listing_id: string;
  field: string;
  old_value: unknown;
  new_value: unknown;
  from_listing_id: string | null;
}

// Plan reversibil: variantele primesc duplicate_of=primary (fără ștergere,
// fără is_active=false forțat), iar primarul își completează câmpurile
// lipsă din variante. Fiecare schimbare are intrare de jurnal; anularea =
// aplicarea valorilor vechi din jurnal.
export function dedupPlan(groups: DedupGroup[], batch: string): JournalEntry[] {
  const plan: JournalEntry[] = [];
  const fillable = ["contact_phone", "price", "size", "zone", "rooms"] as const;
  for (const group of groups) {
    for (const variant of group.variants) {
      plan.push({
        batch, listing_id: variant.id, field: "duplicate_of",
        old_value: variant.duplicate_of ?? null,
        new_value: group.primary.id, from_listing_id: group.primary.id,
      });
    }
    for (const field of fillable) {
      if (group.primary[field]) continue;
      const donor = group.variants.find((v) => v[field]);
      if (!donor) continue;
      plan.push({
        batch, listing_id: group.primary.id, field,
        old_value: group.primary[field] ?? null,
        new_value: donor[field], from_listing_id: donor.id,
      });
    }
    // Prețul cel mai mic din grup e semnal, nu suprascriere: îl raportăm.
  }
  return plan;
}

// --- Semnal de scădere de preț -------------------------------------------
export interface PricePoint { price: number; recorded_at: string }
export interface PriceDrop {
  listing_id: string;
  from: number;
  to: number;
  pct: number;
  label: string;
}

// Scădere relevantă: ≥3% față de maximul ultimelor 30 de zile și prag
// absolut (500 € vânzare / 20 € chirie), ca zgomotul de rotunjire să nu
// devină semnal. Istoricul vine din prospect_price_history.
export function priceDrop(
  listingId: string,
  history: PricePoint[],
  currentPrice: number | null | undefined,
  now = new Date(),
): PriceDrop | null {
  if (!currentPrice || currentPrice <= 0) return null;
  const cutoff = now.getTime() - 30 * 24 * 3600 * 1000;
  const recent = history.filter(
    (p) => p.price > 0 && new Date(p.recorded_at).getTime() >= cutoff);
  if (recent.length === 0) return null;
  const from = Math.max(...recent.map((p) => p.price));
  if (from <= currentPrice) return null;
  const pct = ((from - currentPrice) / from) * 100;
  const minAbs = currentPrice < 5000 ? 20 : 500;
  if (pct < 3 || from - currentPrice < minAbs) return null;
  const fmt = (n: number) => n.toLocaleString("ro-RO");
  return {
    listing_id: listingId, from, to: currentPrice,
    pct: Math.round(pct * 10) / 10,
    label: `Preț scăzut cu ${String(Math.round(pct * 10) / 10).replace(".", ",")}% (de la ${fmt(from)} € la ${fmt(currentPrice)} €)`,
  };
}

export function dailyPriceDropReport(drops: PriceDrop[]): string {
  if (drops.length === 0) return "Scăderi de preț (30 zile): niciuna relevantă.";
  const top = [...drops].sort((a, b) => b.pct - a.pct).slice(0, 5);
  return [
    `Scăderi de preț relevante: ${drops.length} (top ${top.length}):`,
    ...top.map((d) => `- ${d.label}`),
  ].join("\n");
}

// Mapare pe jurnalul existent prospect_data_cleanup_log (batch_id, rule,
// old/new ca text): anularea unui batch reaplică valorile vechi.
export interface CleanupLogRow {
  batch_id: string;
  listing_id: string;
  field: string;
  old_value: string | null;
  new_value: string | null;
  rule: string;
}

export function cleanupLogRows(plan: JournalEntry[]): CleanupLogRow[] {
  return plan.map((p) => ({
    batch_id: p.batch,
    listing_id: p.listing_id,
    field: p.field,
    old_value: p.old_value == null ? null : String(p.old_value),
    new_value: p.new_value == null ? null : String(p.new_value),
    rule: p.from_listing_id
      ? `cross_source_dedup:from=${p.from_listing_id}`
      : "cross_source_dedup",
  }));
}

// Scăderile relevante pentru un set de anunțuri, din istoricul de preț.
export function priceDropsForRows(
  rows: Array<{ id: string; price?: number | null }>,
  history: Array<{ listing_id: string | null; price: number | null; recorded_at: string }>,
  now = new Date(),
): PriceDrop[] {
  const byListing = new Map<string, PricePoint[]>();
  for (const h of history) {
    if (!h.listing_id || !h.price) continue;
    const arr = byListing.get(h.listing_id) ?? [];
    arr.push({ price: h.price, recorded_at: h.recorded_at });
    byListing.set(h.listing_id, arr);
  }
  const drops: PriceDrop[] = [];
  for (const row of rows) {
    if (!row.id) continue;
    const drop = priceDrop(row.id, byListing.get(row.id) ?? [], row.price, now);
    if (drop) drops.push(drop);
  }
  return drops;
}
