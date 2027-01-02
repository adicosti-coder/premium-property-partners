import { readFileSync } from "fs";
import { resolve } from "path";
import { describe, expect, it } from "vitest";

/**
 * Articolul formă de organizare peste 7 camere: cifrele aprobate rămân
 * exacte (19 proprietăți, 9,7/10 din 594 recenzii Booking.com), nucleul
 * PFA/II/SRL e cel verificat oficial, iar publicarea e idempotentă pe
 * slug, ca reaplicarea să nu dubleze articolul.
 */
const MIGRATION =
  "supabase/migrations/20261226161000_blog-forma-organizare-peste-7-camere.sql";
const sql = readFileSync(resolve(process.cwd(), MIGRATION), "utf-8");

describe("blog article formă de organizare peste 7 camere", () => {
  it("publishes one idempotent article under the agreed slug and category", () => {
    expect(sql).toContain("forma-organizare-peste-7-camere-regim-hotelier");
    expect(sql).toContain("'Taxe & Legislație'");
    expect(sql).toContain("ON CONFLICT (slug) DO UPDATE");
    expect(sql).toContain("is_published=true");
  });

  it("states only the approved business figures", () => {
    expect(sql).toContain("19 proprietăți în Timișoara");
    expect(sql).toContain("9,7/10 din 594 de recenzii pe Booking.com");
    expect(sql).not.toMatch(/17 (cazări|propriet)|574|587|9\.7\/10/);
  });

  it("keeps the PFA/SRL core and official sources", () => {
    expect(sql).toContain("7 camere / 14 locuri");
    expect(sql).toContain("66.300 lei");
    expect(sql).toContain("taxa de ședere (taxa de promovare turistică)");
    expect(sql).toContain("Legea nr. 239/2025");
    expect(sql).toContain("OUG nr. 44/2008");
    expect(sql).toContain("395.000 lei");
    expect(sql).toContain("nu înlocuiește consultanța fiscală sau juridică");
  });
});
