import { describe, expect, it } from "vitest";
import {
  TAKEOVER_TEST_BODY_RENT, TAKEOVER_TEST_BODY_SALE, TAKEOVER_TEST_STEP2_BUTTONS,
  takeoverTestCohort, takeoverTestRank, takeoverTestStep2Message,
  takeoverTestTextClean, warmReplyAlertText,
} from "../../supabase/functions/_shared/ownerTakeoverTestPolicy";
import { isApprovedStep2Message } from "../../supabase/functions/_shared/ownerTwoStepGuard";
import { classifyTwoStepSecondReply } from "../../supabase/functions/_shared/waOwnerOutreachTemplate";
import { autoOutreachBlockReason } from "../../supabase/functions/_shared/ownerOutreachEligibility";

// Test 14 zile (Adrian, 29 dec 2026 seara): dublă ofertă, pasul 2 curat.
describe("test preluare 14 zile", () => {
  it("pasul 1 nu conține hotelier, randament sau estimare", () => {
    expect(takeoverTestTextClean(TAKEOVER_TEST_BODY_RENT)).toBe(true);
    expect(takeoverTestTextClean(TAKEOVER_TEST_BODY_SALE)).toBe(true);
    expect(TAKEOVER_TEST_BODY_RENT).toContain("verificăm plata chiriei");
    expect(TAKEOVER_TEST_BODY_RENT).not.toContain("10%");
    expect(TAKEOVER_TEST_BODY_SALE).toContain("cumpărători relevanți");
  });

  it("pasul 2 curat trece garda; cu hotelier nu trece", () => {
    const clean = {
      kind: "owner_two_step2",
      text: takeoverTestStep2Message("https://realtrust.ro/e/abc1234"),
      buttons: TAKEOVER_TEST_STEP2_BUTTONS,
    };
    expect(takeoverTestTextClean(clean.text)).toBe(true);
    expect(isApprovedStep2Message(clean)).toBe(true);
    expect(isApprovedStep2Message({
      ...clean, text: clean.text + " În regim hotelier câștigați mai mult.",
    })).toBe(false);
  });

  it("butoanele noi: Publicați = acord, Discuție = cald, Nu doresc = refuz", () => {
    expect(classifyTwoStepSecondReply("Publicați anunțul")).toBe("consent");
    expect(classifyTwoStepSecondReply("Discuție 15 minute")).toBe("question");
    expect(classifyTwoStepSecondReply("Nu doresc")).toBe("refusal");
  });

  it("cohorta B 45–60 doar pe ruta de test; 85 neatins", () => {
    expect(takeoverTestCohort(80)).toBe("A");
    expect(takeoverTestCohort(60)).toBe("B");
    expect(takeoverTestCohort(45)).toBe("B");
    expect(takeoverTestCohort(44)).toBeNull();
    const base = { seller_type: "privat", lead_score: 50, agency_suspicion_score: 10 };
    expect(autoOutreachBlockReason(base)).toBe("low_score");
    expect(autoOutreachBlockReason(base, { takeoverTestCohort: true })).toBeNull();
    expect(autoOutreachBlockReason(
      { ...base, agency_suspicion_score: 85 }, { takeoverTestCohort: true },
    )).toBe("blocked_agency");
  });

  it("închirierile înaintea vânzărilor", () => {
    const ranked = takeoverTestRank([
      { category: "vanzare", lead_score: 90 },
      { category: "inchiriere", lead_score: 50 },
      { category: "inchiriere", lead_score: 70 },
    ]);
    expect(ranked.map((r) => r.lead_score)).toEqual([70, 50, 90]);
  });

  it("alerta caldă are 3 rânduri și cohorta", () => {
    const alert = warmReplyAlertText({
      zone: "Centru", category: "inchiriere", rooms: 2, size: 52,
      price: 450, reply: "Discuție 15 minute", cohort: "B",
    });
    expect(alert.split("\n")).toHaveLength(3);
    expect(alert).toContain("cohorta B");
  });
});
