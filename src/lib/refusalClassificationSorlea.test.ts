import { describe, expect, it } from "vitest";
import { classifyTwoStepFirstReply, classifyTwoStepSecondReply } from "../../supabase/functions/_shared/waOwnerOutreachTemplate";
import { detectPublishIntent, isClearRefusal } from "../../supabase/functions/_shared/waAutoReply";
import { waDecisionAlerts } from "../../supabase/functions/_shared/waDecisionLog";

// Cazul Sorlea G, 29 dec 2026: textul de acord a fost clasificat refuz,
// do-not-contact scris, închiderea de refuz trimisă, deși butonul
// „DA, publicați” a venit 2 secunde mai târziu.
const SORLEA_TEXT =
  "Nu reușesc să văd anunțul despre care este vorba, dar bănuiesc că e vorba despre apartamentul ultracentral la 180.000 euro, suntem de acord cu promovarea pe pagina agenției pentru care lucraţi";

describe("clasificare refuz — cazul Sorlea", () => {
  it("acordul cu negație de deschidere e consimțământ, nu refuz", () => {
    expect(classifyTwoStepSecondReply(SORLEA_TEXT)).toBe("consent");
    expect(isClearRefusal(SORLEA_TEXT)).toBe(false);
    expect(detectPublishIntent(SORLEA_TEXT, { pendingConsent: true })).toBe("consent");
  });

  it("butonul DA rămâne consimțământ", () => {
    expect(classifyTwoStepSecondReply("DA, publicați")).toBe("consent");
    expect(classifyTwoStepSecondReply("Publicați anunțul")).toBe("consent");
  });

  it("refuzurile explicite rămân refuzuri", () => {
    expect(classifyTwoStepSecondReply("Nu doresc")).toBe("refusal");
    expect(classifyTwoStepSecondReply("Nu sunt de acord cu promovarea")).toBe("refusal");
    expect(classifyTwoStepSecondReply("Nu, mulțumesc")).toBe("refusal");
    expect(isClearRefusal("Nu sunt interesată")).toBe(true);
    expect(isClearRefusal("Nu doresc, suntem de acord altădată")).toBe(true);
  });

  it("consimțământ acordat dar blocat ridică anomalie automată", () => {
    expect(waDecisionAlerts({
      route: "wa-andrei-webhook", decision: "alert",
      reasonCode: "consent_granted_blocked_dnc", hasDnc: true,
    })).toContain("consent_granted_not_published");
  });
});

describe("clasificare refuz — cazul George", () => {
  it("typo interasat e refuz definitiv, nu confirmare", () => {
    const text = "Buna, nu sunt interasat, Multumesc!";
    expect(classifyTwoStepFirstReply(text)).toBe("refusal");
    expect(classifyTwoStepSecondReply(text)).toBe("refusal");
    expect(isClearRefusal(text)).toBe(true);
    expect(classifyTwoStepFirstReply("Nu sunt interesat")).toBe("refusal");
    expect(classifyTwoStepFirstReply("Nu suntem interesati")).toBe("refusal");
    expect(classifyTwoStepFirstReply("Da, mai este valabil")).toBe("confirm");
  });
});
