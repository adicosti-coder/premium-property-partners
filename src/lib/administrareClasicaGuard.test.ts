import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Guard tarif administrare închiriere normală (decizia lui Adrian,
 * 2026-12-28): 10% + TVA/lună, distinct de pachetele de regim hotelier
 * 15/18/20/25% + TVA. Tariful vechi „15–25% + TVA din chirie” nu revine
 * nici în politica lui Andrei, nici pe /preturi.
 */
const policy = readFileSync(
  "supabase/functions/_shared/andreiConversationPolicy.ts",
  "utf8",
);
const preturi = readFileSync("src/pages/Preturi.tsx", "utf8");

describe("administrare clasică 10% + TVA/lună", () => {
  it("politica Andrei citează tariful corect, fără cel vechi", () => {
    expect(policy).toContain("administrare clasică (închiriere normală) 10% + TVA/lună");
    expect(policy).toContain("administrare clasică, închiriere normală): 10% + TVA/lună");
    expect(policy).not.toContain("15–25% + TVA din chirie");
    expect(policy).not.toMatch(/administrare clasică[^.]*15–25%/);
  });

  it("intermedierea clasică rămâne 50-100% din prima chirie", () => {
    expect(policy).toContain("intermediere 50-100% din prima chirie");
  });

  it("/preturi publică tariful cu serviciile dovedite", () => {
    expect(preturi).toContain("Administrare închiriere normală (termen mediu & lung)");
    expect(preturi).toContain('"10% + TVA"');
    expect(preturi).toContain("/lună, din chiria încasată");
    for (const serviciu of [
      "Colectarea chiriei",
      "Relația cu chiriașul",
      "Coordonarea mentenanței",
      "Raportare financiară lunară",
    ]) {
      expect(preturi).toContain(serviciu);
    }
  });

  it("distincția față de pachetele hotelier e explicită", () => {
    expect(preturi).toContain("distinct de pachetele de regim hotelier 15/18/20/25% + TVA");
    expect(policy).toContain("distinct de pachetele de regim hotelier 15/18/20/25% + TVA");
    expect(preturi).not.toContain("15–25% + TVA din chirie");
  });
});
