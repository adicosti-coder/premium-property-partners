import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const detail = readFileSync(join(process.cwd(), "src/pages/PropertyDetail.tsx"), "utf8");
const similar = readFileSync(join(process.cwd(), "src/components/SimilarProperties.tsx"), "utf8");

describe("sale offer improvements", () => {
  it("shows price per sqm next to the sale price", () => {
    expect(detail).toContain("€{perSqm.toLocaleString('ro-RO')}/m²");
  });
  it("uses approximate area map for sale, no exact coordinates", () => {
    expect(detail).toContain("Zona aproximativă pe hartă");
    expect(detail).toContain("normalizedListingType === 'vanzare' ? null");
  });
  it("similar properties are filtered to the same listing type", () => {
    expect(similar).toContain('query.eq("listing_type", listingType)');
  });
  it("viewing form collects name and phone via submitLead", () => {
    expect(detail).toContain("Cere o vizionare");
    expect(detail).toContain("source: 'vizionare_oferta_vanzare'");
    expect(detail).toContain("submitLead({");
  });
});
