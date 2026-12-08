// Public callers get only coarse, rounded figures: distribution data is removed and every
// value derived from private inventory medians is bucketed, so medians cannot be recovered.
const INTERNAL_ONLY = ["histogram", "trend", "p25_ppm", "p75_ppm", "comparables", "similar_rooms", "rent_comparables", "median_ppm", "diff_pct", "finance"] as const;

const step = (v: unknown, s: number) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v / s) * s : v);

// Below this many collected listings, figures derived from private medians are withheld entirely.
export const PUBLIC_MIN_POOL = 20;
const DERIVED = ["target_low", "target_high", "negotiation_eur", "classic_rent_month", "classic_yield_pct"] as const;

export function publicMarketResult<T extends Record<string, unknown>>(result: T): Partial<T> {
  const copy: Record<string, unknown> = { ...result };
  const pool = typeof result.comparables === "number" ? result.comparables : null;
  if (pool !== null && pool < PUBLIC_MIN_POOL) for (const k of DERIVED) if (k in copy) copy[k] = null;
  for (const k of INTERNAL_ONLY) delete copy[k];
  if ("target_low" in copy) copy.target_low = step(copy.target_low, 5000);
  if ("target_high" in copy) copy.target_high = step(copy.target_high, 5000);
  if ("negotiation_eur" in copy) copy.negotiation_eur = step(copy.negotiation_eur, 1000);
  if ("classic_rent_month" in copy) copy.classic_rent_month = step(copy.classic_rent_month, 50);
  if ("classic_yield_pct" in copy) copy.classic_yield_pct = step(copy.classic_yield_pct, 0.5);
  if ("total_score" in copy) copy.total_score = step(copy.total_score, 5);
  if (copy.scores && typeof copy.scores === "object") {
    copy.scores = Object.fromEntries(Object.entries(copy.scores as Record<string, unknown>).map(([k, v]) => [k, step(v, 10)]));
  }
  return copy as Partial<T>;
}
