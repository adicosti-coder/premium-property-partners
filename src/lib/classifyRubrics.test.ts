import { describe, expect, it } from "vitest";
import { isEligibleOwner, isPendingClassification, isReadyFirstMessage } from "./classifyRubrics";

const NOW = new Date("2026-12-24T18:10:00.000Z");
const base = {
  seller_type: "privat",
  lead_score: 81,
  phone_normalized: "+40722123456",
  contact_phone: null,
  lifecycle_status: "new",
  outreach_status: null,
  expiry_check_status: null,
  auto_blacklisted_at: null,
  do_not_call: false,
  agency_classified_at: "2026-12-24T10:00:00.000Z",
  published_at: null,
  created_at: "2026-12-20T10:00:00.000Z",
  price: 550,
  size: 47,
  rooms: 2,
};

describe("rubricile de clasificare — numărul din card = lista deschisă de buton", () => {
  it("Eligibili: privat, scor > 60, mobil valid, ciclu deschis, activ la sursă", () => {
    expect(isEligibleOwner(base)).toBe(true);
    // Deja contactat sau mai vechi de limita primului mesaj: tot eligibil,
    // lista e de consultare, fără trimitere manuală.
    expect(isEligibleOwner({ ...base, outreach_status: "whatsapp_sent" })).toBe(true);
    expect(isEligibleOwner({ ...base, created_at: "2026-10-01T10:00:00.000Z" })).toBe(true);
  });

  it("Eligibili: neprivat, scor la prag, fix, ciclu închis sau inactiv la sursă: nu", () => {
    expect(isEligibleOwner({ ...base, seller_type: null })).toBe(false);
    expect(isEligibleOwner({ ...base, lead_score: 60 })).toBe(false);
    expect(isEligibleOwner({ ...base, phone_normalized: "+40256123456" })).toBe(false);
    expect(isEligibleOwner({ ...base, lifecycle_status: "posted" })).toBe(false);
    expect(isEligibleOwner({ ...base, expiry_check_status: "inactiv_sursa" })).toBe(false);
    expect(isEligibleOwner({ ...base, outreach_status: "blocked_agency" })).toBe(false);
    expect(isEligibleOwner({ ...base, auto_blacklisted_at: "2026-12-01T00:00:00.000Z" })).toBe(false);
  });

  it("Gata de primul mesaj: poarta automată completă, în limita aprobată de 30 de zile", () => {
    expect(isReadyFirstMessage(base, NOW)).toBe(true);
    // 20 de zile: peste vechea etichetă de 14, în limita aprobată de 30.
    expect(isReadyFirstMessage({ ...base, created_at: "2026-12-04T10:00:00.000Z" }, NOW)).toBe(true);
    expect(isReadyFirstMessage({ ...base, created_at: "2026-11-20T10:00:00.000Z" }, NOW)).toBe(false);
  });

  it("Gata de primul mesaj: contactat, incomplet sau neprivat: nu", () => {
    expect(isReadyFirstMessage({ ...base, outreach_status: "whatsapp_sent" }, NOW)).toBe(false);
    expect(isReadyFirstMessage({ ...base, size: null }, NOW)).toBe(false);
    expect(isReadyFirstMessage({ ...base, rooms: 0 }, NOW)).toBe(false);
    expect(isReadyFirstMessage({ ...base, price: null }, NOW)).toBe(false);
    expect(isReadyFirstMessage({ ...base, seller_type: null }, NOW)).toBe(false);
    expect(isReadyFirstMessage({ ...base, do_not_call: true }, NOW)).toBe(false);
  });

  it("De clasificat: neclasificat, cu telefon, nou, ciclu deschis", () => {
    const pending = { ...base, seller_type: null, agency_classified_at: null };
    expect(isPendingClassification(pending, NOW)).toBe(true);
    expect(isPendingClassification({ ...pending, agency_classified_at: "2026-12-24T10:00:00.000Z" }, NOW)).toBe(false);
    expect(isPendingClassification({ ...pending, phone_normalized: null, contact_phone: null }, NOW)).toBe(false);
    expect(isPendingClassification({ ...pending, seller_type: "agentie" }, NOW)).toBe(false);
    expect(isPendingClassification({ ...pending, created_at: "2026-12-01T10:00:00.000Z" }, NOW)).toBe(false);
    expect(isPendingClassification({ ...pending, lifecycle_status: "expired" }, NOW)).toBe(false);
  });
});
