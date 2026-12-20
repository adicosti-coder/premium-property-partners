import { describe, expect, it } from "vitest";
import { getAccommodationProperties } from "./accommodationOrder";
import { getActiveProperties, getPropertyBySlug } from "./properties";

describe("accommodation ordering", () => {
  it("offers exactly the 17 active stays, without the exited NordOne and GREEN FOREST", () => {
    const ordered = getAccommodationProperties();
    expect(ordered).toHaveLength(17);
    expect(ordered.map((p) => p.slug)).not.toContain("nordone-apart-hotel-premium");
    expect(ordered.map((p) => p.slug)).not.toContain("green-forest-apart-hotel");
    // Exited units stay in the catalogue data reversibly, inactive.
    expect(getPropertyBySlug("nordone-apart-hotel-premium")?.isActive).toBe(false);
    expect(getPropertyBySlug("green-forest-apart-hotel")?.isActive).toBe(false);
  });
  it("preserves all active properties in catalogue order", () => {
    expect(getAccommodationProperties()).toEqual(getActiveProperties());
  });
  it("keeps Ateneo Studio's 44 sqm and 15 photos separate from Trevi 2", () => {
    const studio = getPropertyBySlug("ateneo-apart-hotel-studio-deluxe");
    const terrace = getPropertyBySlug("ateneo-trevi-2-deluxe-terrace-apart-hotel");
    expect(studio?.size).toBe(44);
    expect(studio?.images).toHaveLength(15);
    expect(terrace?.size).toBe(68);
    expect(terrace?.images).toHaveLength(11);
    expect(terrace?.pricePerNight).toBe(85);
    expect(studio?.images.some((image) => terrace?.images.includes(image))).toBe(false);
  });
});
