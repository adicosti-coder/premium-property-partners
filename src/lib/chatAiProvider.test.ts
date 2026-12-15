import { describe, expect, it } from "vitest";
import {
  chatAiVisitorError, mapChatModel, resolveChatAiConfig,
} from "../../supabase/functions/_shared/chatAiProvider";

describe("furnizorul AI al lui Andrei (Lovable implicit, Gemini opt-in)", () => {
  it("fără variabile rămâne pe gateway-ul Lovable, ca azi", () => {
    const ai = resolveChatAiConfig({ LOVABLE_API_KEY: "lovable-key" });
    expect(ai.provider).toBe("lovable");
    expect(ai.model).toBe("google/gemini-3-flash-preview");
    expect(ai.endpoint).toBe("https://ai.gateway.lovable.dev/v1/chat/completions");
    expect(ai.apiKey).toBe("lovable-key");
    expect(ai.fellBackToLovable).toBe(false);
  });

  it("AI_CHAT_PROVIDER=gemini cu secret comută pe Google direct, același model", () => {
    const ai = resolveChatAiConfig({
      AI_CHAT_PROVIDER: "gemini", GEMINI_API_KEY: "gemini-key", LOVABLE_API_KEY: "lovable-key",
    });
    expect(ai.provider).toBe("gemini");
    expect(ai.model).toBe("gemini-3-flash-preview");
    expect(ai.endpoint).toBe("https://generativelanguage.googleapis.com/v1beta/openai/chat/completions");
    expect(ai.apiKey).toBe("gemini-key");
    expect(ai.fellBackToLovable).toBe(false);
  });

  it("gemini cerut fără secret cade sigur înapoi pe Lovable", () => {
    const ai = resolveChatAiConfig({ AI_CHAT_PROVIDER: "gemini", LOVABLE_API_KEY: "lovable-key" });
    expect(ai.provider).toBe("lovable");
    expect(ai.apiKey).toBe("lovable-key");
    expect(ai.fellBackToLovable).toBe(true);
  });

  it("secretul Gemini singur nu comută nimic fără opt-in explicit", () => {
    const ai = resolveChatAiConfig({ GEMINI_API_KEY: "gemini-key", LOVABLE_API_KEY: "lovable-key" });
    expect(ai.provider).toBe("lovable");
    expect(ai.fellBackToLovable).toBe(false);
  });

  it("valori necunoscute sau cu spații/majuscule sunt tratate sigur", () => {
    expect(resolveChatAiConfig({ AI_CHAT_PROVIDER: " Gemini ", GEMINI_API_KEY: "k" }).provider).toBe("gemini");
    expect(resolveChatAiConfig({ AI_CHAT_PROVIDER: "altceva", GEMINI_API_KEY: "k", LOVABLE_API_KEY: "l" }).provider).toBe("lovable");
    expect(resolveChatAiConfig({ AI_CHAT_PROVIDER: "gemini", GEMINI_API_KEY: "  ", LOVABLE_API_KEY: "l" }).fellBackToLovable).toBe(true);
  });

  it("fără nicio cheie nu există rută utilizabilă", () => {
    expect(resolveChatAiConfig({}).apiKey).toBeNull();
    expect(resolveChatAiConfig({ AI_CHAT_PROVIDER: "gemini" }).apiKey).toBeNull();
  });

  it("maparea modelului scoate prefixul google/ doar pentru Gemini", () => {
    expect(mapChatModel("gemini")).toBe("gemini-3-flash-preview");
    expect(mapChatModel("lovable")).toBe("google/gemini-3-flash-preview");
  });

  it("eroarea către vizitator rămâne aceeași; 402 e doar al gateway-ului Lovable", () => {
    expect(chatAiVisitorError("lovable", 402)).toBe("payment_required");
    expect(chatAiVisitorError("lovable", 429)).toBe("ai_rate_limit");
    expect(chatAiVisitorError("gemini", 429)).toBe("ai_rate_limit");
    expect(chatAiVisitorError("gemini", 400)).toBe("ai_error");
    expect(chatAiVisitorError("gemini", 403)).toBe("ai_error");
    expect(chatAiVisitorError("gemini", 503)).toBe("ai_error");
  });
});
