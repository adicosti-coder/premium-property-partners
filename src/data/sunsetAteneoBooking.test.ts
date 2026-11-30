import { describe, expect, it } from "vitest";
import { getPropertyBySlug } from "./properties";
import { resolvePropertyCoordinates } from "../utils/propertyGeo";

describe("Sunset and Ateneo verified Booking details", () => {
  it("keeps Sunset's three-guest capacity", () => {
    expect(getPropertyBySlug("sunset-da-ra-studio-deluxe")?.capacity).toBe(3);
  });
  it("keeps Ateneo's four-guest capacity", () => {
    expect(getPropertyBySlug("ateneo-apart-hotel-studio-deluxe")?.capacity).toBe(4);
  });
  it("uses Sunset's overall score, not its location score", () => {
    const property = getPropertyBySlug("sunset-da-ra-studio-deluxe");
    expect(property?.rating).toBe(9.3);
    expect(property?.reviews).toBe(62);
  });
  it("uses Ateneo's overall score and review total", () => {
    const property = getPropertyBySlug("ateneo-apart-hotel-studio-deluxe");
    expect(property?.rating).toBe(9.4);
    expect(property?.reviews).toBe(35);
  });
  it("keeps Sunset at its verified Booking location", () => {
    expect(resolvePropertyCoordinates({ slug: "sunset-da-ra-studio-deluxe" }))
      .toEqual([21.21535277, 45.75326057]);
  });
  it("keeps Ateneo at its verified Booking location", () => {
    expect(resolvePropertyCoordinates({ slug: "ateneo-apart-hotel-studio-deluxe" }))
      .toEqual([21.21147595, 45.78051291]);
  });
});