import { readFileSync } from "fs";
import { resolve } from "path";
import { describe, expect, it } from "vitest";

/**
 * 17 -> 19 proprietăți în blog (Adrian, 2 ian 2027: cifra arătată de
 * Booking.com): migrarea trebuie să acopere toate variantele și toate
 * coloanele text, fără a atinge alte numere 17 (date, ore, sume).
 */
const MIGRATION =
  "supabase/migrations/20270102134500_proprietati-19-booking.sql";
const sql = readFileSync(resolve(process.cwd(), MIGRATION), "utf-8");

describe("blog proprietăți 19 conform Booking", () => {
  it("covers every text column including faq and English", () => {
    for (const col of [
      "title",
      "title_en",
      "excerpt",
      "excerpt_en",
      "content",
      "content_en",
      "meta_title",
      "meta_description",
      "faq_items",
    ]) {
      expect(sql).toContain(col);
    }
    expect(sql).toContain("faq_items::text");
    expect(sql).toContain("::jsonb");
  });

  it("covers all 17 portfolio variants and only portfolio phrases", () => {
    expect(sql).toContain("'Cazări active astăzi: 17', 'Proprietăți administrate astăzi: 19'");
    expect(sql).toContain("'17 cazări active', '19 proprietăți'");
    expect(sql).toContain("'17 cazări actuale', '19 proprietăți actuale'");
    expect(sql).toContain("'17 proprietăți', '19 proprietăți'");
    expect(sql).toContain("'17 unități', '19 proprietăți'");
    expect(sql).toContain("'17 properties', '19 properties'");
    expect(sql).not.toMatch(/replace\([^,]+,\s*'17',\s*'19'\)/);
  });
});
