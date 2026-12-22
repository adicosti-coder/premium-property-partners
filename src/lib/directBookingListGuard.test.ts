import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { getActiveProperties } from "@/data/properties";
import {
  DIRECT_BOOKING_EXITED_SLUGS,
  DIRECT_BOOKING_NEWEST_SLUGS,
  getDirectBookingProperties,
  isDirectBookableSlug,
} from "./directBookingList";
import {
  DIRECT_BOOKING_EXITED_SLUGS as EDGE_EXITED,
  DIRECT_BOOKING_NEWEST_SLUGS as EDGE_NEWEST,
  isDirectBookableSlug as edgeIsDirectBookableSlug,
} from "../../supabase/functions/_shared/directBookingList";

describe("direct-booking list (Adrian, 20 Dec 2026)", () => {
  const bookable = getDirectBookingProperties(getActiveProperties());

  it("never offers the exited NordOne and GREEN FOREST (Denya) units", () => {
    for (const slug of DIRECT_BOOKING_EXITED_SLUGS) {
      expect(bookable.some((property) => property.slug === slug)).toBe(false);
      expect(isDirectBookableSlug(slug)).toBe(false);
      expect(edgeIsDirectBookableSlug(slug)).toBe(false);
    }
  });

  it("puts the newest apartments first so they cannot look missing", () => {
    expect(bookable.slice(0, DIRECT_BOOKING_NEWEST_SLUGS.length).map((p) => p.slug)).toEqual([
      ...DIRECT_BOOKING_NEWEST_SLUGS,
    ]);
    for (const slug of DIRECT_BOOKING_NEWEST_SLUGS) {
      expect(isDirectBookableSlug(slug)).toBe(true);
    }
  });

  it("keeps every other active catalogue unit exactly once", () => {
    expect(getActiveProperties()).toHaveLength(17);
    expect(bookable).toHaveLength(getActiveProperties().length);
    expect(new Set(bookable.map((p) => p.slug)).size).toBe(bookable.length);
  });

  it("keeps the edge mirror identical to the frontend policy", () => {
    expect([...EDGE_EXITED]).toEqual([...DIRECT_BOOKING_EXITED_SLUGS]);
    expect([...EDGE_NEWEST]).toEqual([...DIRECT_BOOKING_NEWEST_SLUGS]);
  });

  it("is the list /rezervare renders and the server enforces", () => {
    const page = readFileSync("src/pages/Rezervare.tsx", "utf8");
    expect(page).toContain("getDirectBookingProperties(properties)");
    expect(page).not.toContain("properties.filter((p) => p.isActive !== false)");
    const submit = readFileSync("supabase/functions/submit-booking-request/index.ts", "utf8");
    expect(submit).toContain('from "../_shared/directBookingList.ts"');
    expect(submit).toContain("isDirectBookableSlug(propertySlug)");
  });

  it("is the default order on /oaspeti too, newest apartments first", () => {
    const page = readFileSync("src/pages/Guests.tsx", "utf8");
    expect(page).toContain("DIRECT_BOOKING_NEWEST_SLUGS");
    expect(page).toContain('sortBy === "default"');
  });
});
