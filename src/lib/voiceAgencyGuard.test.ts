import { describe, expect, it } from "vitest";
import { isAgencyProspect, voiceCallBlockedReason } from "../../supabase/functions/_shared/voiceAgencyGuard";

describe("Escaladare vocală — garda de agenție", () => {
  it("agenția marcată și scorul de la 85 blochează apelul", () => {
    expect(voiceCallBlockedReason([{ seller_type: "agentie" }], false)).toBe("agency");
    expect(voiceCallBlockedReason([{ seller_type: "de_verificat", agency_suspicion_score: 90 }], false)).toBe("agency");
    expect(voiceCallBlockedReason([{ seller_type: "de_verificat", agency_suspicion_score: 84 }], false)).toBeNull();
  });
  it("proprietarul privat sau confirmat trece", () => {
    expect(isAgencyProspect({ seller_type: "privat", agency_suspicion_score: 100 })).toBe(false);
    expect(voiceCallBlockedReason(
      [{ seller_type: "agentie" }, { seller_type: "privat" }], false,
    )).toBeNull();
    expect(voiceCallBlockedReason(
      [{ seller_type: "agentie", private_confirmed_at: "2026-12-18T00:00:00Z" }], false,
    )).toBeNull();
  });
  it("leadul cunoscut trece, do_not_call blochează întotdeauna", () => {
    expect(voiceCallBlockedReason([{ seller_type: "agentie" }], true)).toBeNull();
    expect(voiceCallBlockedReason([{ seller_type: "privat", do_not_call: true }], true)).toBe("do_not_call");
    expect(voiceCallBlockedReason([], false)).toBeNull();
  });
});
