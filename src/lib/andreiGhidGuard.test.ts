import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Guard întrebări din ghid în Andrei (2026-12-28): plasa de siguranță
 * administrare clasică 10% + TVA/lună cu termenii confirmați, randament
 * plafonat la 9,4%, trimitere la calculator și ghid, fără garanții.
 */
const policy = readFileSync(
  "supabase/functions/_shared/andreiConversationPolicy.ts",
  "utf8",
);

describe("Andrei răspunde din ghidul de decizie", () => {
  it("blocul ghidului există și intră pe ramurile închiriere/cazare", () => {
    expect(policy).toContain("ANDREI_GUIDE_QA");
    expect(policy).toContain("ÎNTREBĂRI DIN GHIDUL DE DECIZIE");
    expect(policy).toContain("${ANDREI_GUIDE_QA}");
  });

  it("plasa de siguranță cu termenii confirmați", () => {
    for (const termen of [
      "PLASA DE SIGURANȚĂ",
      "administrare clasică: 10% + TVA/lună",
      "50–100% din chirie, intermediere separată",
      "Durata administrării clasice: minim 1 an",
      "ieșirea este posibilă la vânzarea imobilului, cu preluarea contractului de închiriere, respectiv de administrare, de noul proprietar",
      "verificarea efectuării plăților chiriei, utilităților și cheltuielilor de asociație",
      "raportul reparațiilor necesare",
    ]) {
      expect(policy).toContain(termen);
    }
  });

  it("randament plafonat, fără garanție, cu trimitere la calculator și ghid", () => {
    expect(policy).toContain("până la 9,4% net");
    expect(policy).toContain("nu cita randament peste 9,4%");
    expect(policy).toContain("realtrust.ro/calculator-randament");
    expect(policy).toContain("realtrust.ro/ghid-proprietari-timisoara");
    expect(policy).not.toMatch(/(?<!Nu )garantăm (randamentul|venitul|chiria)/i);
  });

  it("pachetele și ieșirea rămân cele aprobate", () => {
    expect(policy).toContain("Starter 15% + TVA, Esențial 18% + TVA, Standard 20% + TVA, Premium 25% + TVA");
    expect(policy).toContain("250 € + TVA se aplică doar la ieșirea în primele 90 de zile");
    expect(policy).toContain("după 90 de zile, ieșirea cu preaviz de 30 de zile este gratuită");
  });
});
