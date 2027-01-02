import { readFileSync } from "fs";
import { resolve } from "path";
import { describe, expect, it } from "vitest";

/**
 * Articolul sancțiuni și fiscalitate ANAF: cifrele aprobate rămân exacte
 * (19 proprietăți, 9,7/10 din 594 recenzii Booking.com), nucleul fiscal și
 * sancționator e cel verificat oficial, iar publicarea e idempotentă pe
 * slug, ca reaplicarea să nu dubleze articolul.
 */
const MIGRATION =
  "supabase/migrations/20261226154500_blog-sanctiuni-fiscalitate-anaf.sql";
const sql = readFileSync(resolve(process.cwd(), MIGRATION), "utf-8");

describe("blog article sancțiuni și fiscalitate ANAF", () => {
  it("publishes one idempotent article under the agreed slug and category", () => {
    expect(sql).toContain("sanctiuni-fiscalitate-anaf-regim-hotelier");
    expect(sql).toContain("'Taxe & Legislație'");
    expect(sql).toContain("ON CONFLICT (slug) DO UPDATE");
    expect(sql).toContain("is_published=true");
  });

  it("states only the approved business figures", () => {
    expect(sql).toContain("19 proprietăți în Timișoara");
    expect(sql).toContain("9,7/10 din 594 de recenzii pe Booking.com");
    expect(sql).not.toMatch(/17 (cazări|propriet)|574|587|9\.7\/10/);
  });

  it("keeps the fiscal core, sanctions and official sources", () => {
    expect(sql).toContain("cotă forfetară de cheltuieli de 30%");
    expect(sql).toContain("40.000 – 50.000 lei");
    expect(sql).toContain("taxa de ședere (taxa de promovare turistică)");
    expect(sql).toContain("Legea nr. 239/2025");
    expect(sql).toContain("HG nr. 1.267/2010");
    expect(sql).toContain("Nu înlocuiește textele oficiale");
  });
});
