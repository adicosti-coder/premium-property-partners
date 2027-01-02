import { readFileSync } from "fs";
import { resolve } from "path";
import { describe, expect, it } from "vitest";

/**
 * Retrospectiva 2026: cifrele corectate rămân exacte, cu subsetul și
 * perioada etichetate, separate de totalul istoric aprobat, iar
 * publicarea e idempotentă pe slug.
 */
const MIGRATION =
  "supabase/migrations/20261226230500_blog-retrospectiva-2026.sql";
const sql = readFileSync(resolve(process.cwd(), MIGRATION), "utf-8");

describe("blog article retrospectiva 2026", () => {
  it("publishes one idempotent article under the agreed slug and category", () => {
    expect(sql).toContain("retrospectiva-2026-realtrust-apart-hotel-timisoara");
    expect(sql).toContain("'Noutăți'");
    expect(sql).toContain("ON CONFLICT (slug) DO UPDATE");
    expect(sql).toContain("is_published=true");
  });

  it("states the corrected subset figures with period labelled", () => {
    expect(sql).toContain("76 din 87");
    expect(sql).toContain("87,4%");
    expect(sql).toContain("3 ianuarie");
    expect(sql).toContain("29 noiembrie 2026");
    expect(sql).toContain("16 recenzii, toate de nota 10");
    expect(sql).toContain("11 țări");
    expect(sql).toContain("32 din 84");
    expect(sql).toContain("38,1%");
    expect(sql).toContain("Hvala, komšije!");
  });

  it("states only the approved business figures, separately", () => {
    expect(sql).toContain("19 proprietăți în Timișoara");
    expect(sql).toContain("9,7/10 din 594 de recenzii pe Booking.com");
    expect(sql).not.toMatch(/73 din 83|29 din 80|17 (cazări|propriet)|574|587|9\.7\/10/);
  });
});
