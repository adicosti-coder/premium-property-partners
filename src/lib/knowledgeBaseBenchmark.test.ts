import { describe, expect, it } from "vitest";
import {
  buildBenchmarkChunks,
  canonicalZoneKey,
  isCleanBenchmarkListing,
  normalizeZoneKey,
  selectKnowledgeFragment,
  zoneKeyVariants,
  type KbListingRow,
} from "../../supabase/functions/_shared/knowledgeBaseBenchmark";

const clean = (over: Partial<KbListingRow> = {}): KbListingRow => ({
  zone: "Torontalului",
  category: "vanzare",
  price: 110000,
  rooms: 2,
  size: 55,
  is_active: true,
  duplicate_of: null,
  seller_type: "privat",
  agency_suspicion_score: 10,
  private_confirmed_at: null,
  ...over,
});

const many = (n: number, over: Partial<KbListingRow> = {}) =>
  Array.from({ length: n }, (_, i) => clean({ price: 100000 + i * 1000, ...over }));

describe("Knowledge Base pe regula de benchmark (Adrian, 18 dec 2026)", () => {
  it("normalizează zona exact, cu diacritice", () => {
    expect(normalizeZoneKey("Complex Studențesc")).toBe("complex-studentesc");
    expect(normalizeZoneKey("  Calea  Aradului ")).toBe("calea-aradului");
  });

  it("agențiile nu intră în mediane: seller agenție sau scor ≥85", () => {
    expect(isCleanBenchmarkListing(clean({ seller_type: "agentie" }))).toBe(false);
    expect(isCleanBenchmarkListing(clean({ seller_type: "de_verificat", agency_suspicion_score: 85 }))).toBe(false);
    expect(isCleanBenchmarkListing(clean({ seller_type: "de_verificat", agency_suspicion_score: 84 }))).toBe(true);
    // Proprietarul confirmat privat rămâne, ca în prospect_agency_excluded.
    expect(isCleanBenchmarkListing(clean({ seller_type: "de_verificat", agency_suspicion_score: 95, private_confirmed_at: "2026-12-18" }))).toBe(true);
  });

  it("inactive, duplicate și suprafețe suspecte sunt excluse", () => {
    expect(isCleanBenchmarkListing(clean({ is_active: false }))).toBe(false);
    expect(isCleanBenchmarkListing(clean({ duplicate_of: "x" }))).toBe(false);
    expect(isCleanBenchmarkListing(clean({ size: 545 }))).toBe(false);
    expect(isCleanBenchmarkListing(clean({ rooms: null }))).toBe(false);
  });

  it("mediana colectată cere minimum 10 curate, zonă+camere exacte, €/mp", () => {
    const chunks = buildBenchmarkChunks(many(10), []);
    expect(chunks).toHaveLength(1);
    expect(chunks[0].metadata.tier).toBe("listings");
    expect(chunks[0].metadata.sample_size).toBe(10);
    expect(chunks[0].metadata.rooms).toBe(2);
    expect(chunks[0].content).toContain("€/mp");
    expect(chunks[0].content).toContain("fără agenții");
    // 9 curate + 5 agenții nu fac pragul.
    const mixed = buildBenchmarkChunks(
      [...many(9), ...many(5, { seller_type: "agentie" })],
      [],
    );
    expect(mixed).toHaveLength(0);
    // Camere diferite nu se amestecă.
    const split = buildBenchmarkChunks([...many(6), ...many(6, { rooms: 3, size: 75 })], []);
    expect(split).toHaveLength(0);
  });

  it("sub prag cade pe indicele extern cu sursa numită; fără indice, null", () => {
    const indices = [{ zone_key: "torontalului", rooms: 0, sale_eur_sqm: 2253, rent_eur_month: 500, source: "VDI.ro oct. 2026" }];
    const chunks = buildBenchmarkChunks(many(4), indices);
    const sale = chunks.find((c) => c.listing_type === "vanzare");
    expect(sale?.metadata.tier).toBe("index");
    expect(sale?.content).toContain("VDI.ro oct. 2026");
    expect(sale?.content).toContain("2.253 €/mp");
    expect(buildBenchmarkChunks(many(4), [])).toHaveLength(0);
  });

  it("fragmentul: mediană exactă întâi, apoi indice, altă zonă = null", () => {
    const indices = [{ zone_key: "torontalului", rooms: 0, sale_eur_sqm: 2253, rent_eur_month: 500, source: "VDI.ro oct. 2026" }];
    const withMedian = buildBenchmarkChunks(many(12), indices);
    const frag = selectKnowledgeFragment(withMedian, { zone: "Torontalului", rooms: 2, category: "vanzare" });
    expect(frag).toContain("anunțuri colectate de RealTrust");
    expect(frag).toContain("până la 9,4% net");
    expect(frag).toContain("Nu vorbi despre tranzacții reale");
    // 3 camere fără mediană proprie: indicele pe zonă (toate camerele).
    const frag3 = selectKnowledgeFragment(withMedian, { zone: "torontalului", rooms: 3, category: "vanzare" });
    expect(frag3).toContain("Indice extern");
    // Altă zonă sau categorie greșită: nicio cifră.
    expect(selectKnowledgeFragment(withMedian, { zone: "Iosefin", rooms: 2, category: "vanzare" })).toBeNull();
    expect(selectKnowledgeFragment(withMedian, { zone: "Torontalului", rooms: 2, category: "hotelier" })).toBeNull();
  });

  it("aliasurile de zonă, ca în calculator: Centru prinde indicele central", () => {
    expect(canonicalZoneKey("Centru")).toBe("central");
    expect(canonicalZoneKey("Ultracentral")).toBe("central");
    expect(canonicalZoneKey("Cetate")).toBe("central");
    expect(canonicalZoneKey("Iosefin")).toBe("central");
    expect(canonicalZoneKey("Nord One")).toBe("nordone");
    expect(canonicalZoneKey("Calea Torontalului")).toBe("torontalului");
    expect(canonicalZoneKey("Complexul Studențesc")).toBe("complex-studentesc");
    // Zona fără alias rămâne cheia ei exactă, niciodată altă zonă.
    expect(canonicalZoneKey("Lipovei")).toBe("lipovei");
    expect(zoneKeyVariants("Centru")).toContain("central");
    expect(zoneKeyVariants("")).toEqual([]);
    const indices = [{ zone_key: "central", rooms: 0, sale_eur_sqm: 2400, rent_eur_month: 650, source: "VDI.ro oct. 2026" }];
    const chunks = buildBenchmarkChunks(many(3, { zone: "Centru" }), indices);
    const frag = selectKnowledgeFragment(chunks, { zone: "Centru", rooms: 2, category: "vanzare" });
    expect(frag).toContain("Indice extern");
    expect(frag).toContain("2.400 €/mp");
    // Altă zonă fără alias spre central: tot null.
    expect(selectKnowledgeFragment(chunks, { zone: "Lipovei", rooms: 2, category: "vanzare" })).toBeNull();
  });

  it("mediana grupează aliasurile aceleiași zone canonice, camerele rămân exacte", () => {
    const chunks = buildBenchmarkChunks(
      [...many(5, { zone: "Centru" }), ...many(5, { zone: "Iosefin" })],
      [],
    );
    expect(chunks).toHaveLength(1);
    expect(chunks[0].zone).toBe("central");
    expect(chunks[0].metadata.sample_size).toBe(10);
    // 9 pe aliasuri + 5 agenții nu fac pragul.
    const mixed = buildBenchmarkChunks(
      [...many(9, { zone: "Centru" }), ...many(5, { zone: "Cetate", seller_type: "agentie" })],
      [],
    );
    expect(mixed).toHaveLength(0);
  });
});
