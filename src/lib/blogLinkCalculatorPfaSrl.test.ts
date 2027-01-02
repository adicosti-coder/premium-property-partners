import { readFileSync } from "fs";
import { resolve } from "path";
import { describe, expect, it } from "vitest";

/**
 * Link din articolul „Peste 7 camere în regim hotelier” spre calculatorul
 * PFA versus SRL: slugul corect, linkul o singură dată, idempotență la
 * reaplicare și îndemnul de validare cu contabilul păstrat.
 */
const MIGRATION =
  "supabase/migrations/20261226173500_link-articol-calculator-pfa-srl.sql";
const sql = readFileSync(resolve(process.cwd(), MIGRATION), "utf-8");

describe("blog link articol spre calculatorul PFA versus SRL", () => {
  it("targets only the agreed article slug", () => {
    expect(sql).toContain(
      "slug = 'forma-organizare-peste-7-camere-regim-hotelier'",
    );
  });

  it("adds the calculator link exactly once, idempotently", () => {
    expect(sql).toContain(
      "[calculatorul PFA versus SRL](https://realtrust.ro/calculator-pfa-srl)",
    );
    expect(sql).toContain("content NOT LIKE '%calculator-pfa-srl%'");
    const linkOccurrences =
      sql.split("https://realtrust.ro/calculator-pfa-srl").length - 1;
    expect(linkOccurrences).toBe(1);
  });

  it("keeps the accountant validation prompt and no stale figures", () => {
    expect(sql).toContain("validați rezultatul cu contabilul");
    expect(sql).not.toMatch(/17 (cazări|propriet)|574|9\.7\/10/);
  });
});
