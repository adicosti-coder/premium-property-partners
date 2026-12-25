import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  PUBLISH_RECONFIRMATION_SOURCE,
  PUBLISH_RECONFIRMATION_TEMPLATE,
  reconfirmationDecision,
  reconfirmationParamsValid,
  reconfirmationWindow,
  type ReconfirmationFacts,
} from "../../supabase/functions/_shared/publishReconfirmation";
import {
  queueAutoKind,
  queueGuardDecision,
  queueSourceCategory,
} from "../../supabase/functions/_shared/waQueueGuardPolicy";

// Ruta dedicată de reconfirmare a publicării (Adrian, 26 dec 2026):
// acord din octombrie, anunț ascuns `needs_review`, o singură trimitere
// pe numărul din acord, luni–sâmbătă 09:00–19:00, șablonul aprobat exact.
const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const queueWorker = read("../../supabase/functions/wa-outbound-queue-worker/index.ts");

const outsideFlow = { inTwoStepFlow: false, step2Sent: false };
const inFlowBeforeStep2 = { inTwoStepFlow: true, step2Sent: false };

const goodFacts: ReconfirmationFacts = {
  consentStatus: "published",
  revokedAt: null,
  consentedAt: "2026-10-24T10:00:00Z",
  publishedAt: "2026-10-24T10:05:00Z",
  phoneMatchesAgreement: true,
  propertyNeedsReview: true,
  propertyActive: true,
  agencyBlocked: false,
  doNotCall: false,
  alreadySent: false,
  paramsValid: true,
};

describe("politica cozii: ruta de reconfirmare", () => {
  it("sursa dedicată e continuare, doar pe șablonul aprobat exact", () => {
    expect(PUBLISH_RECONFIRMATION_SOURCE).toBe("publish_reconfirmation");
    expect(PUBLISH_RECONFIRMATION_TEMPLATE).toBe("reconfirmare_publicare_v1");
    expect(queueSourceCategory(PUBLISH_RECONFIRMATION_SOURCE)).toBe("continuation");
    expect(queueAutoKind(PUBLISH_RECONFIRMATION_SOURCE)).toBe("publish_reconfirmation");
    expect(queueGuardDecision({
      source: PUBLISH_RECONFIRMATION_SOURCE,
      templateName: PUBLISH_RECONFIRMATION_TEMPLATE,
      twoStep: outsideFlow,
    })).toMatchObject({
      action: "allow", isFirstContact: false,
      // Răspunsul anterior e acordul însuși; STOP-ul rămâne blocant.
      replyCheckExempt: true, stoppedCheckExempt: false, dedupExempt: true,
    });
    for (const templateName of [
      "acord_publicare_proprietar_v5", "andrei_followup_ro",
      "prospect_intro_premium_v6", "outreach_disponibilitate_v1", "", null,
    ]) {
      expect(queueGuardDecision({
        source: PUBLISH_RECONFIRMATION_SOURCE, templateName, twoStep: outsideFlow,
      }).action).toBe("cancel");
    }
  });

  it("în fluxul în doi pași, înainte de pasul 2, reconfirmarea e blocată", () => {
    expect(queueGuardDecision({
      source: PUBLISH_RECONFIRMATION_SOURCE,
      templateName: PUBLISH_RECONFIRMATION_TEMPLATE,
      twoStep: inFlowBeforeStep2,
    })).toMatchObject({ action: "cancel", status: "blocked_two_step_step2_only" });
  });
});

describe("fereastra de trimitere luni–sâmbătă 09:00–19:00", () => {
  it("sâmbăta în fereastră e deschis, duminica e închis", () => {
    // Sâmbătă 26 dec 2026, 10:00 EET = 08:00 UTC.
    expect(reconfirmationWindow(new Date("2026-12-26T08:00:00Z")).open).toBe(true);
    // Sâmbătă 08:59 EET și 19:00 EET: închis.
    expect(reconfirmationWindow(new Date("2026-12-26T06:59:00Z")).open).toBe(false);
    expect(reconfirmationWindow(new Date("2026-12-26T17:00:00Z")).open).toBe(false);
    // Duminică 27 dec 2026, 10:00 EET: închis, următorul 09:05 e luni.
    const sunday = reconfirmationWindow(new Date("2026-12-27T08:00:00Z"));
    expect(sunday.open).toBe(false);
    expect(sunday.nextSendAt.toISOString()).toBe("2026-12-28T07:05:00.000Z");
  });

  it("amânarea de sâmbătă seara sare duminica", () => {
    const satEvening = reconfirmationWindow(new Date("2026-12-26T17:30:00Z"));
    expect(satEvening.open).toBe(false);
    expect(satEvening.nextSendAt.toISOString()).toBe("2026-12-28T07:05:00.000Z");
    const satEarly = reconfirmationWindow(new Date("2026-12-26T05:00:00Z"));
    expect(satEarly.nextSendAt.toISOString()).toBe("2026-12-26T07:05:00.000Z");
  });
});

