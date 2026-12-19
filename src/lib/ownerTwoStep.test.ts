import { describe, expect, it } from "vitest";
import {
  TWO_STEP_BUTTONS, TWO_STEP_OPT_OUT_CLOSING, WA_OWNER_TWO_STEP_BODY,
  WA_OWNER_TWO_STEP_TEMPLATE, classifyTwoStepFirstReply, classifyTwoStepSecondReply,
  isIshoListing, isOwnerOutreachTemplate, ownerOutreachConsentCheck,
  twoStepGreeting, twoStepSecondMessage, twoStepTemplateParams, twoStepZoneParam,
} from "../../supabase/functions/_shared/waOwnerOutreachTemplate";

// Abordarea în 2 pași (Adrian, 19 dec 2026): pasul 1 fără transparență,
// pasul 2 cu propunerea de preluare și previzualizarea, fără al treilea pas.
describe("abordarea în 2 pași", () => {
  it("pasul 1: forma exactă, fără mențiune de agenție", () => {
    expect(WA_OWNER_TWO_STEP_TEMPLATE).toBe("outreach_disponibilitate_v1");
    expect(WA_OWNER_TWO_STEP_BODY).toBe(
      "{{1}}! În legătură cu anunțul dumneavoastră de {{2}} din {{3}}, mai este valabil?",
    );
    expect(WA_OWNER_TWO_STEP_BODY).not.toMatch(/RealTrust|agenție|preluăm/);
    expect(isOwnerOutreachTemplate(WA_OWNER_TWO_STEP_TEMPLATE)).toBe(true);
  });

  it("salutul după ora României", () => {
    expect(twoStepGreeting(new Date("2026-12-19T07:30:00Z"))).toBe("Bună dimineața"); // 09:30 EET
    expect(twoStepGreeting(new Date("2026-12-19T11:00:00Z"))).toBe("Bună ziua"); // 13:00 EET
    expect(twoStepGreeting(new Date("2026-12-19T16:30:00Z"))).toBe("Bună seara"); // 18:30 EET
  });

  it("variabila {{3}}: complexele aprobate, denumire curată", () => {
    expect(twoStepZoneParam({ title: "Apartament City of Mara", zone: "Circumvalațiunii" }))
      .toBe("complexul City of Mara");
    expect(twoStepZoneParam({ title: "2 camere X-City Towers", zone: "Torontalului" })).toBe("complexul XCity");
    expect(twoStepZoneParam({ title: "Nord One Brediceanu", zone: "Centru" })).toBe("complexul NordOne Brediceanu");
    expect(twoStepZoneParam({ title: "Monarh Residence", zone: "Centru" })).toBe("complexul Monarh");
    expect(twoStepZoneParam({ title: "Future Residence", zone: "Giroc" })).toBe("complexul Future Residence");
  });

  it("variabila {{3}}: rezerva e zona, nu strada exactă", () => {
    expect(twoStepZoneParam({ title: "Apartament", zone: "Ultracentral" })).toBe("zona Ultracentral");
    expect(twoStepZoneParam({ title: "Apartament", zone: "zona Aradului" })).toBe("zona Aradului");
    expect(twoStepZoneParam({ title: "Apartament", zone: "Strada Gheorghe Lazăr 30" })).toBe("Timișoara");
    expect(twoStepZoneParam({ title: "Apartament", zone: "" })).toBe("Timișoara");
  });

  it("ISHO e blocat automat din flux", () => {
    expect(isIshoListing({ title: "Apartament ISHO", zone: "Centru" })).toBe(true);
    expect(isIshoListing({ title: "Apartament Isho Riverside", zone: "Centru" })).toBe(true);
    expect(isIshoListing({ title: "Apartament City of Mara", zone: "Centru" })).toBe(false);
  });

  it("parametrii pasului 1: salut, tip, zonă/complex", () => {
    expect(twoStepTemplateParams(
      { title: "Iris", zone: "Torontalului", category: "vanzare" },
      new Date("2026-12-19T11:00:00Z"),
    )).toEqual(["Bună ziua", "vânzare", "complexul Iris"]);
    expect(twoStepTemplateParams(
      { title: "Garsonieră", zone: "Lipovei", category: "inchiriere" },
      new Date("2026-12-19T07:30:00Z"),
    )).toEqual(["Bună dimineața", "închiriere", "zona Lipovei"]);
  });

  it("pasul 2: forma exactă a lui Adrian, cu previzualizarea", () => {
    expect(twoStepSecondMessage("https://realtrust.ro/e/k7m2qx9a")).toBe(
      "Mulțumesc pentru răspuns! Mă numesc Andrei, scriu din partea RealTrust, agenție imobiliară din Timișoara " +
      "cu peste 25 de ani de activitate. Ne-a atras atenția proprietatea și voiam să vă întreb dacă ați fi deschis " +
      "să o preluăm gratuit ca să o prezentăm clienților noștri, pe realtrust.ro, exact cu prețul și detaliile din " +
      "anunțul dumneavoastră. Retragerea se face oricând printr-un mesaj aici, iar noi filtrăm toate cererile, ca să " +
      "primiți doar clienții relevanți. Vedeți aici cum ar arăta anunțul: https://realtrust.ro/e/k7m2qx9a. " +
      "Îl putem publica în forma asta?",
    );
  });

  it("butoanele pasului 2 respectă limita de 20 de caractere", () => {
    expect(TWO_STEP_BUTTONS.map((b) => b.title)).toEqual(["DA, publicați", "Am o întrebare", "Nu doresc"]);
    for (const b of TWO_STEP_BUTTONS) expect(b.title.length).toBeLessThanOrEqual(20);
    expect(TWO_STEP_OPT_OUT_CLOSING).toBe(
      "Am înțeles, vă mulțumesc pentru răspuns! Nu vă mai contactăm în legătură cu acest anunț. O zi frumoasă!",
    );
  });

  it("răspunsul la pasul 1: confirmarea nu e acord, refuzul oprește", () => {
    for (const t of ["Da", "Da, este valabil", "Este valabil", "Da, mai este"]) {
      expect(classifyTwoStepFirstReply(t)).toBe("confirm");
    }
    for (const t of ["Nu", "Nu mai e valabil", "S-a vândut", "Nu doresc"]) {
      expect(classifyTwoStepFirstReply(t)).toBe("refusal");
    }
    expect(classifyTwoStepFirstReply("Cine sunteți?")).toBe("question");
  });

  it("răspunsul la pasul 2: butoane și text liber, regulile lui Adrian", () => {
    for (const t of ["DA, publicați", "da", "ok", "se poate", "publicați"]) {
      expect(classifyTwoStepSecondReply(t)).toBe("consent");
    }
    for (const t of ["Nu doresc", "nu", "nu mă interesează", "ștergeți", "nu vreau agenții"]) {
      expect(classifyTwoStepSecondReply(t)).toBe("refusal");
    }
    for (const t of ["Am o întrebare", "Cât costă?", "Mai gândesc"]) {
      expect(classifyTwoStepSecondReply(t)).toBe("question");
    }
    // Butonul de acord e recunoscut ca acord valid cu șablonul confirmat.
    expect(ownerOutreachConsentCheck("DA, publicați", WA_OWNER_TWO_STEP_TEMPLATE))
      .toEqual({ status: "valid", trigger: "outreach_button" });
    expect(ownerOutreachConsentCheck("ok", WA_OWNER_TWO_STEP_TEMPLATE).status).toBe("valid");
  });
});
