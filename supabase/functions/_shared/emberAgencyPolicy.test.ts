import { describe, expect, it, vi } from "vitest";
import {
  agencyClassifierAttempts,
  buildEmberAgencyItems,
  EMBER_AGENCY_MODEL,
  markAgencyReason,
  parseEmberAgencyResults,
  runAgencyClassification,
} from "./emberAgencyPolicy";

const GEMINI_MODEL = "gemini-3.6-flash";

describe("agency classification Gemini fallback (Adrian, 22 Dec 2026)", () => {
  it("keeps Ember first and Gemini only as the reserve", () => {
    expect(
      agencyClassifierAttempts({ modelApiKey: "k1", geminiApiKey: "k2", geminiModel: GEMINI_MODEL }),
    ).toEqual([
      { provider: "ember", model: EMBER_AGENCY_MODEL },
      { provider: "gemini", model: GEMINI_MODEL },
    ]);
    // Fără cheia Ember, rezerva poate clasifica; fără nicio cheie, nimic.
    expect(
      agencyClassifierAttempts({ modelApiKey: null, geminiApiKey: "k2", geminiModel: GEMINI_MODEL }),
    ).toEqual([{ provider: "gemini", model: GEMINI_MODEL }]);
    expect(
      agencyClassifierAttempts({ modelApiKey: " ", geminiApiKey: null, geminiModel: GEMINI_MODEL }),
    ).toEqual([]);
  });

  it("never calls Gemini after an Ember success", async () => {
    const attempts = agencyClassifierAttempts({
      modelApiKey: "k1",
      geminiApiKey: "k2",
      geminiModel: GEMINI_MODEL,
    });
    const runner = vi.fn(async (attempt) => `scoruri-${attempt.provider}`);
    const run = await runAgencyClassification(attempts, runner);
    expect(run.value).toBe("scoruri-ember");
    expect(run.attempt).toEqual({ provider: "ember", model: EMBER_AGENCY_MODEL });
    expect(run.fellBack).toBe(false);
    expect(run.primaryErrors).toEqual([]);
    expect(runner).toHaveBeenCalledTimes(1);
  });

  it("falls back to Gemini on the Ember 402 billing error, same output shape", async () => {
    const items = buildEmberAgencyItems([
      { id: "a1", title: "Apartament 2 camere Lipovei", description: "Proprietar, fără agenții", source_platform: "olx" },
    ]);
    const attempts = agencyClassifierAttempts({
      modelApiKey: "k1",
      geminiApiKey: "k2",
      geminiModel: GEMINI_MODEL,
    });
    const runner = vi.fn(async (attempt) => {
      if (attempt.provider === "ember") {
        throw new Error('Meta Model API 402: {"error":"billing_not_configured"}');
      }
      // Aceeași schemă de ieșire ca Ember, parsată de același parser.
      return parseEmberAgencyResults(
        JSON.stringify({
          results: [
            { id_test: "L001", agency_probability: 12, seller_class: "proprietar", reasoning: "Proprietar declarat" },
          ],
        }),
        items,
      ).results;
    });
    const run = await runAgencyClassification(attempts, runner);
    expect(run.attempt).toEqual({ provider: "gemini", model: GEMINI_MODEL });
    expect(run.fellBack).toBe(true);
    expect(run.primaryErrors[0]).toContain("402");
    expect(run.value).toEqual([{ id: "a1", score: 12, reason: "Proprietar declarat" }]);
    expect(runner).toHaveBeenCalledTimes(2);
  });

  it("fails clean naming both providers when Ember and Gemini both error", async () => {
    const attempts = agencyClassifierAttempts({
      modelApiKey: "k1",
      geminiApiKey: "k2",
      geminiModel: GEMINI_MODEL,
    });
    await expect(
      runAgencyClassification(attempts, async (attempt) => {
        throw new Error(attempt.provider === "ember" ? "Meta Model API 402" : "Gemini direct 429");
      }),
    ).rejects.toThrow(/ember.*402.*gemini.*429/s);
    await expect(runAgencyClassification([], async () => "x")).rejects.toThrow(/lipsesc/);
  });

  it("marks the classifying model in the stored reason, within 200 chars", () => {
    expect(markAgencyReason("Semne de agenție", { provider: "ember", model: EMBER_AGENCY_MODEL }, false))
      .toBe(`Semne de agenție [clasificat: ${EMBER_AGENCY_MODEL}]`);
    const marked = markAgencyReason(
      "x".repeat(300),
      { provider: "gemini", model: GEMINI_MODEL },
      true,
    );
    expect(marked.length).toBeLessThanOrEqual(200);
    expect(marked).toContain(`[clasificat: ${GEMINI_MODEL}, rezervă după eroare Ember]`);
  });
});
