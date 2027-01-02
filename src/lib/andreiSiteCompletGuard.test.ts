import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Guard: chatul site-ului (Andrei) are aceleași informații aprobate ca
 * Andrei vocal și paginile publice — cifrele exacte, răspunsurile instant
 * specifice înaintea genericelor și capcanele de ordine închise.
 */
const chatbot = readFileSync("src/components/AIChatbot.tsx", "utf8");
const instant = chatbot.slice(
  chatbot.indexOf("const INSTANT_REPLIES"),
  chatbot.indexOf("// Instant value estimate"),
);

describe("andrei site complet guard", () => {
  it("tarifele aprobate sunt în răspunsurile instant", () => {
    for (const figure of [
      "10% + TVA/lună",
      "50–100% din chirie",
      "comision de 2–4%",
      "Starter 15%",
      "Esențial 18%",
      "Standard 20%",
      "Premium 25%",
      "curățenia și lenjeria rămân la proprietar",
      "contract de administrare pe 12 luni",
      "prelungire automată pe 12 luni",
    ]) {
      expect(instant).toContain(figure);
    }
  });

  it("dovada aprobată și linkurile ghid/calculator sunt prezente", () => {
    for (const figure of [
      "${HOST_TRUST.managedProperties} proprietăți în Timișoara",
      "${GUEST_SCORE_RO}/10 din ${HOST_TRUST.bookingReviews} de recenzii pe Booking.com",
      "Superhost",
      "10+ canale",
      "până la 9,4% net",
      "AirCover",
      "/ghid-proprietari-timisoara",
      "/calculator-randament",
      "/analiza-gratuita",
    ]) {
      expect(instant).toContain(figure);
    }
  });

  it("răspunsurile specifice sunt înaintea genericelor", () => {
    const at = (needle: string) => {
      const i = instant.indexOf(needle);
      expect(i).toBeGreaterThan(-1);
      return i;
    };
    // Comisionul de vânzare înaintea comisionului hotelier generic.
    expect(at("comision de 2–4%")).toBeLessThan(at("[/comision|commission|cost/i"));
    // Clasicul și pachetele înaintea genericului /administr/ și a contractului.
    expect(at("[/clasic|termen lung")).toBeLessThan(at("[/administr|property management|gestion/i"));
    expect(at("[/clasic|termen lung")).toBeLessThan(at("[/contract/i"));
    expect(at("[/pachete|")).toBeLessThan(at("[/comision|commission|cost/i"));
    // Găsirea chiriașului înaintea răspunsului generic despre chiriași.
    expect(at("Găsirea chiriașului costă")).toBeLessThan(at("[/chiria[șs]|tenant|gazd/i"));
  });

  it("capcanele de ordine sunt îngustate", () => {
    // „minim” singur nu mai prinde durata minimă a administrării clasice.
    expect(instant).not.toContain("[/minim|");
    expect(instant).toContain("minim.*(nop");
    // „cod” singur nu mai prinde orice mențiune de cod.
    expect(instant).not.toContain("discount|cod/i");
    expect(instant).toContain("cod (de reducere|promo)");
  });

  it("salutul acoperă administrarea clasică și ghidul", () => {
    expect(chatbot).toContain("administrarea în regim hotelier sau clasic");
    expect(chatbot).toContain("classic long-term administration (10% + VAT/month)");
  });
});
