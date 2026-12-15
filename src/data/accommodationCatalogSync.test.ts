import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { getActiveProperties } from "./properties";

const sql = readFileSync("supabase/scripts/sync_accommodation_catalog_20261130.sql", "utf8");
const payload = sql.split("$catalog$")[1];
if (!payload) throw new Error("Missing catalog synchronization payload");
const rows = JSON.parse(payload) as Array<{ slug: string; pricePerNight: number; capacity: number; size: number }>;

describe("approved accommodation catalog synchronization", () => {
  it("covers all 19 accommodations exactly once without mixing their identities", () => {
    expect(rows).toHaveLength(19);
    expect(new Set(rows.map((row) => row.slug)).size).toBe(19);
    expect(rows.map((row) => row.slug).sort()).toEqual(getActiveProperties().map((property) => property.slug).sort());
  });
  for (const property of getActiveProperties()) {
    it(`preserves the catalog's rate, capacity and area for ${property.slug}`, () => {
      const row = rows.find((candidate) => candidate.slug === property.slug);
      expect(row?.pricePerNight).toBe(property.pricePerNight);
      expect(row?.capacity).toBe(property.capacity);
      expect(row?.size).toBe(property.size);
    });
  }
  it("keeps the confirmed TREVI 2 rate of 85 euros per night", () => {
    expect(rows.find((row) => row.slug === "ateneo-trevi-2-deluxe-terrace-apart-hotel")?.pricePerNight).toBe(85);
  });
  it("stores the direct lei prices through the site EUR conversion", () => {
    // 79.21 EUR × 5.05 = 400 lei and 64.36 EUR × 5.05 = 325 lei after rounding.
    expect(rows.find((row) => row.slug === "prime-city-of-mara-deluxe-apartment")?.pricePerNight).toBe(79.21);
    expect(rows.find((row) => row.slug === "central-modern-sky-terrace-apart-hotel")?.pricePerNight).toBe(64.36);
  });
});