import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Guard unificare Andrei (2026-12-28): același bloc de fapte aprobate în
 * chatul site-ului, Andrei vocal și WhatsApp; cifrele nu diverg între canale.
 */
const facts = readFileSync("supabase/functions/_shared/assistantCompanyFacts.ts", "utf8");
const policy = readFileSync("supabase/functions/_shared/andreiConversationPolicy.ts", "utf8");
const chat = readFileSync("supabase/functions/ai-chatbot-stream/index.ts", "utf8");
const pageCtx = readFileSync("supabase/functions/_shared/chatPageContext.ts", "utf8");

describe("Andrei unificat: fapte comune pe toate canalele", () => {
  it("blocul comun conține toate cifrele aprobate", () => {
    for (const t of [
      "Superhost", "10+ canale", "în imobiliare din", "20–40 de ore/lună",
      "Administrare închiriere clasică (normală): 10% + TVA/lună",
      "Găsirea chiriașului e separat: 50–100% din chirie",
      "Durată minimă 1 an", "vânzarea imobilului",
      "Comision vânzare: 2–4%", "Ofertare deschisă",
      "ghid-proprietari-timisoara", "calculator-randament", "DIRECT5",
      "cota Timișoara 2%", "Plasă de siguranță",
    ]) expect(facts).toContain(t);
  });

  it("ocuparea e ipoteză de calcul, nu cifră publică", () => {
    expect(facts).toContain("nu este cifră publică");
    expect(facts).not.toContain("Ocupare anuală asumată");
  });

  it("vocalul importă blocul comun de fapte", () => {
    expect(policy).toContain('from "./assistantCompanyFacts.ts"');
    expect(policy).toContain('assistantCompanyFactsBlock("ro")');
  });

  it("chatul site-ului importă ghidul, daunele și ofertarea deschisă", () => {
    for (const t of ["ANDREI_GUIDE_QA", "ANDREI_DAMAGE_OBJECTION", "ANDREI_SALES_OFFER_STRATEGY"])
      expect(chat).toContain(t);
  });

  it("chatul nu mai interzice procentele și nu promite 100% pasiv", () => {
    expect(chat).not.toContain("100% pasiv");
    expect(chat).not.toContain("Nu menționa alte procente");
    expect(chat).not.toContain("Ghid Investitor");
    expect(chat).toContain("vânzare 2–4%");
    expect(chat).toContain("administrare clasică 10% + TVA/lună");
  });

  it("contextul de pagină cunoaște paginile noi de proprietari", () => {
    for (const t of ["/proprietari-timisoara", "/ghid-proprietari-timisoara", "/preturi", "/calculator-randament"])
      expect(pageCtx).toContain(t);
  });
});
