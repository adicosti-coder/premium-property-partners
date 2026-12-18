import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Vocea live pe Gemini gratuit direct (Adrian, 18 decembrie 2026):
 * conversația din voice-agent-twiml trece prin ruta partajată freeAi
 * (Gemini direct gratuit; gateway-ul Lovable doar rezervă numită cinstit
 * fără cheia Gemini), niciodată fetch direct la gateway. Lecțiile aprobate
 * rămân în prompt.
 */
const read = (file: string) => readFileSync(resolve(process.cwd(), file), "utf-8");

describe("live voice runs on free Gemini direct", () => {
  const twiml = read("supabase/functions/voice-agent-twiml/index.ts");

  it("never fetches the Lovable gateway directly", () => {
    expect(twiml).not.toContain("ai.gateway.lovable.dev");
  });

  it("routes both live calls through freeAi", () => {
    expect(twiml).toContain('from "../_shared/freeAi.ts"');
    expect(twiml.match(/aiChatUrl\(\)/g)?.length).toBe(2);
    expect(twiml).toContain("aiChatKey()");
    expect(twiml).toContain('aiChatModel("google/gemini-3.1-flash-lite")');
    expect(twiml).toContain('aiChatModel("google/gemini-3.8-flash")');
  });

  it("keeps the approved lessons block in the prompt", () => {
    expect(twiml).toContain("fetchAndreiLessonsBlock");
  });
});
