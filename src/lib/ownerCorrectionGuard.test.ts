import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  isApprovedCorrectionMessage,
  OWNER_CORRECTION_KIND,
  previewCodesInText,
  step2PreviewDecision,
} from "../../supabase/functions/_shared/ownerTwoStepGuard";
import {
  TWO_STEP_BUTTONS,
  twoStepSecondMessage,
} from "../../supabase/functions/_shared/waOwnerOutreachTemplate";
import { waDecisionAlerts, waDecisionReasonRo } from "../../supabase/functions/_shared/waDecisionLog";

// Prevenție (Laurentiu, 26 dec 2026): proprietar cu două anunțuri pe
// același număr — garsonieră de vânzare în Steaua (anunțul pasului 1,
// cod c34tj3pm) și închiriere mai nouă în Unirii (cod m8wc3e2r).
// Pasul 2 a luat codul celui mai nou anunț de pe număr, deci
// previzualizarea a arătat alt anunț; corecția aprobată de Adrian a fost
// apoi blocată de limita de ritm. Reguli: previzualizarea numai din
// anunțul conversației, blocare la cod diferit, corecție aprobată cu
// butoane exacte și jurnal, exceptată doar de la ritm, o singură dată.
const CORRECT_CODE = "c34tj3pm";
const WRONG_CODE = "m8wc3e2r";
const correctionText =
  "Revin cu o corecție la mesajul anterior: linkul trimis ducea spre " +
  "anunțul dumneavoastră de închiriere din Unirii, nu spre garsoniera de " +
  "vânzare din Steaua, despre care v-am scris inițial. Previzualizarea " +
  `corectă, pentru garsoniera din Steaua la 30.000 €, este aici: ` +
  `https://realtrust.ro/e/${CORRECT_CODE}. Îl putem publica în forma aceasta?`;

describe("previzualizarea pasului 2 = anunțul conversației", () => {
  it("codul corect al anunțului conversației trece", () => {
    expect(step2PreviewDecision({
      text: twoStepSecondMessage(`https://realtrust.ro/e/${CORRECT_CODE}`),
      listingShortCode: CORRECT_CODE,
      listingProven: true,
    })).toEqual({ allowed: true });
  });

  it("codul altui anunț al aceluiași număr e blocat (cazul Laurentiu)", () => {
    expect(step2PreviewDecision({
      text: twoStepSecondMessage(`https://realtrust.ro/e/${WRONG_CODE}`),
      listingShortCode: CORRECT_CODE,
      listingProven: true,
    })).toEqual({ allowed: false, reason: "step2_preview_mismatch" });
    // Două coduri în text nu trec nici dacă unul e corect.
    expect(step2PreviewDecision({
      text: `https://realtrust.ro/e/${CORRECT_CODE} https://realtrust.ro/e/${WRONG_CODE}`,
      listingShortCode: CORRECT_CODE,
      listingProven: true,
    }).allowed).toBe(false);
  });

  it("fără anunț dovedit, pasul 2 nu pleacă pe ghicite", () => {
    expect(step2PreviewDecision({
      text: twoStepSecondMessage(`https://realtrust.ro/e/${CORRECT_CODE}`),
      listingShortCode: null,
      listingProven: false,
    })).toEqual({ allowed: false, reason: "step2_preview_unverified" });
  });

  it("anunț fără cod: linkul de rezervă trece, codul altui anunț nu", () => {
    expect(step2PreviewDecision({
      text: twoStepSecondMessage("https://realtrust.ro/analiza-anunt?zona=Steaua"),
      listingShortCode: null,
      listingProven: true,
    })).toEqual({ allowed: true });
    expect(step2PreviewDecision({
      text: twoStepSecondMessage(`https://realtrust.ro/e/${WRONG_CODE}`),
      listingShortCode: null,
      listingProven: true,
    }).allowed).toBe(false);
  });

  it("codurile din text se extrag exact", () => {
    expect(previewCodesInText(correctionText)).toEqual([CORRECT_CODE]);
    expect(previewCodesInText("fără link")).toEqual([]);
  });
});

