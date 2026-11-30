import { describe, expect, it } from "vitest";
import { getAccommodationProperties } from "./accommodationOrder";
import { getActiveProperties, getPropertyBySlug } from "./properties";

describe("accommodation ordering", () => {
  it("places Green Forest second to last", () => {
    expect(getAccommodationProperties().at(-2)?.slug).toBe("green-forest-apart-hotel");
  });
  it("places NordOne last", () => {
    expect(getAccommodationProperties().at(-1)?.slug).toBe("nordone-apart-hotel-premium");
  });
  it("preserves all active properties and the other properties' relative order", () => {
    const ordered = getAccommodationProperties();
    expect(ordered).toHaveLength(getActiveProperties().length);
    expect(ordered.slice(0, -2)).toEqual(getActiveProperties().filter((p) =>
      !["green-forest-apart-hotel", "nordone-apart-hotel-premium"].includes(p.slug)));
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