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
  it("buckets figures derived from inventory medians", () => {
    const r = publicMarketResult({ total_score: 72, scores: { price: 9 }, target_low: 81230, target_high: 87990, negotiation_eur: 3460, classic_rent_month: 520, classic_yield_pct: 6.3 });
    expect(r).toEqual({ total_score: 70, scores: { price: 10 }, target_low: 80000, target_high: 90000, negotiation_eur: 3000, classic_rent_month: 500, classic_yield_pct: 6.5 });
  });
});

import { publicMarketResult as pmr } from "../../supabase/functions/_shared/marketScorePublic";
import { describe as d2, it as i2, expect as e2 } from "vitest";
d2("public market score small pools", () => {
  i2("withholds median-derived figures when fewer than 20 listings were compared", () => {
    const r = pmr({ comparables: 7, target_low: 81230, classic_rent_month: 520, total_score: 72 });
    e2(r.target_low).toBeNull(); e2(r.classic_rent_month).toBeNull(); e2(r.total_score).toBe(70);
  });
});
