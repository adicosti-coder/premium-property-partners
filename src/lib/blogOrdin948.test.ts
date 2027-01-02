import { readFileSync } from "fs";
import { resolve } from "path";
import { describe, expect, it } from "vitest";

/**
 * Articolul Ordinul 948/2026: cifrele aprobate rămân exacte (19 proprietăți,
 * 9,7/10 din 594 recenzii Booking.com), sursele oficiale sunt citate și
 * publicarea e idempotentă pe slug, ca reaplicarea să nu dubleze articolul.
 */
const MIGRATION = "supabase/migrations/20261226153000_blog-ordinul-948-2026.sql";
const sql = readFileSync(resolve(process.cwd(), MIGRATION), "utf-8");

describe("blog article Ordinul 948/2026", () => {
  it("publishes one idempotent article under the agreed slug and category", () => {
    expect(sql).toContain("ordinul-948-2026-apartamente-regim-hotelier");
    expect(sql).toContain("'Taxe & Legislație'");
    expect(sql).toContain("ON CONFLICT (slug) DO UPDATE");
    expect(sql).toContain("is_published=true");
  });

  it("states only the approved business figures", () => {
    expect(sql).toContain("19 proprietăți în Timișoara");
    expect(sql).toContain("9,7/10 din 594 de recenzii pe Booking.com");
    expect(sql).not.toMatch(/17 (cazări|propriet)|574|587|9\.7\/10/);
  });

  it("keeps the legal core and official sources", () => {
    expect(sql).toContain("maximum 7 camere / 14 locuri");
    expect(sql).toContain("Monitorul Oficial nr. 559");
    expect(sql).toContain("turism.gov.ro");
    expect(sql).toContain("Nu înlocuiește textul oficial");
  });
});
