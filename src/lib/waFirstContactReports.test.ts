import { describe, expect, it } from "vitest";
import {
  FIRST_CONTACT_TEMPLATES, TAKEOVER_TEMPLATE_RENT, TAKEOVER_TEMPLATE_SALE,
  isFirstContactTemplate, zoneFromTemplateParams, FIRST_CONTACT_BUTTONS,
} from "./waFirstContactReports";

describe("Rapoarte prim contact — șabloanele de preluare", () => {
  it("raportul include ambele șabloane de preluare aprobate", () => {
    expect(FIRST_CONTACT_TEMPLATES).toContain(TAKEOVER_TEMPLATE_SALE);
    expect(FIRST_CONTACT_TEMPLATES).toContain(TAKEOVER_TEMPLATE_RENT);
    expect(isFirstContactTemplate("outreach_preluare_vanzare_v1")).toBe(true);
    expect(isFirstContactTemplate("outreach_preluare_inchiriere_v1")).toBe(true);
    expect(isFirstContactTemplate("andrei_followup_ro")).toBe(false);
  });
  it("zona se extrage din descrierea de preluare și din parametrul v6", () => {
    expect(zoneFromTemplateParams(["Torontalului (2 camere)", "https://realtrust.ro/e/x"])).toBe("Torontalului");
    expect(zoneFromTemplateParams(["Centru (2 camere, 42 mp)", "https://realtrust.ro/e/y"])).toBe("Centru");
    expect(zoneFromTemplateParams(["Cetate"])).toBe("Cetate");
    expect(zoneFromTemplateParams([])).toBe("Timișoara");
    expect(zoneFromTemplateParams(null, "Necunoscută")).toBe("Necunoscută");
    // Pasul 1 (salut fix): {{1}} tip, {{2}} zonă/complex.
    expect(zoneFromTemplateParams(["vânzare", "complexul Iris"], "Timișoara", "outreach_disponibilitate_v1"))
      .toBe("complexul Iris");
    expect(zoneFromTemplateParams(["Bună ziua", "vânzare", "zona Lipovei"], "Timișoara", "outreach_disponibilitate_v1"))
      .toBe("zona Lipovei");
  });
  it("butoanele de preluare sunt recunoscute", () => {
    const match = (t: string) => FIRST_CONTACT_BUTTONS.find((b) => b.match.test(t))?.key;
    expect(match("DA, publicați gratuit")).toBe("preluare_da");
    expect(match("Am o întrebare")).toBe("preluare_intrebare");
    expect(match("Nu doresc")).toBe("preluare_nu");
  });
});
