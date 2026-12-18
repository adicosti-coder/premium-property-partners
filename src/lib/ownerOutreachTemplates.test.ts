import { describe, expect, it } from "vitest";
import { OWNER_OUTREACH_TEMPLATES, defaultFirstTemplateKey, detectListingTransaction, getTemplate, saleMessageViolations, SALE_PUBLISH_TEXT } from "./ownerOutreachTemplates";

describe("outreach template by listing type", () => {
  it(" predefined sale text offers free publishing and asks DA or NU", () => {
    expect(SALE_PUBLISH_TEXT).toContain("publicarea gratuită");
    expect(SALE_PUBLISH_TEXT).toContain("DA sau NU");
    expect(saleMessageViolations(SALE_PUBLISH_TEXT)).toEqual([]);
  });
  it("maps sale and rent listings", () => {
    const sale = detectListingTransaction({ source_url: "https://www.olx.ro/d/oferta/apartament-2-camere-vanzare-IDx.html" });
    const rent = detectListingTransaction({ title: "Apartament de închiriat, chirie 450 €", source_url: "https://www.storia.ro/ro/oferta/inchiriere-ap" });
    expect(defaultFirstTemplateKey(sale)).toBe("first_sale");
    expect(defaultFirstTemplateKey(rent)).toBe("first_management");
    expect(defaultFirstTemplateKey("necunoscut")).toBe("first_management");
  });
  it("sale message never proposes rent or 12-month management", () => {
    const msg = getTemplate("first_sale").build({ zone: "Iosefin", rooms: 2, durationMonths: 12 });
    expect(saleMessageViolations(msg)).toEqual([]);
    expect(saleMessageViolations(getTemplate("first_management").build({}))).not.toEqual([]);
  });
  it("keeps sale reminders free of rental offers", () => {
    for (const key of ["reminder_sale_24h", "reminder_sale_72h"]) {
      expect(saleMessageViolations(getTemplate(key).build({ zone: "Iosefin", offerPrice: 550, durationMonths: 12 }))).toEqual([]);
    }
  });
  it("recognizes rental titles and negated rental intent", () => {
    expect(detectListingTransaction({ title: "Apartament de închiriat" })).toBe("inchiriere");
    expect(detectListingTransaction({ title: "Vând apartament, nu închiriez" })).toBe("vanzare");
    expect(detectListingTransaction({ title: "Se închiriază apartament" })).toBe("inchiriere");
  });
  it("uses current listing category before old URL wording", () => {
    expect(detectListingTransaction({ category: "Vânzare", source_url: "https://example.com/inchiriere-apartament" })).toBe("vanzare");
  });
  it("uses only the approved management commission", () => {
    const message = getTemplate("first_management").build({});
    expect(message).not.toContain("25%");
    expect(message).not.toContain("garantat");
  });
  it("short first message uses the full sender name and listing data", () => {
    expect(getTemplate("first_short").build({ zone: "Cetate", rooms: 1 })).toBe("Bună ziua! Sunt Andrei, RealTrust & ApArt Hotel Timișoara. Referitor la apartamentul dumneavoastră de o cameră din zona Cetate: vă putem oferi o estimare gratuită de venit net lunar (regim hotelier / chirie). Vă pot trimite calculul exact pe WhatsApp?");
  });
  it("rental offer is takeover-first, without verified tenants", () => {
    const msg = getTemplate("first_rent_offer").build({ zone: "Lipovei", rooms: 2, platform: "storia" });
    expect(msg).toBe(
      "Bună ziua! Sunt Andrei, RealTrust & ApArt Hotel Timișoara.\n\nAm văzut anunțul dumneavoastră pentru apartamentul de 2 camere din zona Lipovei publicat pe Storia.\n\nVrem să îl preluăm pentru a-l prezenta clienților noștri pe realtrust.ro, exact cu chiria și detaliile din anunțul dumneavoastră, cu 0 lei la listare și retragere oricând printr-un mesaj aici. Îl putem publica în forma asta?\n\nDacă sunteți de acord, ne puteți confirma printr-un simplu răspuns sau ne puteți spune când putem stabili o vizionare."
    );
    expect(msg).not.toMatch(/garant/i);
  });
  it("rental offer omits generic sources", () => {
    expect(getTemplate("first_rent_offer").build({ zone: "Fabric", rooms: 3, platform: "General" })).toContain("pentru apartamentul de 3 camere din zona Fabric.");
  });
  it("every template opens with the unified sender", () => {
    // The sale first message uses the wording approved on 28.11.2026 ("Andrei de la RealTrust Timișoara").
    for (const t of OWNER_OUTREACH_TEMPLATES.filter((x) => x.key !== "first_sale" && x.key !== "first_management")) {
      const msg = t.build({ zone: "Iosefin", rooms: 2 });
      expect(msg).not.toContain("de la RealTrust Timișoara");
      expect(msg).toMatch(/Andrei de la RealTrust|Andrei[,–\s]+RealTrust & ApArt Hotel Timișoara/);
    }
  });
  it("reminders name the sender", () => {
    for (const key of ["reminder_24h", "reminder_sale_24h", "reminder_sale_72h", "reminder_72h"]) {
      expect(getTemplate(key).build({ zone: "Iosefin", rooms: 2 })).toMatch(/Andrei,? de la RealTrust/);
    }
  });
});

