import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Guard pentru pagina ghidului de decizie: cifrele aprobate rămân cele din
 * businessFacts, pachetele/ieșirea/foto sunt cele publicate, randamentul e
 * plafonat cu definiție, fără promisiune de venit pasiv.
 */
const page = readFileSync("src/pages/GhidProprietari.tsx", "utf8");
const app = readFileSync("src/App.tsx", "utf8");

describe("ghid proprietari guard", () => {
  it("ruta e înregistrată", () => {
    expect(app).toContain('path="/ghid-proprietari-timisoara"');
  });

  it("cifrele vin din businessFacts, nu scrise de mână", () => {
    expect(page).toContain("HOST_TRUST.managedProperties");
    expect(page).toContain("HOST_TRUST.bookingReviews");
    expect(page).not.toMatch(/587 de recenzii/);
  });

  it("pachetele și ieșirea sunt cele aprobate", () => {
    for (const fee of ["15% + TVA", "18% + TVA", "20% + TVA", "25% + TVA"]) {
      expect(page).toContain(fee);
    }
    expect(page).toContain("După 90 de zile, ieși gratuit, cu preaviz de 30 de zile");
    expect(page).toContain("250 € + TVA");
    expect(page).toContain("50/50 la toate pachetele");
  });

  it("randamentul e plafonat, cu definiția netului", () => {
    expect(page).toContain("6,5–9,4%");
    expect(page).toContain("până la 9,4%");
    expect(page).toContain("Definiția netului, aceeași peste tot");
    expect(page).not.toMatch(/11,0%|10,8%/);
  });

  it("fără promisiune de venit pasiv sau garantat", () => {
    expect(page).toContain("Nu-ți promit venit pasiv");
    expect(page).not.toMatch(/venit garantat|ocupare garantată|triplăm/i);
  });

  it("locul pentru vocea lui Adrian e marcat, fără citat inventat", () => {
    expect(page).toContain("[Vocea lui Adrian:");
  });

  it("selecție, studiu de caz și Second Opinion sunt prezente", () => {
    expect(page).toContain("Ce nu facem și cui nu i se potrivește");
    expect(page).toContain("Selecția, nu volumul");
    expect(page).toContain("Fără cifre inventate înainte/după");
    expect(page).toContain("Second Opinion — audit de 15 minute");
  });
});
