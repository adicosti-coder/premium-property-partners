import { describe, expect, it } from "vitest";
import { isMedianEligibleListing, median } from "./priceMapMedian";

describe("Harta prețuri — mediana fără agenții și fără inactive", () => {
  it("exclude agențiile marcate și scorul de agenție de la 85", () => {
    expect(isMedianEligibleListing({ is_active: true, seller_type: "agentie" })).toBe(false);
    expect(isMedianEligibleListing({ is_active: true, seller_type: "agency" })).toBe(false);
    expect(isMedianEligibleListing({ is_active: true, seller_type: "de_verificat", agency_suspicion_score: 85 })).toBe(false);
    expect(isMedianEligibleListing({ is_active: true, seller_type: "de_verificat", agency_suspicion_score: 84 })).toBe(true);
  });
  it("exclude inactivele și duplicatele, păstrează proprietarul confirmat", () => {
    expect(isMedianEligibleListing({ is_active: false, seller_type: "privat" })).toBe(false);
    expect(isMedianEligibleListing({ is_active: true, seller_type: "privat", duplicate_of: "x" })).toBe(false);
    expect(isMedianEligibleListing({ is_active: true, seller_type: "privat" })).toBe(true);
    expect(isMedianEligibleListing({ is_active: true, seller_type: "agentie", private_confirmed_at: "2026-12-18T00:00:00Z" })).toBe(true);
  });
  it("mediana e cea din mijloc", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
    expect(median([])).toBe(0);
  });
});
