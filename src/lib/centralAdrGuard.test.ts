import { describe, expect, it } from "vitest";
import { estimateOwnerIncome, ZONES } from "./ownerIncomeEstimate";

/**
 * ADR central recalibrat 18 dec. 2026: 1,20 → 1,05 (nivelul Fructus/City of Mara).
 * Sursa: portofoliul RealTrust (19 cazări active, mediana tarifului de bază cerut
 * 80 €/noapte, preponderent premium) + indicele central VDI.ro oct. 2026
 * (vânzare 1.807 €/mp, chirie 430 €). La 1,20 cazurile centrale ieșeau la
 * 11–15% înainte de plafonul de 9,4%, deci plafonul devenea regulă.
 */
describe("ADR central recalibrat", () => {
  it("coeficientul central nu depășește nivelul ansamblurilor noi", () => {
    const central = ZONES.find((z) => z.value === "central");
    const fructus = ZONES.find((z) => z.value === "fructus");
    expect(central?.adr).toBe(1.05);
    expect(central?.adr).toBeLessThanOrEqual(fructus?.adr ?? 0);
  });

  it("2 camere central: 69 €/noapte și randament sub plafon la benchmarkul grilei", () => {
    const r = estimateOwnerIncome({
      type: "2-camere", zone: "central", surface: 55,
      parking: false, finish: "standard", commissionRate: 0.2,
    });
    expect(r.nightlyRate).toBe(69);
    const yieldPct = (r.netRealTrust * 12) / (55 * 1950) * 100;
    expect(yieldPct).toBeLessThanOrEqual(9.4);
  });
});
