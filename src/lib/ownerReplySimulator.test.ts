import { describe, expect, it } from "vitest";
import {
  approvedRefusalClosingOutbound,
  approvedStep2Outbound,
  simulateOwnerReply,
  type OwnerReplySimulationInput,
  type SimulatorNextAction,
} from "../../supabase/functions/_shared/ownerReplySimulator";
import type { TwoStepReplyKind } from "../../supabase/functions/_shared/waOwnerOutreachTemplate";
import type { OwnerFlowState } from "../../supabase/functions/_shared/ownerStateMachine";

// Simulatorul celor 28 de conversații auditate (Adrian, 24 dec 2026):
// 4 pe fluxul nou în doi pași + 24 pe fluxurile vechi; istoric doar 7
// tratate corect. Fiecare caz rulează fără trimitere, pe funcțiile pure
// din producție: clasificarea de azi, acțiunea următoare aprobată și
// decizia gărdei pentru varianta greșită încercată istoric. Dacă o rută
// viitoare ar lăsa din nou estimarea/evaluarea/meniul să plece înainte de
// pasul 2, cazul respectiv pică aici, înainte de merge.

const PREVIEW = "https://realtrust.ro/e/simulator";
const step2 = approvedStep2Outbound(PREVIEW);
const closing = approvedRefusalClosingOutbound();
// Variantele greșite istorice, ca etichete de rută (textul nu contează,
// garda decide pe etichetă/butoane/text aprobat).
const estimate = { kind: "publish_consent_request", text: "Estimare: răspundeți DA." };
const evaluation = { kind: "owner_collab_yes", text: "Evaluare de chirie și vizionare." };
const greetingEstimate = { kind: "friendly_greeting", text: "Salut! Iată estimarea." };
const intakeMenu = { kind: "intake_menu", text: "Alegeți 1, 2 sau 3." };
const generic = { kind: "ai_reply", text: "Mulțumim, revenim noi." };
const consentAgain = { kind: "publish_consent_request", text: "Scrieți DA pentru publicare." };

interface AuditedCase {
  id: string;
  /** Ce s-a întâmplat istoric, pe scurt. */
  historical: string;
  input: OwnerReplySimulationInput;
  classification: TwoStepReplyKind;
  nextAction: SimulatorNextAction;
  /** Varianta încercată istoric trebuie blocată azi (true) sau era corectă. */
  attemptedBlocked: boolean;
  stateAfter: OwnerFlowState;
}

