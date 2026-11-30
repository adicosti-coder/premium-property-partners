import { describe, expect, it } from "vitest";
import { getPropertyBySlug } from "./properties";

describe("ATENEO TREVI 2 Booking import", () => {
  const property = getPropertyBySlug("ateneo-trevi-2-deluxe-terrace-apart-hotel");

  it("keeps the four-guest capacity from the Booking apartment", () => {
    expect(property?.capacity).toBe(4);
  });
  it("keeps the 68 sqm apartment separate from ATTRACTIVE HOUSE", () => {
    expect(property?.size).toBe(68);
    expect(getPropertyBySlug("ateneo-trevi-2-apart-hotel")?.name).toBe("ATTRACTIVE HOUSE by RealTrust");
  });
  it("uses the owner-approved nightly starting price", () => {
    expect(property?.pricePerNight).toBe(85);
  });
});