describe("parametrii șablonului: exact 4, compleți", () => {
  it("parametrii verificați ai candidaților trec", () => {
    expect(reconfirmationParamsValid(
      ["octombrie", "închiriere", "Torontalului", "500 €/lună"],
    )).toBe(true);
    expect(reconfirmationParamsValid(
      ["octombrie", "închiriere", "Complexul Studențesc", "500 €/lună"],
    )).toBe(true);
    expect(reconfirmationParamsValid(
      ["octombrie", "vânzare", "Centru", "180.000 €"],
    )).toBe(true);
  });

  it("lipsă, gol, tip greșit sau preț fără cifră nu trec", () => {
    for (const params of [
      ["octombrie", "închiriere", "Torontalului"],
      ["octombrie", "închiriere", "Torontalului", "500 €/lună", "extra"],
      ["", "închiriere", "Torontalului", "500 €/lună"],
      ["octombrie", "apartament", "Torontalului", "500 €/lună"],
      ["octombrie", "închiriere", "Torontalului", "prețul din anunț"],
      "octombrie", null, undefined,
    ]) {
      expect(reconfirmationParamsValid(params)).toBe(false);
    }
  });
});

describe("decizia fail-closed din faptele verificate", () => {
  it("acord nerevocat, număr din acord, anunț ascuns: permis", () => {
    expect(reconfirmationDecision(goodFacts)).toEqual({ action: "allow" });
    expect(reconfirmationDecision({
      ...goodFacts, consentStatus: "granted", consentedAt: null,
    })).toEqual({ action: "allow" });
  });

  it("fiecare fapt contradictoriu anulează, cu motivul lui", () => {
    const cases: [Partial<ReconfirmationFacts>, string][] = [
      [{ consentStatus: null }, "blocked_reconfirmation_no_agreement"],
      [{ consentStatus: "requested" }, "blocked_reconfirmation_no_agreement"],
      [{ consentedAt: null, publishedAt: null }, "blocked_reconfirmation_no_agreement"],
      [{ revokedAt: "2026-11-01T00:00:00Z" }, "blocked_reconfirmation_revoked"],
      [{ consentStatus: "revoked" }, "blocked_reconfirmation_revoked"],
      [{ phoneMatchesAgreement: false }, "blocked_reconfirmation_phone_mismatch"],
      [{ propertyNeedsReview: false }, "blocked_reconfirmation_not_hidden"],
      [{ propertyNeedsReview: null }, "blocked_reconfirmation_not_hidden"],
      [{ propertyActive: false }, "blocked_reconfirmation_not_hidden"],
      [{ agencyBlocked: true }, "blocked_agency"],
      [{ doNotCall: true }, "blocked_dnc"],
      [{ alreadySent: true }, "blocked_reconfirmation_already_sent"],
      [{ paramsValid: false }, "blocked_reconfirmation_params"],
    ];
    for (const [patch, status] of cases) {
      expect(reconfirmationDecision({ ...goodFacts, ...patch }))
        .toMatchObject({ action: "cancel", status });
    }
  });
});

describe("workerul cozii: verificările rutei, în sursă", () => {
  it("curățarea anunțurilor vechi exceptă doar sursa dedicată", () => {
    expect(queueWorker).toContain("r.source !== PUBLISH_RECONFIRMATION_SOURCE");
  });

  it("fereastra se aplică inclusiv la force, cu amânare nu anulare", () => {
    expect(queueWorker).toContain("reconfirmationWindow(new Date())");
    expect(queueWorker).toContain('reason: "publish_reconfirmation_window"');
  });

  it("acordul, numărul din acord, lista de agenții și unicitatea, înainte de rezervare", () => {
    const decisionAt = queueWorker.indexOf("reconfirmationDecision({");
    const reserveAt = queueWorker.indexOf("reservePhoneSend(supabase");
    expect(decisionAt).toBeGreaterThan(-1);
    expect(reserveAt).toBeGreaterThan(decisionAt);
    expect(queueWorker).toContain('from("wa_publish_consents")');
    expect(queueWorker).toContain('from("agency_blocklist")');
    expect(queueWorker).toContain("phoneMatchesAgreement: !!consent");
    expect(queueWorker).toContain("reconfirmationParamsValid(item.template_params)");
    // Șablonul nu e înlocuit cu cel de acord pentru această sursă.
    expect(queueWorker).not.toContain(
      "publish_reconfirmation\" || item.source === \"publish_consent_reminder\"",
    );
  });

  it("STOP-ul blochează chiar dacă răspunsul anterior e exceptat", () => {
    expect(queueWorker).toContain(
      "queueDecision.replyCheckExempt && !queueDecision.stoppedCheckExempt",
    );
  });
});
