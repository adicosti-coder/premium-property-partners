import { describe, expect, it } from "vitest";
import {
  OWNER_OUTREACH_BUTTONS, OWNER_OUTREACH_FEE_REPLY, OWNER_OUTREACH_SAFETY_REPLY,
  WA_OWNER_OUTREACH_BODY, WA_OWNER_OUTREACH_BODY_V2, WA_OWNER_OUTREACH_FOOTER_V2,
  WA_OWNER_OUTREACH_TEMPLATE, WA_OWNER_OUTREACH_TEMPLATE_V2,
} from "../../supabase/functions/_shared/waOwnerOutreachTemplate";

// Textul către proprietari (Adrian, 17 dec 2026): v1 rămâne șablonul trimis;
// v2 e doar propunere, până la aprobarea Meta și decizia de comutare.
describe("textul către proprietari", () => {
  it("trimiterea rămâne pe șablonul aprobat v1", () => {
    expect(WA_OWNER_OUTREACH_TEMPLATE).toBe("outreach_proprietar_butoane_v1");
    expect(WA_OWNER_OUTREACH_TEMPLATE_V2).toBe("outreach_proprietar_butoane_v2");
  });

  it("v2 nu promite clienți existenți și aduce dovada aprobată", () => {
    expect(WA_OWNER_OUTREACH_BODY_V2).not.toMatch(/clienți calificați|investitori care caută exact/);
    expect(WA_OWNER_OUTREACH_BODY_V2).toContain("19 cazări");
    expect(WA_OWNER_OUTREACH_BODY_V2).toContain("9,7/10 pe Booking.com din 574 de recenzii");
    expect(WA_OWNER_OUTREACH_BODY_V2).toContain("prețul și detaliile aprobate de dumneavoastră");
    expect(WA_OWNER_OUTREACH_BODY_V2).toContain("0 lei, 0% comision pentru proprietar, fără exclusivitate");
    expect(WA_OWNER_OUTREACH_BODY_V2).toContain("Analiza gratuită a anunțului dumneavoastră, fără obligații: {{2}}");
    expect(WA_OWNER_OUTREACH_BODY_V2.match(/\{\{\d\}\}/g)).toEqual(["{{1}}", "{{2}}"]);
    expect(WA_OWNER_OUTREACH_BODY_V2.length).toBeLessThanOrEqual(1024);
    expect(WA_OWNER_OUTREACH_FOOTER_V2.length).toBeLessThanOrEqual(60);
    for (const b of Object.values(OWNER_OUTREACH_BUTTONS)) expect(b.length).toBeLessThanOrEqual(25);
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
