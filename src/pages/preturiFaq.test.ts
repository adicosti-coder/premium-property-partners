import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const read = (file: string) => readFileSync(resolve(process.cwd(), file), "utf-8");

const preturi = read("src/pages/Preturi.tsx");
const phrases = JSON.parse(read("public/i18n/en-phrases.json")) as Record<string, string>;

const OLD_RO_CLAIM =
  "Setup-ul (smart lock, fotografii, listare pe canale) este inclus în comision.";
const OLD_EN_CLAIM =
  "Setup (smart lock, photos, channel listing) is included in the commission.";

describe("Preturi FAQ — setup costs are package-specific", () => {
  it("drops the generic claim that setup is always included in the commission", () => {
    expect(preturi).not.toContain(OLD_RO_CLAIM);
    expect(preturi).not.toContain(OLD_EN_CLAIM);
    expect(phrases[OLD_RO_CLAIM]).toBeUndefined();
  });

  it("says in Romanian that what the setup includes depends on the package", () => {
    expect(preturi).toContain("Ce include setup-ul în comision depinde de pachet");
  });

  it("says in English that what the setup includes depends on the package", () => {
    expect(preturi).toContain("What the setup includes in the commission depends on the package");
  });

  it("states the Esențial 18% photos split 50% owner / 50% RealTrust in both languages", () => {
    expect(preturi).toContain(
      "fotografiile profesionale se plătesc 50% de proprietar și 50% de RealTrust",
    );
    expect(preturi).toContain(
      "professional photos are paid 50% by the owner and 50% by RealTrust",
    );
  });

  it("states the 50/50 photo split applies to all packages in both languages", () => {
    expect(preturi).toContain("la toate pachetele (Starter 15%, Esențial 18%, Standard 20%, Premium 25%), fotografiile profesionale se plătesc 50% de proprietar și 50% de RealTrust");
    expect(preturi).toContain("for all packages (Starter 15%, Essential 18%, Standard 20%, Premium 25%), professional photos are paid 50% by the owner and 50% by RealTrust");
    expect(preturi).not.toContain('"Fotografii profesionale", included: false');
  });

  it("keeps smart lock and 10+ channels limited to Standard and Premium", () => {
    expect(preturi).toContain(
      "Standard 20% și Premium 25% includ în comision self check-in 24/7 cu smart lock și listarea pe 10+ canale premium",
    );
    expect(preturi).toContain(
      "Standard 20% and Premium 25% include 24/7 self check-in with a smart lock and listing on 10+ premium channels in the commission",
    );
  });

  it("keeps the FAQ answers available in Romanian and English", () => {
    expect(preturi).toContain("const pricingFaqItems = {\n    ro: [");
    expect(preturi).toContain("en: [");
    expect(preturi).toContain("}[lang];");
  });
});
