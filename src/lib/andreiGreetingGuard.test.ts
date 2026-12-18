import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Gardă pentru mesajul de întâmpinare al lui Andrei (Adrian, 18 dec
 * 2026): teaserul și întâmpinarea din chat acoperă și imobiliarele
 * (vânzare, închiriere, cumpărare), și regimul hotelier, și
 * estimarea randamentului — nu doar administrarea.
 */
const CHAT = readFileSync(
  resolve(process.cwd(), "src/components/AIChatbot.tsx"),
  "utf8",
);

describe("Andrei welcome covers real estate and hotel management", () => {
  it("keeps the approved Romanian teaser", () => {
    expect(CHAT).toContain(
      "Bună! Sunt Andrei de la RealTrust. Vă ajut cu vânzarea, închirierea sau cumpărarea unui apartament, cu administrarea în regim hotelier ori cu estimarea randamentului?",
    );
  });

  it("keeps the aligned English teaser", () => {
    expect(CHAT).toContain(
      "Hi! I'm Andrei from RealTrust. Can I help with selling, renting or buying an apartment, with short-term rental management, or with a yield estimate?",
    );
  });

  it("keeps both sides in the in-chat greeting, RO and EN", () => {
    expect(CHAT).toContain("vânzarea, închirierea sau cumpărarea unui apartament");
    expect(CHAT).toContain("administrarea în regim hotelier");
    expect(CHAT).toContain("selling, renting or buying an apartment");
    expect(CHAT).toContain("short-term rental management");
  });

  it("does not bring back the management-only welcome", () => {
    expect(CHAT).not.toContain(
      "Vă ajut cu randamentul, evaluarea sau administrarea apartamentului?",
    );
    expect(CHAT).not.toContain(
      "Can I help with your apartment's yield, valuation or management?",
    );
  });
});