import { rentalFirstMessage as rfm } from "./ownerOutreachTemplates";
import { rentalFirstMessage as edgeRfm } from "../../supabase/functions/_shared/rentalIntroMessage";
describe("rentalFirstMessage", () => {
  it("preluare întâi, cu camerele și zona din anunț, fără venit 30-40%", () => {
    expect(rfm(2, "Iosefin")).toBe("Bună ziua! Sunt Andrei de la RealTrust Timișoara, agenție imobiliară cu peste 25 de ani de activitate în Timișoara. Am văzut apartamentul de 2 camere din zona Iosefin la închiriere și vrem să îl preluăm pentru a-l prezenta clienților noștri pe realtrust.ro, exact cu chiria și detaliile din anunțul dumneavoastră. Cu retragerea oricând printr-un mesaj aici, 0 lei la listare, iar noi filtrăm toate cererile, ca să primiți doar clienții relevanți. Îl putem publica în forma asta?");
  });
  it("folosește textul de rezervă când lipsește zona sau camerele", () => {
    expect(rfm(2, "")).toContain("apartamentul de 2 camere din Timișoara la închiriere");
    expect(rfm(null, "Cetate")).toContain("apartamentul dumneavoastră din zona Cetate la închiriere");
    expect(rfm(null, null)).toContain("apartamentul dumneavoastră din Timișoara la închiriere");
  });
  it("mesajul trimis automat prin Make este identic cu cel din panou", () => {
    for (const [r, z] of [[2, "Iosefin"], [1, ""], [null, "Fabric"]] as const) expect(edgeRfm(r, z)).toBe(rfm(r, z));
  });
});

import { estimateLink as _el, streetOrZone as _sz, getTemplate as _gt } from "./ownerOutreachTemplates";
describe("first_sale estimate message", () => {
  it("uses the short estimate link when a code exists", () => {
    expect(_el("ab12cd", "https://olx.ro/x")).toBe("https://realtrust.ro/e/ab12cd");
  });
  it("falls back to the listing analysis link", () => {
    expect(_el(null, "https://olx.ro/x")).toBe("https://realtrust.ro/analiza-anunt?url=https%3A%2F%2Folx.ro%2Fx");
  });
  it("takes the street from the title, else zone, else Timișoara", () => {
    expect(_sz("Apartament 2 camere, str. Mareșal C-tin Prezan, etaj 2", "Circumvalațiunii")).toBe("str. Mareșal C-tin Prezan");
    expect(_sz("Apartament 2 camere", "Iosefin")).toBe("zona Iosefin");
    expect(_sz("Apartament", null)).toBe("Timișoara");
  });
  it("asks for DA and offers STOP", () => {
    const m = _gt("first_sale").build({ title: "Ap. 2 camere", zone: "Fabric", shortCode: "xyz123" });
    expect(m).toContain("apartamentul de pe zona Fabric");
    expect(m).toContain("https://realtrust.ro/e/xyz123");
    expect(m).toContain("„DA”");
    expect(m).toContain("„STOP”");
  });
});
