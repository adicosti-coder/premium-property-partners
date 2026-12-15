import { describe, expect, it } from "vitest";
import {
  buildEmberPrompt,
  parseEmberResults,
  sanitizeItems,
} from "../../supabase/functions/ember-qualification-test/emberTestPolicy";

describe("temporary Ember qualification test policy", () => {
  it("keeps only anonymized fields and strips phone and URL from text", () => {
    const items = sanitizeItems([{
      id_test: "T001", source_platform: "OLX", contact_signal: "necunoscut",
      title: "Apartament proprietar", description: "Sună 0722 123 456 https://example.ro/x",
      phone: "0722123456", source_url: "https://example.ro", contact_name: "Nume",
      price: "90000", rooms: 2, size: 54,
    }], "B");
    expect(items).toHaveLength(1);
    expect(items[0].description).not.toContain("0722");
    expect(items[0].description).not.toContain("example.ro");
    expect(items[0]).not.toHaveProperty("phone");
    expect(items[0].surface_sqm).toBe(54);
  });

  it("truncates stage A like the current classifier and caps batches", () => {
    const raw = Array.from({ length: 45 }, (_, i) => ({
      id_test: `T${String(i + 1).padStart(3, "0")}`,
      title: "x".repeat(200), description: "y".repeat(400),
    }));
    const items = sanitizeItems(raw, "A");
    expect(items).toHaveLength(40);
    expect(items[0].title).toHaveLength(120);
    expect(items[0].description).toHaveLength(240);
    expect(buildEmberPrompt(items, "A")).toContain("agency_probability");
  });

  it("validates ids, clamps scores and counts missing results", () => {
    const items = sanitizeItems([{ id_test: "T001" }, { id_test: "T002" }], "B");
    const out = parseEmberResults(JSON.stringify({ results: [{
      id_test: "T001", agency_probability: 140, seller_class: "agentie",
      extracted: { zone: "Centru", rooms: 2, price_eur: null, surface_sqm: 54, features: ["mobilat"], furnished: true },
      hotel_fit_score: 88, urgency_level: 12, reasoning: "semnale firmă",
    }, { id_test: "T999", agency_probability: 1 }] }), items, "B");
    expect(out.predictions[0].agency_probability).toBe(100);
    expect(out.predictions[0].urgency_level).toBe(10);
    expect(out.missingIds).toEqual(["T002"]);
    expect(out.formatErrors).toBe(2);
  });
});
