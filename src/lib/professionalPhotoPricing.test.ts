import { describe, expect, it } from "vitest";
import { PROFESSIONAL_PHOTO_TIERS } from "./professionalPhotoPricing";

describe("approved professional photo prices", () => {
  it("charges 150 EUR for the studio / 1-room tier, split 75 / 75", () => {
    expect(PROFESSIONAL_PHOTO_TIERS[0]).toEqual({ rooms: "studio", total: 150, owner: 75, realTrust: 75, vatExclusive: true });
  });
  it("charges 200 EUR for two rooms, split 100 / 100", () => {
    expect(PROFESSIONAL_PHOTO_TIERS[1]).toEqual({ rooms: "two", total: 200, owner: 100, realTrust: 100, vatExclusive: true });
  });
  it("charges 300 EUR for three rooms or more, split 150 / 150", () => {
    expect(PROFESSIONAL_PHOTO_TIERS[2]).toEqual({ rooms: "threePlus", total: 300, owner: 150, realTrust: 150, vatExclusive: true });
  });
});