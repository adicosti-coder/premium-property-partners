import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  publishConsentRequestDecision,
  queueAutoKind,
  queueGuardDecision,
  queueSourceCategory,
  queueTemplateParams,
  QUEUE_FOLLOWUP_TEMPLATE,
} from "../../supabase/functions/_shared/waQueueGuardPolicy";

// Închiderea rutelor WhatsApp rămase (Adrian, 24 dec 2026): autopilotul
// vocal nu mai aprobă automat text liber prin Make, linkul publicat și
// confirmarea calculatorului trec prin poarta unică, coada nu mai cade pe
// intro, follow-up-ul neaprobat oprește rularea, cererea de acord la rece
// e blocată înainte de orice scriere.
const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const voice = read("../../supabase/functions/voice-agent-autopilot/index.ts");
const publishWorker = read("../../supabase/functions/auto-publish-listing-worker/index.ts");
const metaNotify = read("../../supabase/functions/handle-lead-whatsapp/metaNotify.ts");
const queueWorker = read("../../supabase/functions/wa-outbound-queue-worker/index.ts");
const followupNudge = read("../../supabase/functions/wa-followup-nudge/index.ts");
const consentRequest = read("../../supabase/functions/wa-request-publish-consent/index.ts");

const outsideFlow = { inTwoStepFlow: false, step2Sent: false };
const inFlowBeforeStep2 = { inTwoStepFlow: true, step2Sent: false };
const afterStep2 = { inTwoStepFlow: true, step2Sent: true };

describe("politica cozii: prim contact doar pe pasul 1", () => {
  it("sursele de prim contact pleacă doar pe șablonul pasului 1", () => {
    for (const source of ["owner_outreach_auto", "scraper", "auto_import", "auto_score"]) {
      expect(queueSourceCategory(source)).toBe("first_contact");
      expect(queueGuardDecision({
        source, templateName: "outreach_disponibilitate_v1", twoStep: outsideFlow,
      })).toMatchObject({ action: "allow", isFirstContact: true, autoKind: "owner_two_step1" });
      for (const templateName of ["prospect_intro_premium_v6", "outreach_preluare_vanzare_v1", "", null]) {
        expect(queueGuardDecision({ source, templateName, twoStep: outsideFlow }).action)
          .toBe("cancel");
      }
    }
  });

  it("sursa necunoscută se anulează, nu pleacă intro", () => {
    for (const source of ["necunoscut", "", null, undefined]) {
      const d = queueGuardDecision({
        source, templateName: "prospect_intro_premium_v6", twoStep: outsideFlow,
      });
      expect(d).toMatchObject({ action: "cancel", status: "blocked_unknown_source" });
      if (d.action === "cancel") expect(d.reasonRo).toContain("sursă necunoscută");
    }
  });
});

describe("politica cozii: continuări fără intro", () => {
  it("follow-up-ul își păstrează șablonul propriu, intro/lipsă = anulat", () => {
    for (const source of ["followup", "followup2", "andrei_followup"]) {
      expect(queueGuardDecision({
        source, templateName: "andrei_followup_ro", twoStep: outsideFlow,
      })).toMatchObject({ action: "allow", isFirstContact: false, replyCheckExempt: false });
      for (const templateName of ["prospect_intro_premium_v6", "", null]) {
        const d = queueGuardDecision({ source, templateName, twoStep: outsideFlow });
        expect(d.action).toBe("cancel");
        if (d.action === "cancel") expect(d.reasonRo).toContain("intro");
      }
    }
  });

  it("în fluxul în doi pași, înainte de pasul 2, continuările se anulează", () => {
    const templates: Record<string, string> = {
      followup: "andrei_followup_ro",
      followup2: "andrei_followup_ro",
      andrei_followup: "andrei_followup_ro",
      publish_consent_request: "acord_publicare_proprietar_v5",
      publish_consent_reminder: "acord_publicare_proprietar_v5",
    };
    for (const [source, templateName] of Object.entries(templates)) {
      expect(queueGuardDecision({ source, templateName, twoStep: inFlowBeforeStep2 }).action)
        .toBe("cancel");
    }
  });

  it("excepțiile neschimbate își păstrează șablonul propriu", () => {
    expect(queueGuardDecision({
      source: "owner_recontact", templateName: "outreach_proprietar_reluare_v2",
      twoStep: inFlowBeforeStep2,
    })).toMatchObject({ action: "allow", category: "exception", dedupExempt: false });
    expect(queueGuardDecision({
      source: "estimate_followup", templateName: "estimare_deschisa_followup_v1",
      twoStep: inFlowBeforeStep2,
    })).toMatchObject({ action: "allow", category: "exception", dedupExempt: true });
  });

  it("etichetele auto_kind pentru gardă și jurnal", () => {
    expect(queueAutoKind("followup")).toBe("owner_followup");
    expect(queueAutoKind("publish_consent_request")).toBe("publish_consent_request");
    expect(queueAutoKind("owner_outreach_auto")).toBe("owner_two_step1");
  });
});

