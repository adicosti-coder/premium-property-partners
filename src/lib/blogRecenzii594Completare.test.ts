import { readFileSync } from "fs";
import { resolve } from "path";
import { describe, expect, it } from "vitest";

/**
 * Completare 587 -> 594 în blog: migrarea inițială a acoperit doar
 * '587 de recenzii' în content/excerpt/meta_description; reziduul live
 * ('587 recenzii' în content, '587 de recenzii' în faq_items) trebuie
 * acoperit pe toate coloanele, fără a atinge sume ca 587 €.
 */
const MIGRATION =
  "supabase/migrations/20270102133000_recenzii-booking-594-blog-completare.sql";
const sql = readFileSync(resolve(process.cwd(), MIGRATION), "utf-8");

describe("blog recenzii 594 completare", () => {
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

  it("covers all 587 variants and only review phrases", () => {
    expect(sql).toContain("'587 de recenzii', '594 de recenzii'");
    expect(sql).toContain("'587 recenzii', '594 recenzii'");
    expect(sql).toContain("'587 reviews', '594 reviews'");
    expect(sql).not.toMatch(/replace\([^,]+,\s*'587',\s*'594'\)/);
  });
});
