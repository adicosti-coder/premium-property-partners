import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Guard: răspunsul instant al lui Andrei de pe site pentru administrarea
 * clasică dă tariful confirmat de Adrian (10% + TVA/lună) și termenii,
 * înaintea răspunsului generic /administr/ cu cele două variante.
 */
const chatbot = readFileSync("src/components/AIChatbot.tsx", "utf8");

describe("andrei site clasic guard", () => {
  it("răspunsul instant clasic există cu tariful și termenii confirmați", () => {
    const classic = chatbot.indexOf("/clasic|termen lung|property management/i");
    expect(classic).toBeGreaterThan(-1);
    const line = chatbot.slice(classic, chatbot.indexOf("\n", classic));
    expect(line).toContain("10% + TVA/lună");
    expect(line).toContain("50–100%");
    expect(line).toContain("minimă 1 an");
    expect(line).toContain("vânzarea imobilului");
    expect(line).toContain("15–25% + TVA");
  });

  it("intrarea clasică e înaintea genericului /administr/", () => {
    const classic = chatbot.indexOf("/clasic|termen lung|property management/i");
    const generic = chatbot.indexOf("[/administr|property management|gestion/i");
    expect(classic).toBeGreaterThan(-1);
    expect(generic).toBeGreaterThan(classic);
  });
});
