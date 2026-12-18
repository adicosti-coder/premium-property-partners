import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Gardă pentru mesajul de întâmpinare al lui Andrei (Adrian, 18 dec
 * 2026): teaserul și întâmpinarea din chat acoperă toate publicurile
 * — oaspeți și rezervări, proprietari, chiriași, cumpărători,
 * investitori — nu doar administrarea, imobiliarele sau randamentul.
 */
const CHAT = readFileSync(
  resolve(process.cwd(), "src/components/AIChatbot.tsx"),
  "utf8",
);
const CHIPS = readFileSync(
  resolve(process.cwd(), "src/lib/chatQuickChips.ts"),
  "utf8",
);

describe("Andrei welcome covers every audience", () => {
  it("keeps the approved Romanian teaser", () => {
    expect(CHAT).toContain(
      "Bună! Sunt Andrei de la RealTrust & ApArt Hotel. Vă ajut cu o rezervare de cazare, cu vânzarea, închirierea sau cumpărarea unui apartament ori cu administrarea în regim hotelier și estimarea randamentului?",
    );
  });

  it("keeps the aligned English teaser", () => {
    expect(CHAT).toContain(
      "Hi! I'm Andrei from RealTrust & ApArt Hotel. Can I help with booking a stay, selling, renting or buying an apartment, or with short-term rental management and a yield estimate?",
    );
  });

  it("keeps every audience in the in-chat greeting, RO and EN", () => {
    expect(CHAT).toContain("rezervarea unei cazări");
    expect(CHAT).toContain("vânzarea, închirierea sau cumpărarea unui apartament");
    expect(CHAT).toContain("administrarea în regim hotelier");
    expect(CHAT).toContain("evaluarea și estimarea randamentului");
    expect(CHAT).toContain("booking a stay");
    expect(CHAT).toContain("selling, renting or buying an apartment");
    expect(CHAT).toContain("short-term rental management");
    expect(CHAT).toContain("valuation and yield estimate");
  });

  it("keeps a booking quick chip in both languages", () => {
    expect(CHIPS).toContain("Vreau să rezerv o cazare");
    expect(CHIPS).toContain("I want to book a stay");
  });

  it("does not bring back a partial welcome", () => {
    expect(CHAT).not.toContain(
      "Vă ajut cu randamentul, evaluarea sau administrarea apartamentului?",
    );
    expect(CHAT).not.toContain(
      "Vă ajut cu vânzarea, închirierea sau cumpărarea unui apartament, cu administrarea în regim hotelier ori cu estimarea randamentului?",
    );
    expect(CHAT).not.toContain(
      "Can I help with selling, renting or buying an apartment, with short-term rental management, or with a yield estimate?",
    );
  });
});