describe("cererea de acord: închisă la rece, legitimă după pasul 2", () => {
  it("fără pasul 2 trimis e blocată, cu pasul 2 e permisă", () => {
    expect(publishConsentRequestDecision(outsideFlow))
      .toEqual({ allowed: false, status: "blocked_two_step_first_contact" });
    expect(publishConsentRequestDecision(inFlowBeforeStep2).allowed).toBe(false);
    expect(publishConsentRequestDecision(afterStep2)).toEqual({ allowed: true });
  });

  it("din coadă, după pasul 2, doar pe șablonul dedicat, fără contor", () => {
    expect(queueGuardDecision({
      source: "publish_consent_request",
      templateName: "acord_publicare_proprietar_v5", twoStep: afterStep2,
    })).toMatchObject({
      action: "allow", isFirstContact: false,
      replyCheckExempt: true, dedupExempt: true,
    });
    for (const templateName of ["prospect_intro_premium_v6", "andrei_followup_ro", ""]) {
      expect(queueGuardDecision({
        source: "publish_consent_request", templateName, twoStep: afterStep2,
      }).action).toBe("cancel");
    }
    expect(queueGuardDecision({
      source: "publish_consent_request",
      templateName: "acord_publicare_proprietar_v5", twoStep: outsideFlow,
    })).toMatchObject({ action: "cancel", status: "blocked_two_step_first_contact" });
  });

  it("reminderul de acord cere șablonul dedicat, niciodată intro", () => {
    expect(queueGuardDecision({
      source: "publish_consent_reminder",
      templateName: "prospect_intro_premium_v6", twoStep: outsideFlow,
    }).action).toBe("cancel");
    expect(queueGuardDecision({
      source: "publish_consent_reminder",
      templateName: "acord_publicare_proprietar_v3", twoStep: outsideFlow,
    }).action).toBe("allow");
  });
});

