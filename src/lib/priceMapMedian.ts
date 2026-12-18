/**
 * Mediana Hărții prețuri: agențiile nu intră în mediane (regula lui Adrian,
 * 13 dec 2026) și nici anunțurile inactive sau duplicatele. Aceleași filtre
 * ca în RPC-ul public `get_zone_price_map` (migrația 20261218110000).
 */
export interface MedianListingLike {
  is_active?: boolean | null;
  seller_type?: string | null;
  agency_suspicion_score?: number | null;
  private_confirmed_at?: string | null;
  duplicate_of?: string | null;
}

export const AGENCY_SCORE_THRESHOLD = 85;

export function isMedianEligibleListing(r: MedianListingLike): boolean {
  if (r.is_active === false) return false;
  if (r.duplicate_of) return false;
  const seller = String(r.seller_type ?? "");
  // Proprietarul confirmat privat rămâne, ca în prospect_agency_excluded.
  if (!r.private_confirmed_at && seller !== "privat") {
    if (seller === "agentie" || seller === "agency") return false;
    if (Number(r.agency_suspicion_score ?? 0) >= AGENCY_SCORE_THRESHOLD) return false;
  }
  return true;
}

export const median = (a: number[]): number => {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
