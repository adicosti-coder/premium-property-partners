import { describe, expect, it } from "vitest";
import {
  TWO_STEP_BUTTONS, TWO_STEP_OPT_OUT_CLOSING, WA_OWNER_TWO_STEP_BODY,
  WA_OWNER_TWO_STEP_TEMPLATE, classifyTwoStepFirstReply, classifyTwoStepSecondReply,
  isIshoListing, isOwnerOutreachTemplate, ownerOutreachConsentCheck,
  twoStepSecondMessage, twoStepTemplateParams, twoStepZoneParam, waButtonPress,
} from "../../supabase/functions/_shared/waOwnerOutreachTemplate";

// Abordarea în 2 pași (Adrian, 19 dec 2026): pasul 1 fără transparență,
// pasul 2 cu propunerea de preluare și previzualizarea, fără al treilea pas.
describe("abordarea în 2 pași", () => {
  it("pasul 1: salut fix, fără mențiune de agenție, variabilă nu la început", () => {
    expect(WA_OWNER_TWO_STEP_TEMPLATE).toBe("outreach_disponibilitate_v1");
    expect(WA_OWNER_TWO_STEP_BODY).toBe(
      "Bună ziua! În legătură cu anunțul dumneavoastră de {{1}} din {{2}}, mai este valabil?",
    );
    expect(WA_OWNER_TWO_STEP_BODY.startsWith("{{")).toBe(false);
    expect(WA_OWNER_TWO_STEP_BODY).not.toMatch(/RealTrust|agenție|preluăm/);
    expect(isOwnerOutreachTemplate(WA_OWNER_TWO_STEP_TEMPLATE)).toBe(true);
  });

  it("variabila {{2}}: complexele aprobate, denumire curată", () => {
    expect(twoStepZoneParam({ title: "Apartament City of Mara", zone: "Circumvalațiunii" }))
      .toBe("complexul City of Mara");
    expect(twoStepZoneParam({ title: "2 camere X-City Towers", zone: "Torontalului" })).toBe("complexul XCity");
    expect(twoStepZoneParam({ title: "Nord One Brediceanu", zone: "Centru" })).toBe("complexul NordOne Brediceanu");
    expect(twoStepZoneParam({ title: "Monarh Residence", zone: "Centru" })).toBe("complexul Monarh");
    expect(twoStepZoneParam({ title: "Future Residence", zone: "Giroc" })).toBe("complexul Future Residence");
  });

  it("variabila {{2}}: rezerva e zona, nu strada exactă", () => {
    expect(twoStepZoneParam({ title: "Apartament", zone: "Ultracentral" })).toBe("zona Ultracentral");
    expect(twoStepZoneParam({ title: "Apartament", zone: "zona Aradului" })).toBe("zona Aradului");
    expect(twoStepZoneParam({ title: "Apartament", zone: "Strada Gheorghe Lazăr 30" })).toBe("Timișoara");
    expect(twoStepZoneParam({ title: "Apartament", zone: "" })).toBe("Timișoara");
  });

  it("variabila {{2}}: „Calea X” e zonă, locația/titlul sunt rezervă (21 dec 2026)", () => {
    // Cazurile reale generice din coada de azi: zona exista, respinsă ca stradă.
    expect(twoStepZoneParam({ title: "Timisoara, Aradului", zone: "Calea Aradului", location: "Timișoara" }))
      .toBe("zona Aradului");
    expect(twoStepZoneParam({
      title: "APARTAMENT 2 camere de vanzare – ZONA ȘAGULUI – D&#194;MBOVIȚA",
      zone: "Calea Șagului", location: "ȘAGULUI – D&#194;MBOVIȚA",
    })).toBe("zona Șagului");
    // Zona lipsește: locația curată, apoi cartierul cunoscut din titlu.
    expect(twoStepZoneParam({ title: "De inchiriat apartament in zona Medicinei", zone: null, location: "Medicinei" }))
      .toBe("zona Medicinei");
    expect(twoStepZoneParam({ title: "Apartament De Inchiriat Timisoara Aradului Mobilat 2 Camere", zone: null, location: "Timișoara" }))
      .toBe("zona Aradului");
    expect(twoStepZoneParam({ title: "Penthouse elegant - Zona Calea Aradului - Timisoara", zone: null, location: "Calea Aradului - Timisoara" }))
      .toBe("zona Aradului");
    // Fără zonă nicăieri sau frază descriptivă: rezerva onestă rămâne.
    expect(twoStepZoneParam({ title: "Inchiriez garsoniera", zone: null, location: "Timișoara" })).toBe("Timișoara");
    expect(twoStepZoneParam({ title: "Apartament", zone: null, location: "liniștită de case" })).toBe("Timișoara");
    expect(twoStepZoneParam({ title: "Apartament", zone: "Bulevardul Take Ionescu 12", location: "Timișoara" }))
      .toBe("Timișoara");
  });

  it("ISHO e blocat automat din flux", () => {
    expect(isIshoListing({ title: "Apartament ISHO", zone: "Centru" })).toBe(true);
    expect(isIshoListing({ title: "Apartament Isho Riverside", zone: "Centru" })).toBe(true);
    expect(isIshoListing({ title: "Apartament City of Mara", zone: "Centru" })).toBe(false);
  });

  it("parametrii pasului 1: tip, zonă/complex", () => {
    expect(twoStepTemplateParams(
      { title: "Iris", zone: "Torontalului", category: "vanzare" },
    )).toEqual(["vânzare", "complexul Iris"]);
    expect(twoStepTemplateParams(
      { title: "Garsonieră", zone: "Lipovei", category: "inchiriere" },
    )).toEqual(["închiriere", "zona Lipovei"]);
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

  it("răspunsul la pasul 1: confirmarea după salut/detalii declanșează pasul 2, nu e acord", () => {
    // Cazul real Artmix Studio, 24 dec 2026: fraza exactă.
    expect(classifyTwoStepFirstReply(
      "Bună ziua. Apartamentul este în zona spitalului județean. Da, mai este valabil.",
    )).toBe("confirm");
    for (const t of [
      "Da, mai este valabil",
      "Bună ziua, da, mai este valabil",
      "Apartamentul este disponibil",
      "Salut! Încă este valabil anunțul",
    ]) {
      expect(classifyTwoStepFirstReply(t)).toBe("confirm");
    }
    // Refuzul are prioritate chiar și după o confirmare de disponibilitate.
    expect(classifyTwoStepFirstReply("Da, mai este valabil, dar nu doresc")).toBe("refusal");
    expect(classifyTwoStepFirstReply("Nu mai este valabil")).toBe("refusal");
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
    // Acordul din fluxul în doi pași contează doar după pasul 2 cu butoane:
    // „DA” după pasul 1 e confirmare de disponibilitate, nu acord.
    expect(ownerOutreachConsentCheck("DA, publicați", WA_OWNER_TWO_STEP_TEMPLATE).status)
      .toBe("not_applicable");
    expect(ownerOutreachConsentCheck("DA, publicați", WA_OWNER_TWO_STEP_TEMPLATE, { step2Sent: true }))
      .toEqual({ status: "valid", trigger: "outreach_button" });
    expect(ownerOutreachConsentCheck("ok", WA_OWNER_TWO_STEP_TEMPLATE, { step2Sent: true }).status).toBe("valid");
  });

  it("apăsarea pe buton se înregistrează deosebit de textul liber", () => {
    expect(waButtonPress({
      type: "interactive",
      interactive: { button_reply: { id: "btn_publish_yes", title: "DA, publicați" } },
    })).toEqual({ buttonId: "btn_publish_yes", buttonTitle: "DA, publicați" });
    expect(waButtonPress({
      type: "interactive",
      interactive: { button_reply: { id: "btn_opt_out", title: "Nu doresc" } },
    })).toEqual({ buttonId: "btn_opt_out", buttonTitle: "Nu doresc" });
    expect(waButtonPress({ type: "button", button: { text: "Am o întrebare", payload: "q" } }))
      .toEqual({ buttonId: "q", buttonTitle: "Am o întrebare" });
    expect(waButtonPress({ type: "text" })).toBeNull();
    expect(waButtonPress(null)).toBeNull();
  });
});
