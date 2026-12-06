// Public callers get only the score and their own price comparison; distribution figures
// derived from the private prospect inventory stay with internal callers.
const INTERNAL_ONLY = ["histogram", "trend", "p25_ppm", "p75_ppm", "comparables", "similar_rooms", "rent_comparables", "median_ppm", "diff_pct", "finance"] as const;

export function publicMarketResult<T extends Record<string, unknown>>(result: T): Partial<T> {
  const copy: Record<string, unknown> = { ...result };
  for (const k of INTERNAL_ONLY) delete copy[k];
  return copy as Partial<T>;
}
