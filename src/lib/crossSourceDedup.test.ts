import { describe, expect, it } from "vitest";
import {
  cleanupLogRows, dedupPlan, groupDuplicates, priceDrop, priceDropsForRows,
} from "../../supabase/functions/_shared/crossSourceDedup";

const base = { zone: "Lipovei", rooms: 2, size: 51, price: 90000, images: ["x"] };

describe("crossSourceDedup", () => {
  it("același apartament pe două portaluri = un grup, primarul cel mai complet", () => {
    const rows = [
      { ...base, id: "a", source_platform: "publi24", contact_phone: null, created_at: "2026-12-16" },
      { ...base, id: "b", source_platform: "anuntul", contact_phone: "0724000000", created_at: "2026-12-17" },
      { ...base, id: "c", source_platform: "olx", contact_phone: "+40 724 000 000", price: null, created_at: "2026-12-15" },
    ];
    const groups = groupDuplicates(rows);
    expect(groups).toHaveLength(1);
    expect(groups[0].primary.id).toBe("b");
    expect(groups[0].variants.map((v) => v.id)).toEqual(["c"]);
  });

  it("fără telefon nu se marchează automat", () => {
    const rows = [
      { ...base, id: "a", source_platform: "publi24", contact_phone: null },
      { ...base, id: "b", source_platform: "storia", contact_phone: null },
    ];
    expect(groupDuplicates(rows)).toHaveLength(0);
  });

  it("același portal nu formează grup între surse", () => {
    const rows = [
      { ...base, id: "a", source_platform: "olx", contact_phone: "0724000000" },
      { ...base, id: "b", source_platform: "olx", contact_phone: "0724000000" },
    ];
    expect(groupDuplicates(rows)).toHaveLength(0);
  });

  it("planul e reversibil, cu jurnal pe schema existentă", () => {
    const rows = [
      { ...base, id: "b", source_platform: "anuntul", contact_phone: "0724000000", price: null },
      { ...base, id: "c", source_platform: "olx", contact_phone: "0724000000" },
    ];
    const groups = groupDuplicates(rows);
    const plan = dedupPlan(groups, "dedupe-2026-12-17");
    expect(plan.some((p) => p.field === "duplicate_of" && p.new_value === groups[0].primary.id && p.old_value === null)).toBe(true);
    const log = cleanupLogRows(plan);
    expect(log.every((r) => r.batch_id === "dedupe-2026-12-17" && r.rule.startsWith("cross_source_dedup"))).toBe(true);
  });

  it("scădere de preț relevantă, cu praguri", () => {
    const now = new Date("2026-12-17T12:00:00Z");
    const hist = [{ price: 100000, recorded_at: "2026-12-01T00:00:00Z" }];
    const drop = priceDrop("x", hist, 95000, now);
    expect(drop?.pct).toBe(5);
    expect(drop?.label).toMatch(/Preț scăzut cu 5%/);
    expect(priceDrop("x", hist, 99000, now)).toBeNull();
    expect(priceDrop("x", [{ price: 100000, recorded_at: "2026-10-01T00:00:00Z" }], 90000, now)).toBeNull();
  });

  it("priceDropsForRows leagă istoricul de anunțuri", () => {
    const now = new Date("2026-12-17T12:00:00Z");
    const drops = priceDropsForRows(
      [{ id: "x", price: 95000 }, { id: "y", price: 50000 }],
      [{ listing_id: "x", price: 100000, recorded_at: "2026-12-01T00:00:00Z" }],
      now,
    );
    expect(drops.map((d) => d.listing_id)).toEqual(["x"]);
  });
});
