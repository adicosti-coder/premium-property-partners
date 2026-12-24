import { describe, expect, it } from "vitest";
import {
  isApprovedStep2Message,
  twoStepOutboundDecision,
} from "../../supabase/functions/_shared/ownerTwoStepGuard";
import {
  TWO_STEP_BUTTONS,
  TWO_STEP_OPT_OUT_CLOSING,
  classifyTwoStepFirstReply,
  ownerOutreachConsentCheck,
  twoStepSecondMessage,
} from "../../supabase/functions/_shared/waOwnerOutreachTemplate";

// Prevenție (Adrian, 24 dec 2026): după confirmarea disponibilității a
// plecat de două ori varianta greșită în loc de pasul 2 aprobat cu butoane —
// Bran Adrian 09:01 (link de estimare + „DA” în text, fără butoane) și
// Artmix Studio 15:33 (evaluare de chirie + vizionare, fără butoane).
// PR #170 a reparat clasificarea; garda de aici închide toate rutele:
// în fluxul în doi pași, înainte de pasul 2, singurul mesaj automat de
// continuare posibil este pasul 2 aprobat complet.
const inFlow = { inTwoStepFlow: true, step2Sent: false };
const step2 = {
  kind: "owner_two_step2",
  text: twoStepSecondMessage("https://realtrust.ro/e/abc123"),
  buttons: TWO_STEP_BUTTONS,
};

describe("garda fluxului în doi pași", () => {
  it("frazele exacte Bran/Artmix sunt confirmare de disponibilitate, nu acord", () => {
    // Artmix Studio, fraza exactă din 24 dec 2026.
    expect(classifyTwoStepFirstReply(
      "Bună ziua. Apartamentul este în zona spitalului județean. Da, mai este valabil.",
    )).toBe("confirm");
    expect(classifyTwoStepFirstReply("Da, mai este valabil")).toBe("confirm");
    // Un „DA” după pasul 1 nu e acord de publicare (recheck-ul nu îl mai ia).
    expect(ownerOutreachConsentCheck("Da", "outreach_disponibilitate_v1").status)
      .toBe("not_applicable");
    expect(ownerOutreachConsentCheck("DA, publicați", "outreach_disponibilitate_v1").status)
      .toBe("not_applicable");
  });

  it("pasul 2 aprobat complet (text + butoane) este singurul mesaj de continuare", () => {
    expect(isApprovedStep2Message(step2)).toBe(true);
    expect(twoStepOutboundDecision(inFlow, step2)).toEqual({ allowed: true });
    // Pasul 1 însuși și închiderea de refuz cu textul exact pot pleca;
    // eticheta singură, fără textul aprobat, nu mai trece (24 dec 2026).
    expect(twoStepOutboundDecision(inFlow, { template: "outreach_disponibilitate_v1" }))
      .toEqual({ allowed: true });
    expect(twoStepOutboundDecision(inFlow, {
      kind: "owner_two_step_optout", text: TWO_STEP_OPT_OUT_CLOSING,
    })).toEqual({ allowed: true });
    expect(twoStepOutboundDecision(inFlow, { kind: "owner_two_step_optout" }).allowed)
      .toBe(false);
    expect(twoStepOutboundDecision(inFlow, {
      kind: "quick_no", text: "Am înțeles. Nu vă mai contactăm. O zi frumoasă!",
    })).toEqual({ allowed: true });
  });

  it("„pasul 2” fără butoane sau cu alt text e blocat (greșeala Bran/Artmix)", () => {
    expect(twoStepOutboundDecision(inFlow, { ...step2, buttons: [] }).allowed).toBe(false);
    expect(twoStepOutboundDecision(inFlow, { ...step2, buttons: undefined }).allowed).toBe(false);
    expect(twoStepOutboundDecision(inFlow, {
      kind: "owner_two_step2",
      text: "Mulțumim pentru răspuns! Estimarea gratuită este aici: https://realtrust.ro/e/x. Scrieți „DA”.",
      buttons: TWO_STEP_BUTTONS,
    }).allowed).toBe(false);
  });

  it("fiecare rută cu varianta greșită e blocată înainte de pasul 2", () => {
    const wrongRoutes: { kind?: string; template?: string }[] = [
      // waAutoReply: evaluare + vizionare / obiecții cu estimare / salut cu estimare
      { kind: "owner_collab_yes" },
      { kind: "owner_viewing" },
      { kind: "owner_call_request" },
      { kind: "owner_hotel_calc" },
      { kind: "owner_obj_agency" },
      { kind: "owner_obj_fee" },
      { kind: "owner_obj_price" },
      { kind: "owner_price_question" },
      { kind: "owner_terms_link" },
      { kind: "friendly_greeting" },
      // Webhook: cerere de acord cu estimare + „DA” în text, calificare, ack
      { kind: "publish_consent_request" },
      { kind: "publish_consent" },
      { kind: "publish_consent_reconfirm" },
      { kind: "intake" },
      { kind: "ack" },
      { kind: "listing_analysis_ack_123" },
      // LLM (wa-andrei-reply) și rutele client/auto
      { kind: "ai_reply" },
      { kind: "auto_management" },
      { kind: "client_viewing_ask_zone" },
      // Cron-uri/cozi: reminder de acord, follow-up, estimare deschisă, recontactare
      { kind: "publish_consent_reminder" },
      { kind: "reengage" },
      { template: "andrei_followup_ro" },
      { template: "estimare_deschisa_followup_v1" },
      { template: "acord_publicare_proprietar_v5" },
      { template: "outreach_preluare_vanzare_v1" },
      { template: "outreach_preluare_inchiriere_v1" },
      { template: "outreach_proprietar_butoane_v1" },
    ];
    for (const out of wrongRoutes) {
      const d = twoStepOutboundDecision(inFlow, out);
      expect(d.allowed, JSON.stringify(out)).toBe(false);
    }
  });

  it("după pasul 2 sau în afara fluxului, garda nu blochează conversația", () => {
    expect(twoStepOutboundDecision(
      { inTwoStepFlow: true, step2Sent: true }, { kind: "ai_reply" },
    )).toEqual({ allowed: true });
    expect(twoStepOutboundDecision(
      { inTwoStepFlow: false, step2Sent: false }, { kind: "owner_collab_yes" },
    )).toEqual({ allowed: true });
    // Mesajul manual al omului (Admin) rămâne posibil oricând.
    expect(twoStepOutboundDecision(inFlow, { kind: "manual", manual: true }))
      .toEqual({ allowed: true });
  });

  it("vândut/închiriat/număr greșit la pasul 1 = refuz, nu pasul 2", () => {
    for (const t of [
      "Am vândut deja apartamentul",
      "L-am închiriat, mulțumesc",
      "Număr greșit",
      "Da, mai este valabil, dar nu doresc",
    ]) {
      expect(classifyTwoStepFirstReply(t), t).toBe("refusal");
    }
  });
});
