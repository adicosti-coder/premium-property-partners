import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { ASSISTANT_MANAGEMENT_FEE, assistantCompanyFactsBlock } from "../../supabase/functions/_shared/assistantCompanyFacts";
import { SYSTEM_PROMPT_EN, SYSTEM_PROMPT_RO } from "../../supabase/functions/ai-chatbot/prompts";

const OUTDATED = [/4[.,]9\s*\/\s*5/, /98\s*%/, /ocupare[^\n]{0,25}9\d\s*%\+?/i, /occupancy[^\n]{0,25}9\d\s*%/i, /25\+\s*ani/];
const src = (p: string) => readFileSync(resolve(__dirname, "../..", p), "utf8");

describe("Andrei assistant approved facts", () => {
  const ro = assistantCompanyFactsBlock("ro");
  const en = assistantCompanyFactsBlock("en");

  it("states the guest score as 9,7/10", () => {
    expect(ro).toContain("9,7/10 pe Booking.com");
    expect(en).toContain("9.7/10 on Booking.com");
  });

  it("states occupancy only as a calculation assumption, not a public figure", () => {
    expect(ro).toContain("nu este cifră publică");
    expect(en).toContain("not a public figure");
    expect(ro).not.toContain("Ocupare anuală asumată");
  });

  it("keeps management between 15% and 25%", () => {
    expect(ASSISTANT_MANAGEMENT_FEE.min).toBe(15);
    expect(ASSISTANT_MANAGEMENT_FEE.max).toBe(25);
  });

  it("names the legal entity, Timișoara and the 0799 069 256 handoff", () => {
    for (const block of [ro, en]) {
      expect(block).toContain("SC Imo Business Centrum SRL");
      expect(block).toContain("Timișoara");
      expect(block).toContain("0799 069 256");
    }
  });

  it("legacy chatbot prompts include the approved facts", () => {
    expect(SYSTEM_PROMPT_RO).toContain(assistantCompanyFactsBlock("ro", "-"));
    expect(SYSTEM_PROMPT_EN).toContain(assistantCompanyFactsBlock("en", "-"));
  });

  it("no assistant prompt source keeps the old rating or occupancy", () => {
    const sources = {
      facts: ro + en,
      legacyRo: SYSTEM_PROMPT_RO,
      legacyEn: SYSTEM_PROMPT_EN,
      stream: src("supabase/functions/ai-chatbot-stream/index.ts"),
      voice: src("supabase/functions/voice-agent-context/index.ts"),
      widget: src("src/components/AIChatbot.tsx"),
    };
    for (const [name, text] of Object.entries(sources)) {
      for (const re of OUTDATED) expect({ name, match: text.match(re)?.[0] ?? null }).toEqual({ name, match: null });
    }
  });

  it("the streaming assistant injects the shared facts block", () => {
    expect(src("supabase/functions/ai-chatbot-stream/index.ts")).toContain("${assistantCompanyFactsBlock(language)}");
  });
  it("states current exit, photo, SLA and stay-tax terms without outdated claims", () => {
    expect(ro).toContain("250 EUR + TVA");
    expect(ro).toContain("preaviz scris de 30 de zile");
    expect(ro).toContain("150 EUR (75/75)");
    expect(ro).toContain("sub 1 oră (08:00–22:00)");
    expect(ro).toContain("RealTrust nu o colectează și nu o virează");
    expect(en).toContain("EUR 250 + VAT");
    const prompt = src("supabase/functions/ai-chatbot-stream/index.ts") + src("supabase/functions/ai-chatbot/prompts.ts");
    expect(prompt).not.toMatch(/fotografi[ea] profesional[ăe] gratuit|3[.,]000[.,]000|Free professional photo|Suport 24\/7\n/i);
  });
});