describe("rutele închise, în surse", () => {
  it("autopilotul vocal: niciun draft aprobat automat, niciun Make", () => {
    expect(voice).not.toContain("MAKE_WEBHOOK_URL");
    expect(voice).not.toContain("autopilot_followup_send");
    expect(voice).not.toContain('followup_status: "auto_approved"');
    expect(voice).toContain('followup_status: "pending_review"');
    // Apelurile rămân neschimbate.
    expect(voice).toContain("voice-agent-auto-dial");
  });

  it("linkul publicat trece prin poarta unică, alerta internă e separată", () => {
    expect(publishWorker).toContain('kind: "owner_published_link"');
    expect(publishWorker).toContain("pairedFollowup: true");
    const guardAt = publishWorker.indexOf("checkAutoSend(supabase");
    const sendAt = publishWorker.indexOf("sendWaText(String(prospect.phone_normalized)");
    expect(guardAt).toBeGreaterThan(-1);
    expect(sendAt).toBeGreaterThan(guardAt);
    expect(publishWorker).not.toContain('sendWaText("40723154520"');
    expect(publishWorker).toContain("sendAdminText(`");
    expect(publishWorker).toContain("Publicat automat după");
  });

  it("confirmarea calculatorului, ambele variante, e gardată înainte de Meta", () => {
    const kinds = metaNotify.match(/kind: "calculator_confirmation"/g) ?? [];
    expect(kinds).toHaveLength(2);
    expect(metaNotify).toContain("guard_blocked:");
    // Alerta internă rămâne pe numărul de administrare, negardată ca vizitator.
    expect(metaNotify).toContain("to: ADMIN_ALERT_NUMBER");
  });

  it("workerul cozii: politica înainte de contor și rezervare, auto_kind trimis", () => {
    const policyAt = queueWorker.indexOf("queueGuardDecision({");
    const claimAt = queueWorker.indexOf('supabase.rpc("claim_owner_first_contact"');
    const reserveAt = queueWorker.indexOf("reservePhoneSend(supabase");
    expect(policyAt).toBeGreaterThan(-1);
    expect(claimAt).toBeGreaterThan(policyAt);
    expect(reserveAt).toBeGreaterThan(policyAt);
    expect(queueWorker).toContain("auto_kind: queueDecision.autoKind");
    expect(queueWorker).not.toContain("preferredIntroTemplate");
    // Follow-up-ul nu mai e exceptat de verificarea răspunsului.
    expect(queueWorker).not.toContain("if (!isFollowup)");
    expect(queueWorker).toContain("if (!queueDecision.replyCheckExempt)");
  });

  it("follow-up-ul neaprobat oprește rularea, fără fallback intro", () => {
    expect(followupNudge).toContain('stopped: "followup_template_not_approved"');
    expect(followupNudge).not.toContain("folosesc");
  });

  it("andrei_followup_ro pleacă cu 0 parametri, inclusiv din rânduri vechi", () => {
    // Defectul din 25 dec 2026: parametrul mesajului inițial (zona) era
    // copiat în follow-up, iar Meta refuza — șablonul nu are variabile.
    expect(QUEUE_FOLLOWUP_TEMPLATE).toBe("andrei_followup_ro");
    expect(queueTemplateParams("andrei_followup_ro", ["Centru"])).toEqual([]);
    expect(queueTemplateParams("andrei_followup_ro", [])).toEqual([]);
    expect(queueTemplateParams("andrei_followup_ro", null)).toEqual([]);
    // Celelalte șabloane își păstrează parametrii proprii.
    expect(queueTemplateParams("prospect_intro_premium_v6", ["Centru"]))
      .toEqual(["Centru"]);
    expect(queueTemplateParams("outreach_disponibilitate_v1", ["vânzare", "zona Centru"]))
      .toEqual(["vânzare", "zona Centru"]);
    expect(queueTemplateParams("prospect_intro_premium_v6", null)).toEqual([]);
    // Normalizarea e aplicată la producere (nudge) și la trimitere (worker).
    expect(followupNudge).toContain("queueTemplateParams(");
    expect(followupNudge).not.toContain(
      "template_params: Array.isArray(item.template_params)",
    );
    expect(queueWorker).toContain(
      "queueTemplateParams(selectedTemplate, item.template_params)",
    );
  });

  it("cererea de acord: blocaj înainte de orice scriere, fără contor", () => {
    const decisionAt = consentRequest.indexOf("publishConsentRequestDecision(twoStep)");
    const consentWriteAt = consentRequest.indexOf('from("wa_publish_consents").upsert');
    const lockAt = consentRequest.indexOf('from("request_idempotency").insert');
    const queueAt = consentRequest.indexOf('from("wa_outbound_queue").insert');
    expect(decisionAt).toBeGreaterThan(-1);
    expect(consentWriteAt).toBeGreaterThan(decisionAt);
    expect(lockAt).toBeGreaterThan(decisionAt);
    expect(queueAt).toBeGreaterThan(decisionAt);
    expect(consentRequest).toContain('"template_not_approved"');
    expect(consentRequest).not.toContain("daily_cap");
    expect(consentRequest).toContain('auto_kind: "publish_consent_request"');
  });
});
