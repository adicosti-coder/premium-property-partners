import { describe, expect, it } from "bun:test";
import { consentStatusAfterOwnerYes, needsInspectionDispatch } from "./ownerConsentApproval.ts";

describe("acordul proprietarului", () => {
  it("DA publică imediat, fără să aștepte adminul", () => {
    expect(consentStatusAfterOwnerYes("pending")).toBe("granted");
    expect(consentStatusAfterOwnerYes(null)).toBe("granted");
    expect(consentStatusAfterOwnerYes("no_phone")).toBe("granted");
    expect(consentStatusAfterOwnerYes("approved")).toBe("granted");
  });

  it("un anunț respins de admin nu se publică la DA", () => {
    expect(consentStatusAfterOwnerYes("rejected")).toBe("pending_approval");
  });

  it("un DA repetat nu retrogradează un anunț publicat", () => {
    expect(consentStatusAfterOwnerYes("pending", "published")).toBe("published");
    expect(consentStatusAfterOwnerYes("pending", "granted")).toBe("granted");
  });

  it("adminul primește mesajul 1/2 doar dacă nu l-a primit deja", () => {
    expect(needsInspectionDispatch(null)).toBe(true);
    expect(needsInspectionDispatch({ status: "no_phone" })).toBe(true);
    expect(needsInspectionDispatch({ status: "pending", sent_at: null })).toBe(true);
    expect(needsInspectionDispatch({ status: "pending", sent_at: "2026-11-08T10:00:00Z" })).toBe(false);
  });
});