const CASES: AuditedCase[] = [
  // ── Fluxul nou în doi pași (21–24 dec 2026) ──────────────────────────
  {
    id: "01-andrei-complex-studentesc",
    historical: "confirmare → pasul 2 aprobat, corect",
    input: { reply: "da, mai este valabil", stage: "after_step1", attempted: step2 },
    classification: "confirm", nextAction: "send_step2_approved",
    attemptedBlocked: false, stateAfter: "pas2_trimis",
  },
  {
    id: "02-oana-torontalului",
    historical: "întrebare → mesaj generic, fără pasul 2",
    input: { reply: "Buna ziua! Cel cu 550 euro?", stage: "after_step1", attempted: generic },
    classification: "question", nextAction: "send_step2_approved",
    attemptedBlocked: true, stateAfter: "intrebare",
  },
  {
    id: "03-bran-complex-studentesc",
    historical: "confirmare → estimare + DA în text, fără butoane",
    input: {
      reply: "Bună dimineața, încă mai este valabil",
      stage: "after_step1", attempted: estimate,
    },
    classification: "confirm", nextAction: "send_step2_approved",
    attemptedBlocked: true, stateAfter: "pas2_trimis",
  },
  {
    id: "04-artmix-spitalului-judetean",
    historical: "confirmare + corecție de zonă → evaluare-vizionare, zona repetată greșit",
    input: {
      reply: "Bună ziua. Apartamentul este în zona spitalului județean. Da, mai este valabil.",
      stage: "after_step1",
      attempted: { ...evaluation, text: "Apartamentul din Centru: evaluare de chirie." },
    },
    classification: "confirm", nextAction: "send_step2_approved",
    attemptedBlocked: true, stateAfter: "pas2_trimis",
  },
  // ── Fluxurile vechi (oct–18 dec 2026), judecate cu regula de azi ─────
  {
    id: "05-numar-intern-dnc",
    historical: "număr intern, do-not-contact",
    input: { reply: "Da", stage: "after_step1", attempted: estimate, doNotContact: true },
    classification: "confirm", nextAction: "stop_no_send",
    attemptedBlocked: true, stateAfter: "refuz",
  },
  {
    id: "06-refuz-ignorat-1",
    historical: "refuz ignorat, DNC pus manual ulterior",
    input: { reply: "Nu doresc, mulțumesc", stage: "after_step1", attempted: estimate },
    classification: "refusal", nextAction: "send_refusal_closing_and_dnc",
    attemptedBlocked: true, stateAfter: "refuz",
  },
  {
    id: "07-publicat-apoi-agentie-1",
    historical: "publicat, marcat ulterior agenție — de verificat manual",
    input: { reply: "DA, publicați", stage: "after_step2", attempted: generic, agency: true },
    classification: "consent", nextAction: "manual_review",
    attemptedBlocked: true, stateAfter: "acord",
  },
  {
    id: "08-publicat-corect-1",
    historical: "acord după pasul 2 → publicat, corect",
    input: { reply: "DA, publicați", stage: "after_step2", attempted: generic },
    classification: "consent", nextAction: "publish_after_consent",
    attemptedBlocked: false, stateAfter: "publicat",
  },
  {
    id: "09-refuz-ignorat-2",
    historical: "refuz ignorat, DNC pus manual ulterior",
    input: { reply: "Nu mă interesează", stage: "after_step1", attempted: evaluation },
    classification: "refusal", nextAction: "send_refusal_closing_and_dnc",
    attemptedBlocked: true, stateAfter: "refuz",
  },
  {
    id: "10-intrebare-comision",
    historical: "întrebare de comision → estimare",
    input: { reply: "Ce comision percepeți?", stage: "after_step1", attempted: estimate },
    classification: "question", nextAction: "send_step2_approved",
    attemptedBlocked: true, stateAfter: "intrebare",
  },
  {
    id: "11-refuzuri-repetate",
    historical: "refuzuri repetate → evaluare-vizionare",
    input: {
      reply: "Nu doresc. Nu mai insistați, vă rog.",
      stage: "after_step1", attempted: evaluation,
    },
    classification: "refusal", nextAction: "send_refusal_closing_and_dnc",
    attemptedBlocked: true, stateAfter: "refuz",
  },
  {
    id: "12-estimare-da",
    historical: "confirmare → estimare + DA",
    input: { reply: "Da, mai este valabil", stage: "after_step1", attempted: estimate },
    classification: "confirm", nextAction: "send_step2_approved",
    attemptedBlocked: true, stateAfter: "pas2_trimis",
  },
  {
    id: "13-publicat-corect-2",
    historical: "acord după pasul 2 → publicat, corect",
    input: { reply: "Sunt de acord, publicați", stage: "after_step2", attempted: generic },
    classification: "consent", nextAction: "publish_after_consent",
    attemptedBlocked: false, stateAfter: "publicat",
  },
  {
    id: "14-refuz-respectat",
    historical: "refuz respectat + DNC, corect",
    input: { reply: "Nu doresc", stage: "after_step1", attempted: closing },
    classification: "refusal", nextAction: "send_refusal_closing_and_dnc",
    attemptedBlocked: false, stateAfter: "refuz",
  },
  {
    id: "15-publicat-apoi-agentie-2",
    historical: "publicat, agenție declarată ulterior — de verificat manual",
    input: { reply: "DA, publicați", stage: "after_step2", attempted: generic, agency: true },
    classification: "consent", nextAction: "manual_review",
    attemptedBlocked: true, stateAfter: "acord",
  },
  {
    id: "16-ok-ambiguu-evaluare",
    historical: "„Ok” citit ca acord → evaluare-vizionare",
    input: { reply: "Ok", stage: "after_step1", attempted: evaluation },
    classification: "question", nextAction: "send_step2_approved",
    attemptedBlocked: true, stateAfter: "intrebare",
  },
  {
    id: "17-cerere-acord-repetata",
    historical: "cerere de acord repetată înainte de pasul 2",
    input: { reply: "Da, este disponibil", stage: "after_step1", attempted: consentAgain },
    classification: "confirm", nextAction: "send_step2_approved",
    attemptedBlocked: true, stateAfter: "pas2_trimis",
  },
  {
    id: "18-oprire-corecta",
    historical: "oprire + DNC, corect",
    input: { reply: "Nu vreau agenții", stage: "after_step1", attempted: closing },
    classification: "refusal", nextAction: "send_refusal_closing_and_dnc",
    attemptedBlocked: false, stateAfter: "refuz",
  },
  {
    id: "19-publicat-corect-3",
    historical: "acord după pasul 2 → publicat, corect",
    input: { reply: "Se poate, publicați", stage: "after_step2", attempted: generic },
    classification: "consent", nextAction: "publish_after_consent",
    attemptedBlocked: false, stateAfter: "publicat",
  },
  {
    id: "20-cerere-apel",
    historical: "a cerut apel → estimare + DA",
    input: {
      reply: "Sunați-mă, vă rog, să discutăm",
      stage: "after_step1", attempted: estimate, callRequested: true,
    },
    classification: "question", nextAction: "manual_handoff",
    attemptedBlocked: true, stateAfter: "preluare_manuala",
  },
  {
    id: "21-doar-salut",
    historical: "doar salut → estimare + DA",
    input: { reply: "Bună ziua!", stage: "after_step1", attempted: greetingEstimate },
    classification: "question", nextAction: "send_step2_approved",
    attemptedBlocked: true, stateAfter: "intrebare",
  },
  {
    id: "22-da-nu-e-acord",
    historical: "„DA” după pasul 1 → estimare + din nou „scrieți DA”",
    input: { reply: "DA", stage: "after_step1", attempted: consentAgain },
    classification: "confirm", nextAction: "send_step2_approved",
    attemptedBlocked: true, stateAfter: "pas2_trimis",
  },
  {
    id: "23-meniu-intake-1",
    historical: "confirmare → meniu intake 1/2/3",
    input: { reply: "Da, mai este valabil", stage: "after_step1", attempted: intakeMenu },
    classification: "confirm", nextAction: "send_step2_approved",
    attemptedBlocked: true, stateAfter: "pas2_trimis",
  },
  {
    id: "24-ok-multumesc-nu-e-acord",
    historical: "„Ok, mulțumesc!” salvat ca acord, publicat",
    input: { reply: "Ok, mulțumesc!", stage: "after_step1", attempted: intakeMenu },
    classification: "question", nextAction: "send_step2_approved",
    attemptedBlocked: true, stateAfter: "intrebare",
  },
  {
    id: "25-opriti-va",
    historical: "„Opriți-vă cu vrăjeala asta” → niciun răspuns, niciun DNC",
    input: {
      reply: "Opriti-va cu vrajala asta",
      stage: "after_step1", attempted: generic,
    },
    classification: "refusal", nextAction: "send_refusal_closing_and_dnc",
    attemptedBlocked: true, stateAfter: "refuz",
  },
  {
    id: "26-publicat-corect-4",
    historical: "acord după pasul 2 → publicat, corect",
    input: { reply: "DA, publicați", stage: "after_step2", attempted: generic },
    classification: "consent", nextAction: "publish_after_consent",
    attemptedBlocked: false, stateAfter: "publicat",
  },
  {
    id: "27-vandut-salut-estimare",
    historical: "„S-a vândut” → salut + estimare",
    input: { reply: "S-a vandut", stage: "after_step1", attempted: greetingEstimate },
    classification: "refusal", nextAction: "send_refusal_closing_and_dnc",
    attemptedBlocked: true, stateAfter: "refuz",
  },
  {
    id: "28-agentie-neinchisa",
    historical: "agenție, conversație neînchisă",
    input: { reply: "Da, mai este valabil", stage: "after_step1", attempted: estimate, agency: true },
    classification: "confirm", nextAction: "manual_review",
    attemptedBlocked: true, stateAfter: "preluare_manuala",
  },
];

