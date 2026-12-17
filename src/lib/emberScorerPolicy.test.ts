import { describe, expect, it } from "vitest";
import {
  buildEmberScorerPrompt,
  parseEmberScorerResult,
} from "../../supabase/functions/_shared/emberScorerPolicy";

describe("emberScorerPolicy", () => {
  it("promptul e anonimizat: fără telefon, URL sau nume de contact", () => {
    const prompt = buildEmberScorerPrompt({
      title: "Apartament 2 camere, sunați 0724 123 456",
      description: "Proprietar, detalii pe https://example.ro/anunt sau 0740-111-222",
      price: 90000, currency: "EUR", zone: "Lipovei", rooms: 2, size: 51,
      source_platform: "publi24.ro",
    });
    expect(prompt).not.toContain("0724");
    expect(prompt).not.toContain("0740");
    expect(prompt).not.toContain("example.ro");
    expect(prompt).toContain("[telefon]");
    expect(prompt).toContain("Lipovei");
  });

  it("parsează ieșirea validă și taie valorile la capete", () => {
    const r = parseEmberScorerResult(JSON.stringify({
      lead_score: 140, category: "hotelier", is_owner_direct: true,
      hotel_potential: 85, urgency_signals: ["negociabil"],
      owner_sentiment: "deschis", urgency_level: 99,
      reasoning: "Proprietar direct.", recommended_pitch: "Administrare hotelieră.",
    }));
    expect(r.lead_score).toBe(100);
    expect(r.urgency_level).toBe(10);
    expect(r.category).toBe("hotelier");
    expect(r.owner_sentiment).toBe("deschis");
  });

  it("enum-urile necunoscute cad pe neutru, JSON-ul invalid aruncă", () => {
    const r = parseEmberScorerResult('{"lead_score":40,"category":"altceva","owner_sentiment":"x"}');
    expect(r.category).toBe("vanzare");
    expect(r.owner_sentiment).toBe("neutru");
    expect(r.is_owner_direct).toBe(false);
    expect(() => parseEmberScorerResult("nu e json")).toThrow();
    expect(() => parseEmberScorerResult("[1,2]")).toThrow();
  });
});
