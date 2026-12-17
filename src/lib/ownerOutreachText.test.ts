import { describe, expect, it } from "vitest";
import {
  OWNER_OUTREACH_BUTTONS, OWNER_OUTREACH_FEE_REPLY, OWNER_OUTREACH_SAFETY_REPLY,
  OWNER_TAKEOVER_BUTTONS, WA_OWNER_OUTREACH_BODY, WA_OWNER_OUTREACH_TEMPLATE,
  WA_OWNER_TAKEOVER_BODY_RENT, WA_OWNER_TAKEOVER_BODY_SALE, WA_OWNER_TAKEOVER_FOOTER,
  WA_OWNER_TAKEOVER_TEMPLATE_RENT, WA_OWNER_TAKEOVER_TEMPLATE_SALE,
  isOwnerOutreachTemplate, ownerOutreachConsentCheck, ownerOutreachTemplateForCategory,
} from "../../supabase/functions/_shared/waOwnerOutreachTemplate";

// Textul către proprietari (Adrian, 17 dec 2026): v1 rămâne șablonul trimis;
// șabloanele de preluare (vânzare/închiriere) sunt pregătite pentru Meta, în
// forma finală aprobată de Adrian, și intră în trimitere doar după aprobarea
// Meta și decizia lui de comutare. Ordinea: întâi preluarea pe realtrust.ro,
// alternativa de regim hotelier după o zi-două.
describe("șabloanele de preluare pentru Meta", () => {
  it("trimiterea rămâne pe șablonul aprobat v1 până la comutare", () => {
    expect(WA_OWNER_OUTREACH_TEMPLATE).toBe("outreach_proprietar_butoane_v1");
    expect(WA_OWNER_TAKEOVER_TEMPLATE_SALE).toBe("outreach_preluare_vanzare_v1");
    expect(WA_OWNER_TAKEOVER_TEMPLATE_RENT).toBe("outreach_preluare_inchiriere_v1");
    expect(ownerOutreachTemplateForCategory("vanzare")).toBe(WA_OWNER_TAKEOVER_TEMPLATE_SALE);
    expect(ownerOutreachTemplateForCategory("inchiriere")).toBe(WA_OWNER_TAKEOVER_TEMPLATE_RENT);
  });

  it("vânzare: forma finală aprobată de Adrian, cuvintele lui exacte", () => {
    expect(WA_OWNER_TAKEOVER_BODY_SALE).toBe(
      "Bună ziua! Sunt Andrei de la RealTrust Timișoara, agenție imobiliară cu peste 25 de ani de activitate în Timișoara. " +
      "Am văzut apartamentul din {{1}} la vânzare și vrem să îl preluăm pentru a-l prezenta clienților noștri, " +
      "exact cu prețul și detaliile din anunțul dumneavoastră. Cu retragerea oricând printr-un mesaj aici, " +
      "0 lei la listare, iar noi filtrăm toate cererile, ca să primiți doar clienții relevanți. " +
      "Vedeți aici previzualizarea: {{2}}. Îl putem publica în forma asta?",
    );
  });

  it("închiriere: aceeași formă, cu chiria în loc de preț", () => {
    expect(WA_OWNER_TAKEOVER_BODY_RENT).toContain("la închiriere și vrem să îl preluăm");
    expect(WA_OWNER_TAKEOVER_BODY_RENT).toContain("exact cu chiria și detaliile din anunțul dumneavoastră");
    expect(WA_OWNER_TAKEOVER_BODY_RENT).not.toContain("prețul");
  });

  it("dovada e vechimea agenției, nu cazările administrate; fără calcul hotelier în primul mesaj", () => {
    for (const body of [WA_OWNER_TAKEOVER_BODY_SALE, WA_OWNER_TAKEOVER_BODY_RENT]) {
      expect(body).toContain("agenție imobiliară cu peste 25 de ani de activitate în Timișoara");
      expect(body).not.toMatch(/cazări|Booking|regim hotelier|clienți calificați|investitori/);
      expect(body.match(/\{\{\d\}\}/g)).toEqual(["{{1}}", "{{2}}"]);
      expect(body.length).toBeLessThanOrEqual(1024);
    }
    expect(WA_OWNER_TAKEOVER_FOOTER.length).toBeLessThanOrEqual(60);
    for (const b of Object.values(OWNER_TAKEOVER_BUTTONS)) expect(b.length).toBeLessThanOrEqual(25);
    expect(Object.values(OWNER_TAKEOVER_BUTTONS)).toEqual(["DA, publicați gratuit", "Am o întrebare", "Nu doresc"]);
  });

  it("recunoașterea acordului acceptă v1 și ambele șabloane de preluare", () => {
    for (const tpl of [WA_OWNER_OUTREACH_TEMPLATE, WA_OWNER_TAKEOVER_TEMPLATE_SALE, WA_OWNER_TAKEOVER_TEMPLATE_RENT]) {
      expect(isOwnerOutreachTemplate(tpl)).toBe(true);
      expect(ownerOutreachConsentCheck(OWNER_TAKEOVER_BUTTONS.consent, tpl))
        .toEqual({ status: "valid", trigger: "outreach_button" });
      expect(ownerOutreachConsentCheck(OWNER_OUTREACH_BUTTONS.consent, tpl))
        .toEqual({ status: "valid", trigger: "outreach_button" });
      expect(ownerOutreachConsentCheck("DA", tpl)).toEqual({ status: "valid", trigger: "outreach_text" });
    }
    expect(isOwnerOutreachTemplate("alt_sablon")).toBe(false);
    expect(ownerOutreachConsentCheck(OWNER_TAKEOVER_BUTTONS.consent, null).status).toBe("missing_template");
    expect(ownerOutreachConsentCheck(OWNER_TAKEOVER_BUTTONS.question, WA_OWNER_TAKEOVER_TEMPLATE_SALE).status)
      .toBe("not_applicable");
  });

  it("v1 rămâne neschimbat până la comutare", () => {
    expect(WA_OWNER_OUTREACH_BODY).toContain("0 lei costuri, 0% comision proprietar, fără exclusivitate");
  });

  it("răspunsul de cost delimitează promovarea gratuită de administrare", () => {
    expect(OWNER_OUTREACH_FEE_REPLY).toContain("0 lei și 0% comision, fără exclusivitate");
    expect(OWNER_OUTREACH_FEE_REPLY).toContain("15–25% + TVA");
    expect(OWNER_OUTREACH_FEE_REPLY).toContain("doar din încasările nete din cazare");
  });

  it("răspunsul de siguranță nu mai folosește ticul și nu promite protecție", () => {
    expect(OWNER_OUTREACH_SAFETY_REPLY).not.toContain("Înțelegem perfect");
    expect(OWNER_OUTREACH_SAFETY_REPLY).not.toMatch(/protecția proprietății|garant/i);
    expect(OWNER_OUTREACH_SAFETY_REPLY).toContain("simulare gratuită, fără obligații");
  });
});
