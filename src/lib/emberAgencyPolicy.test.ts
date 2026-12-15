import { describe, expect, it } from "vitest";
import {
  buildEmberAgencyItems,
  buildEmberAgencyPrompt,
  EMBER_AGENCY_MODEL,
  parseEmberAgencyResults,
} from "../../supabase/functions/_shared/emberAgencyPolicy";

describe("Ember agency classification policy", () => {
  it("uses the Standard model, never a Contributor variant", () => {
    expect(EMBER_AGENCY_MODEL).toBe("muse-ember-1.1");
    expect(EMBER_AGENCY_MODEL).not.toContain("contributor");
  });

  it("anonymizes listings: opaque ids, no phone or URL, tested truncations", () => {
    const items = buildEmberAgencyItems([{
      id: "real-listing-uuid",
      title: `Apartament proprietar ${"x".repeat(200)}`,
      description: `Sună 0722 123 456 sau https://example.ro/anunt ${"y".repeat(400)}`,
      source_platform: "OLX",
    }]);
    expect(items).toHaveLength(1);
    expect(items[0].batch_id).toBe("L001");
    expect(items[0].title).toHaveLength(120);
    expect(items[0].description).toHaveLength(240);
    const prompt = buildEmberAgencyPrompt(items);
    expect(prompt).not.toContain("real-listing-uuid");
    expect(prompt).not.toContain("0722");
    expect(prompt).not.toContain("example.ro");
    expect(prompt).toContain("contact=necunoscut");
    expect(prompt).toContain("agency_probability");
  });

  it("caps batches at 40 like the tested stage A", () => {
    const listings = Array.from({ length: 45 }, (_, i) => ({
      id: `id-${i}`,
      title: "Apartament",
      description: "Descriere",
      source_platform: "Publi24",
    }));
    expect(buildEmberAgencyItems(listings)).toHaveLength(40);
  });

  it("maps batch ids back, clamps scores and reports missing listings", () => {
    const items = buildEmberAgencyItems([
      { id: "uuid-a", title: "A", description: "", source_platform: "OLX" },
      { id: "uuid-b", title: "B", description: "", source_platform: "OLX" },
    ]);
    const out = parseEmberAgencyResults(JSON.stringify({
      results: [
        { id_test: "L001", agency_probability: 140, seller_class: "agentie", reasoning: "semnale firmă" },
        { id_test: "L999", agency_probability: 10, seller_class: "neclar", reasoning: "necunoscut" },
        { id_test: "L001", agency_probability: 5, seller_class: "proprietar", reasoning: "duplicat" },
      ],
    }), items);
    expect(out.results).toEqual([{ id: "uuid-a", score: 100, reason: "semnale firmă" }]);
    expect(out.missingIds).toEqual(["uuid-b"]);
    expect(out.formatErrors).toBe(3);
  });

  it("throws on invalid model JSON so no score is applied", () => {
    const items = buildEmberAgencyItems([
      { id: "uuid-a", title: "A", description: "", source_platform: "OLX" },
    ]);
    expect(() => parseEmberAgencyResults("not json", items)).toThrow();
  });
});