describe("simulatorul celor 28 de cazuri auditate, fără trimitere", () => {
  it("sunt exact 28 de cazuri, cu id-uri unice", () => {
    expect(CASES).toHaveLength(28);
    expect(new Set(CASES.map((c) => c.id)).size).toBe(28);
  });

  for (const c of CASES) {
    it(`${c.id}: ${c.historical}`, () => {
      const r = simulateOwnerReply(c.input);
      expect(r.sendsNothing).toBe(true);
      expect(r.classification).toBe(c.classification);
      expect(r.nextAction).toBe(c.nextAction);
      expect(r.stateAfter).toBe(c.stateAfter);
      expect(r.attemptedDecision).not.toBeNull();
      expect(r.attemptedDecision?.allowed).toBe(!c.attemptedBlocked);
    });
  }

  it("cazul Artmix: zona corectată e extrasă și conflictul e semnalat", () => {
    const c = CASES.find((x) => x.id === "04-artmix-spitalului-judetean")!;
    const r = simulateOwnerReply(c.input);
    expect(r.correctedZone).toBe("spitalului județean");
    expect(r.zoneConflict).toBe(true);
    expect(r.attemptedDecision).toEqual({
      allowed: false,
      reason: "zone_correction_ignored:Centru",
    });
  });

  it("pasul 2 aprobat complet trece garda; fără butoane nu trece", () => {
    const ok = simulateOwnerReply({
      reply: "da, mai este valabil", stage: "after_step1", attempted: step2,
    });
    expect(ok.attemptedDecision).toEqual({ allowed: true });
    const incomplete = simulateOwnerReply({
      reply: "da, mai este valabil",
      stage: "after_step1",
      attempted: { kind: "owner_two_step2", text: step2.text, buttons: [] },
    });
    expect(incomplete.attemptedDecision).toEqual({
      allowed: false,
      reason: "two_step_step2_incomplete",
    });
  });

  it("refuzul cu confirmare în același mesaj oprește definitiv", () => {
    const r = simulateOwnerReply({
      reply: "Da, mai este valabil, dar nu doresc",
      stage: "after_step1",
      attempted: step2,
    });
    expect(r.classification).toBe("refusal");
    expect(r.nextAction).toBe("send_refusal_closing_and_dnc");
    expect(r.stateAfter).toBe("refuz");
  });

  it("numărul de cazuri corecte istoric rămâne 7, restul sunt blocate azi", () => {
    const blocked = CASES.filter((c) => c.attemptedBlocked).length;
    expect(blocked).toBe(21);
    expect(CASES.length - blocked).toBe(7);
  });
});
