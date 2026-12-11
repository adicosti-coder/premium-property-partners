import { describe, it, expect } from "vitest";
import { pickNeighborhoodBenchmark, saleBenchmarkSourceText, resolveSaleBenchmark } from "./calculatorValuation";

describe("pickNeighborhoodBenchmark", () => {
  it("uses the neighbourhood listing median first", () => {
    const b = pickNeighborhoodBenchmark({ eur_sqm: 2088, tier: "listings", sample: 27, rooms_matched: true }, { eur_sqm: 2074, tier: "listings", sample: 16, rooms_matched: true }, 2);
    expect(b).toMatchObject({ eurSqm: 2088, tier: "listings", sample: 27, roomsMatched: true });
  });
  it("falls back to the calculator zone median (e.g. central 2,074)", () => {
    expect(pickNeighborhoodBenchmark(null, { eur_sqm: 2074, tier: "listings", sample: 16, rooms_matched: true }, 2).eurSqm).toBe(2074);
  });
  it("uses the external zone index when too few listings", () => {
    const b = pickNeighborhoodBenchmark(null, { eur_sqm: 1700, tier: "index" }, 2);
    expect(b).toMatchObject({ eurSqm: 1700, tier: "index" });
    expect(saleBenchmarkSourceText(b)).toContain("Indice extern");
  });
  it("rejects all-room medians even with enough samples and uses the external index", () => {
    const invalid = { eur_sqm: 2096, tier: "listings", sample: 10, rooms_matched: false };
    expect(resolveSaleBenchmark(invalid, "central", 2).tier).toBe("grid");
    expect(pickNeighborhoodBenchmark(invalid, { eur_sqm: 1807, tier: "index", source: "VDI.ro" }, 2))
      .toMatchObject({ eurSqm: 1807, tier: "index", source: "VDI.ro" });
  });
  it("keeps a same-room median at the threshold and its provenance", () => {
    expect(resolveSaleBenchmark({ eur_sqm: 1928, tier: "listings", sample: 17, collected_sample: 17, min_sample: 10, rooms_matched: true }, "alta-zona", 2))
      .toMatchObject({ eurSqm: 1928, tier: "listings", collectedSample: 17, minSample: 10, roomsMatched: true });
  });
  it("rejects same-room medians below ten and keeps the existing fallback without an index", () => {
    const small = { eur_sqm: 2096, tier: "listings", sample: 9, rooms_matched: true };
    expect(pickNeighborhoodBenchmark(small, { eur_sqm: 1807, tier: "index", collected_sample: 9, min_sample: 10, rooms_matched: false }, 2))
      .toMatchObject({ eurSqm: 1807, tier: "index", collectedSample: 9, minSample: 10, roomsMatched: false });
    expect(pickNeighborhoodBenchmark(small, null, 2).tier).toBe("grid");
  });
  it("preserves an own-zone external index ahead of a broader calculator median", () => {
    const b = pickNeighborhoodBenchmark({ eur_sqm: 2190, tier: "index", source: "VDI.ro" }, { eur_sqm: 2096, tier: "listings", sample: 17, rooms_matched: true }, 2);
    expect(b).toMatchObject({ eurSqm: 2190, tier: "index" });
    expect(saleBenchmarkSourceText(b)).toBe("VDI.ro");
  });
  it("names collected listings as the source", () => {
    expect(saleBenchmarkSourceText({ eurSqm: 2074, tier: "listings", sample: 16 })).toContain("16 anunțuri");
  });
});