describe("corecția aprobată de Adrian", () => {
  const correction = {
    kind: OWNER_CORRECTION_KIND,
    text: correctionText,
    buttons: TWO_STEP_BUTTONS,
  };

  it("forma aprobată (corecție-continuare + link corect + butoane) trece", () => {
    expect(isApprovedCorrectionMessage(correction, CORRECT_CODE)).toBe(true);
  });

  it("eticheta singură, alt text, link greșit sau butoane lipsă nu trec", () => {
    expect(isApprovedCorrectionMessage(
      { kind: OWNER_CORRECTION_KIND, buttons: TWO_STEP_BUTTONS }, CORRECT_CODE,
    )).toBe(false);
    expect(isApprovedCorrectionMessage(
      { ...correction, text: "Bună ziua, vă scriu din nou cu oferta noastră." },
      CORRECT_CODE,
    )).toBe(false);
    expect(isApprovedCorrectionMessage(
      { ...correction, text: correctionText.replace(CORRECT_CODE, WRONG_CODE) },
      CORRECT_CODE,
    )).toBe(false);
    expect(isApprovedCorrectionMessage(
      { ...correction, buttons: [] }, CORRECT_CODE,
    )).toBe(false);
    expect(isApprovedCorrectionMessage(
      { ...correction, kind: "owner_two_step2" }, CORRECT_CODE,
    )).toBe(false);
  });

  it("motivele de blocare sunt în română și ridică alerta de pas 2 neplecat", () => {
    expect(waDecisionReasonRo("step2_preview_mismatch")).toContain("alt anunț");
    expect(waDecisionReasonRo("correction_already_sent")).toContain("nu se repetă");
    expect(waDecisionAlerts({
      conversationId: "c1", route: "wa-andrei-send", decision: "blocked",
      reasonCode: "step2_preview_mismatch", step2Sent: false,
    })).toContain("blocked_without_step2");
  });
});

describe("cablarea rutelor (webhook, poartă, trimitere, corecție)", () => {
  const read = (rel: string) =>
    readFileSync(new URL(rel, import.meta.url), "utf8");

  it("webhook-ul construiește previzualizarea numai din anunțul conversației", () => {
    const webhook = read("../../supabase/functions/wa-andrei-webhook/index.ts");
    expect(webhook).toContain("conversationListing?.short_code");
    expect(webhook).not.toContain("short_code: latestListing?.short_code");
    // Starea fluxului primește anunțul conversației, nu rămâne goală.
    expect(webhook).toContain("prospect_listing_id: conversationListing?.id");
  });

  it("poarta comună verifică previzualizarea și excepția de ritm a corecției", () => {
    const guard = read("../../supabase/functions/_shared/waAutoSendGuard.ts");
    expect(guard).toContain("step2PreviewDecision");
    expect(guard).toContain("correction_already_sent");
    expect(guard).toContain("prospectListingId");
    // Anunțul conversației vine din coadă/consimțământ, nu din „cel mai nou
    // anunț de pe număr” (nicio citire prospect_listings după telefon).
    expect(guard).toContain('.eq("id", flowState.prospectListingId)');
    expect(guard).not.toContain('from("prospect_listings")\n        .select("id, short_code").in("phone_normalized"');
  });

  it("corecția are rută cu butoane exacte, jurnal și rezervare separată", () => {
    const adminSend = read("../../supabase/functions/wa-admin-send-text/index.ts");
    expect(adminSend).toContain("OWNER_CORRECTION_KIND");
    expect(adminSend).toContain("TWO_STEP_BUTTONS.map");
    const send = read("../../supabase/functions/wa-andrei-send/index.ts");
    expect(send).toContain("auto:${OWNER_CORRECTION_KIND}:${conversationId}");
    // Jurnalul de decizii înregistrează trimis/blocat pe aceeași rută.
    expect(send).toContain("logWaDecision");
  });
});
