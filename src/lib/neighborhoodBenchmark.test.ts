import { describe, it, expect } from "vitest";
import { pickNeighborhoodBenchmark, saleBenchmarkSourceText, SALE_INDEX_EUR_SQM } from "./calculatorValuation";

describe("pickNeighborhoodBenchmark", () => {
  it("uses the neighbourhood listing median first", () => {
    const b = pickNeighborhoodBenchmark({ eur_sqm: 2088, tier: "listings", sample: 27 }, { eur_sqm: 2074, tier: "listings", sample: 16 }, 2);
    expect(b).toMatchObject({ eurSqm: 2088, tier: "listings", sample: 27 });
  });
  it("falls back to the calculator zone median (e.g. central 2,074)", () => {
    expect(pickNeighborhoodBenchmark(null, { eur_sqm: 2074, tier: "listings", sample: 16 }, 2).eurSqm).toBe(2074);
  });
  it("uses the Imobiliare.ro index when too few listings, ignoring other index tiers", () => {
    const b = pickNeighborhoodBenchmark(null, { eur_sqm: 1700, tier: "index" }, 2);
    expect(b).toMatchObject({ eurSqm: SALE_INDEX_EUR_SQM.old.rooms2, tier: "grid" });
    expect(saleBenchmarkSourceText(b)).toContain("Imobiliare.ro");
  });
  it("names collected listings as the source", () => {
    expect(saleBenchmarkSourceText({ eurSqm: 2074, tier: "listings", sample: 16 })).toContain("16 anunțuri");
  });
});
