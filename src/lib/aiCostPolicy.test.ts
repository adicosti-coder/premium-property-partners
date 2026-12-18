import { describe, expect, it } from "vitest";
import {
  capAiLoop, GEMINI_FREE_ENDPOINT, GEMINI_FREE_MODEL, LOVABLE_GATEWAY_ENDPOINT,
  mapAiChatModel, promptYieldLabel, resolveAiChatRoute,
} from "../../supabase/functions/_shared/aiCostPolicy";

describe("costuri AI vizibile și plafonate (18 decembrie 2026)", () => {
  it("cu cheia Gemini gratuită ruta e Gemini direct, cost 0 €", () => {
    const r = resolveAiChatRoute({ GEMINI_API_KEY: "g", LOVABLE_API_KEY: "l" });
    expect(r.provider).toBe("gemini-gratuit");
    expect(r.endpoint).toBe(GEMINI_FREE_ENDPOINT);
    expect(r.apiKey).toBe("g");
    expect(r.costLabel).toContain("0 €");
  });

  it("fără cheia gratuită rămâne rezerva Lovable, cu costul numit", () => {
    const r = resolveAiChatRoute({ LOVABLE_API_KEY: "l" });
    expect(r.provider).toBe("lovable-credite");
    expect(r.endpoint).toBe(LOVABLE_GATEWAY_ENDPOINT);
    expect(r.costLabel).toContain("credite Lovable");
  });

  it("modelele vechi de text se traduc pe modelul gratuit dovedit", () => {
    for (const m of ["google/gemini-3.8-flash", "google/gemini-3.1-flash-lite", "openai/gpt-6-luna", "z-ai/glm-5.2"]) {
      expect(mapAiChatModel("gemini-gratuit", m)).toBe(GEMINI_FREE_MODEL);
    }
    expect(mapAiChatModel("lovable-credite", "google/gemini-3.8-flash")).toBe("google/gemini-3.8-flash");
    expect(mapAiChatModel("gemini-gratuit", "google/gemini-3.1-flash-lite-image"))
      .toBe("google/gemini-3.1-flash-lite-image");
  });

  it("bucla e tăiată la plafon și restul e anunțat", () => {
    expect(capAiLoop([1, 2, 3, 4], 2)).toEqual({ batch: [1, 2], remaining: 2 });
    expect(capAiLoop([1], 20)).toEqual({ batch: [1], remaining: 0 });
  });

  it("ROI-ul brut nu intră în prompt peste plafonul aprobat", () => {
    expect(promptYieldLabel(19.7)).toBe("până la 9,4% net estimat");
    expect(promptYieldLabel("11,0")).toBe("până la 9,4% net estimat");
    expect(promptYieldLabel(8.25)).toBe("8,3% net estimat");
    expect(promptYieldLabel(null)).toBeNull();
    expect(promptYieldLabel("")).toBeNull();
  });
});
