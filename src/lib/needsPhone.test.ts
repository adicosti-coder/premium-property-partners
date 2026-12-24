import { describe, expect, it } from "vitest";
import { needsPhoneForContact } from "./needsPhone";

const NOW = new Date("2026-12-24T17:31:00.000Z");
const base = {
  phone_normalized: null,
  contact_phone: null,
  lifecycle_status: "to_review",
  outreach_status: null,
  expiry_check_status: null,
  auto_blacklisted_at: null,
  published_at: null,
  created_at: "2026-12-20T10:00:00.000Z",
};

describe("needsPhoneForContact — numărul din card = lista deschisă de buton", () => {
  it("anunț deschis, recent, fără telefon: da", () => {
    expect(needsPhoneForContact(base, NOW)).toBe(true);
  });

  it("telefon valid, chiar nenormalizat: nu", () => {
    expect(needsPhoneForContact({ ...base, contact_phone: "0722 123 456" }, NOW)).toBe(false);
    expect(needsPhoneForContact({ ...base, phone_normalized: "+40722123456" }, NOW)).toBe(false);
  });

  it("telefon prezent dar invalid (fix / scurt): da, trebuie înlocuit manual", () => {
    expect(needsPhoneForContact({ ...base, contact_phone: "0256 123 456" }, NOW)).toBe(true);
  });

  it("ciclu închis, blocat ca agenție sau inactiv la sursă: nu", () => {
    expect(needsPhoneForContact({ ...base, lifecycle_status: "expired" }, NOW)).toBe(false);
    expect(needsPhoneForContact({ ...base, lifecycle_status: "posted" }, NOW)).toBe(false);
    expect(needsPhoneForContact({ ...base, outreach_status: "blocked_agency" }, NOW)).toBe(false);
    expect(needsPhoneForContact({ ...base, expiry_check_status: "inactiv_sursa" }, NOW)).toBe(false);
    expect(needsPhoneForContact({ ...base, auto_blacklisted_at: "2026-12-01T00:00:00.000Z" }, NOW)).toBe(false);
  });

  it("peste limita aprobată de 30 de zile: nu mai e acționabil pentru primul contact", () => {
    expect(needsPhoneForContact({ ...base, created_at: "2026-11-20T10:00:00.000Z" }, NOW)).toBe(false);
    expect(needsPhoneForContact({ ...base, created_at: "2026-11-25T10:00:00.000Z" }, NOW)).toBe(true);
  });
});
