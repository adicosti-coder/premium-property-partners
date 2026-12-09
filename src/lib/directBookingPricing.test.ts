import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { quoteDirectBooking, rangeHitsUnavailable, nightsBetween, cleaningFeeFor } from "./directBookingPricing";

const body = (p: string) => readFileSync(p, "utf8").replace(/^\/\*\*[\s\S]*?\*\/\n/, "");

describe("direct booking price", () => {
  it("final price = nights × nightly rate + cleaning fee, no stay tax", () => {
    const q = quoteDirectBooking(85, 3, null, 20)!;
    expect(q.accommodation).toBe(255);
    expect(q.total).toBe(275);
    expect(q.isFinal).toBe(true);
  });
  it("unknown cleaning fee is not invented and the total is not final", () => {
    const q = quoteDirectBooking(85, 2, null, null)!;
    expect(q.total).toBe(170);
    expect(q.isFinal).toBe(false);
  });
  it("cleaning grid: studio/2 rooms", () => {
    expect(cleaningFeeFor({ rooms: 1 }, 2)).toBe(20);
    expect(cleaningFeeFor({ bedrooms: 2 }, 2)).toBe(20);
    expect(cleaningFeeFor({ rooms: 2 }, 4)).toBe(30);
  });
  it("cleaning grid: 3 rooms 30", () => expect(cleaningFeeFor({ rooms: 3 }, 6)).toBe(30));
  it("cleaning grid: houses", () => {
    expect(cleaningFeeFor({ property_subtype: "Casă", name: "Casă cu curte" }, 4)).toBe(30);
    expect(cleaningFeeFor({ property_subtype: "Casă", name: "Casă cu curte" }, 5)).toBe(40);
  });
  it("missing data → null (se confirmă la rezervare)", () => {
    expect(cleaningFeeFor({}, 2)).toBeNull();
    expect(cleaningFeeFor({ rooms: 2 }, 0)).toBeNull();
    expect(cleaningFeeFor({ rooms: 2 }, 5)).toBeNull();
  });
  it("blocks ranges containing an occupied night, but check-out day may be occupied", () => {
    const busy = new Set(["2027-01-05"]);
    expect(rangeHitsUnavailable("2027-01-03", "2027-01-06", busy)).toBe(true);
    expect(rangeHitsUnavailable("2027-01-03", "2027-01-05", busy)).toBe(false);
    expect(nightsBetween("2027-01-03", "2027-01-05")).toBe(2);
  });
  it("edge mirror is identical", () => {
    expect(body("supabase/functions/_shared/directBookingPricing.ts")).toBe(body("src/lib/directBookingPricing.ts"));
  });
});
