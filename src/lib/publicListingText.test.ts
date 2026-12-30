import { describe, expect, it } from "vitest";
import { cleanPublicListingText, cleanPublicListingTitle } from "./publicListingText";
import { cleanTitle } from "../../supabase/functions/_shared/prospectQuality";

const BANNED = /proprietar|persoan[aă] fizic[aă]|f[aă]r[aă] comision|comision[^.\n]*0\s*%|f[aă]r[aă] agen/i;

describe("curățare limbaj vânzător privat din textul public", () => {
  it("titlul RT-139 Giroc", () => {
    const cleaned = cleanPublicListingTitle(
      "Proprietar Giroc mobilat utilat nou ap parter 2 camere, mobilat si utilat cu 2 locuri de parcare",
    );
    expect(cleaned).not.toMatch(BANNED);
    expect(cleaned).toContain("Giroc");
    expect(cleaned).toContain("2 locuri de parcare");
  });

  it("proprietari, persoană fizică, fără comision, fără agenție", () => {
    for (const raw of [
      "Proprietari vând apartament 2 camere Centru, fără comision",
      "Persoană fizică închiriez garsonieră, comision 0%",
      "Apartament de vânzare (proprietar, fără agenție)",
      "Vând direct de proprietar, nu sunt agenție",
      "Proprietar vând casă în Giroc",
    ]) {
      expect(cleanPublicListingTitle(raw), raw).not.toMatch(BANNED);
      expect(cleanTitle(raw), raw).not.toMatch(BANNED);
    }
  });

  it("descrierea păstrează informația, scoate formulările", () => {
    const cleaned = cleanPublicListingText(
      "Proprietar vând apartament 2 camere în Giroc, mobilat nou.\nFără comision, persoană fizică. Parcare inclusă.",
    );
    expect(cleaned).not.toMatch(BANNED);
    expect(cleaned).toContain("2 camere în Giroc");
    expect(cleaned).toContain("Parcare inclusă");
  });

  it("alt text curat, proprietate neatinsă", () => {
    expect(cleanPublicListingText("Proprietar Giroc – fotografie 1")).toBe("Giroc – fotografie 1");
    expect(cleanPublicListingTitle("Proprietate premium în Centru")).toBe("Proprietate premium în Centru");
  });

  it("comision proprietar: 0% și comision: 0% în descriere (Calea Martirilor)", () => {
    for (const raw of [
      "Comision proprietar: 0%",
      "Comision: 0%",
      "Comision de 0%, garsonieră decomandată",
      "0% comision proprietar",
    ]) {
      expect(cleanPublicListingText(raw), raw).not.toMatch(BANNED);
      expect(cleanTitle(raw), raw).not.toMatch(BANNED);
    }
    const cleaned = cleanPublicListingText(
      "Garsonieră decomandată. Comision proprietar: 0%. Comision chiriaș: conform politicii standard a agenției.",
    );
    expect(cleaned).not.toMatch(BANNED);
    expect(cleaned).toContain("Garsonieră decomandată");
    expect(cleaned).toContain("conform politicii standard a agenției");
  });

  it("colectarea salvează titlul curat", () => {
    expect(cleanTitle("Proprietar vând apartament ultracentral, fără comision")).not.toMatch(BANNED);
  });
});
