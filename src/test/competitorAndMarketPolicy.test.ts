import { describe, it, expect } from "vitest";
import { isApprovedCompetitorUrl } from "../../supabase/functions/_shared/competitorHostPolicy";
import { publicMarketResult } from "../../supabase/functions/_shared/marketScorePublic";

describe("competitor host policy", () => {
  it("accepts approved competitors and rejects others", () => {
    expect(isApprovedCompetitorUrl("https://www.apostuestate.ro/x")).toBe(true);
    expect(isApprovedCompetitorUrl("https://evil.example.com/")).toBe(false);
    expect(isApprovedCompetitorUrl("https://apostuestate.ro.evil.com/")).toBe(false);
  });
});

describe("public market result", () => {
  it("removes inventory distribution figures", () => {
    const r = publicMarketResult({ total_score: 70, median_ppm: 2000, diff_pct: 5, finance: { fair_value_eur: 1 }, histogram: [1], trend: [1], comparables: 40, p25_ppm: 1, p75_ppm: 2 });
    expect(r).toEqual({ total_score: 70 });
  });
});
