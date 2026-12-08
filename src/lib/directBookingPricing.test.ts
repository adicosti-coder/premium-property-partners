import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { quoteDirectBooking, rangeHitsUnavailable, nightsBetween, DIRECT_BOOKING_FEES } from "./directBookingPricing";

describe("direct booking price", () => {
  it("total = nights × nightly rate + cleaning fee + stay tax", () => {
    const q = quoteDirectBooking(85, 3, null, { cleaningFeeEur: 20, stayTaxPercent: 1 })!;
    expect(q.accommodation).toBe(255);
    expect(q.total).toBe(255 + 20 + 2.55);
    expect(q.isFinal).toBe(true);
  });
  it("unconfirmed fees are not invented and the total is not final", () => {
    const q = quoteDirectBooking(85, 2, null, { cleaningFeeEur: null, stayTaxPercent: null })!;
    expect(q.cleaningFee).toBeNull();
    expect(q.total).toBe(170);
    expect(q.isFinal).toBe(false);
  });
  it("blocks ranges containing an occupied night, but check-out day may be occupied", () => {
    const busy = new Set(["2027-01-05"]);
    expect(rangeHitsUnavailable("2027-01-03", "2027-01-06", busy)).toBe(true);
    expect(rangeHitsUnavailable("2027-01-03", "2027-01-05", busy)).toBe(false);
    expect(nightsBetween("2027-01-03", "2027-01-05")).toBe(2);
  });
  it("edge mirror has the same fee values", () => {
    const edge = readFileSync("supabase/functions/_shared/directBookingPricing.ts", "utf8");
    expect(edge).toContain(`cleaningFeeEur: ${DIRECT_BOOKING_FEES.cleaningFeeEur},`);
    expect(edge).toContain(`stayTaxPercent: ${DIRECT_BOOKING_FEES.stayTaxPercent},`);
  });
});
