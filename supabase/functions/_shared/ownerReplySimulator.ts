// Simulator fără trimitere pentru răspunsurile proprietarilor (Adrian,
// 24 dec 2026): cele 28 de conversații auditate (7 tratate corect,
// 21 greșite/incomplete) devin cazuri de regresie rulate pe fiecare PR.
//
// Simulatorul NU trimite nimic, nu scrie în bază și nu apelează rețeaua:
// primește răspunsul proprietarului + varianta automată încercată istoric
// și întoarce decizia de azi, calculată cu aceleași funcții pure ca
// producția (clasificare doi pași, garda doi pași, mașina de stări,
// zona corectată). Dacă o rută viitoare ar lăsa din nou varianta greșită
// să plece, testul cazului respectiv pică înainte de merge.
import {
  classifyTwoStepFirstReply,
  classifyTwoStepSecondReply,
  twoStepSecondMessage,
  TWO_STEP_BUTTONS,
  TWO_STEP_OPT_OUT_CLOSING,
  type TwoStepReplyKind,
} from "./waOwnerOutreachTemplate.ts";
import { isClearRefusal } from "./waAutoReply.ts";
import {
  twoStepOutboundDecision,
  type TwoStepOutbound,
} from "./ownerTwoStepGuard.ts";
import {
  deriveOwnerState,
  extractOwnerZoneCorrection,
  ownerZoneConflict,
  type OwnerFlowState,
} from "./ownerStateMachine.ts";

export type SimulatorStage = "after_step1" | "after_step2";

export type SimulatorNextAction =
  | "send_step2_approved"
  | "send_refusal_closing_and_dnc"
  | "publish_after_consent"
  | "manual_handoff"
  | "manual_review"
  | "stop_no_send";

export interface OwnerReplySimulationInput {
  /** Răspunsul proprietarului (text reprezentativ, fără date personale). */
  reply: string;
  /** Etapa fluxului când a răspuns proprietarul. */
  stage: SimulatorStage;
  /** Varianta automată încercată istoric (sau propusă azi), dacă există. */
  attempted?: TwoStepOutbound | null;
  /** Număr intern / deja do-not-contact: nimic automat nu pleacă. */
  doNotContact?: boolean;
  /** Agenție confirmată/declarată: exclusă din flux, verificare manuală. */
  agency?: boolean;
  /** Proprietarul a cerut explicit un apel: predare la om, nu estimare. */
  callRequested?: boolean;
}

export interface OwnerReplySimulation {
  classification: TwoStepReplyKind;
  nextAction: SimulatorNextAction;
  /** Decizia gărdei pentru varianta încercată; null dacă nu s-a încercat nimic. */
  attemptedDecision: { allowed: boolean; reason?: string } | null;
  /** Starea unică rezultată, derivată cu mașina de stări. */
  stateAfter: OwnerFlowState;
  /** Zona corectată de proprietar în răspuns, dacă există. */
  correctedZone: string | null;
  /** Varianta încercată repetă zona greșită fără zona corectată. */
  zoneConflict: boolean;
  /** Simulatorul nu trimite niciodată; câmpul o face explicit în jurnal/test. */
  sendsNothing: true;
}

/** Mesajul aprobat al pasului 2, cum îl verifică garda (text + butoane). */
export function approvedStep2Outbound(previewUrl: string): TwoStepOutbound {
  return {
    kind: "owner_two_step2",
    text: twoStepSecondMessage(previewUrl),
    buttons: TWO_STEP_BUTTONS.map((b) => ({ id: b.id, title: b.title })),
  };
}

/** Închiderea aprobată de refuz, cum o verifică garda (etichetă + text exact). */
export function approvedRefusalClosingOutbound(): TwoStepOutbound {
  return { kind: "owner_two_step_optout", text: TWO_STEP_OPT_OUT_CLOSING };
}

export function simulateOwnerReply(
  input: OwnerReplySimulationInput,
): OwnerReplySimulation {
  const reply = String(input.reply ?? "");
  const step2Sent = input.stage === "after_step2";

  // Clasificarea de azi: refuzul clar (oriunde în mesaj) bate confirmarea;
  // după pasul 1, „DA” e confirmare de disponibilitate, nu acord; acordul
  // contează doar după pasul 2. „Ok” singur nu e acord în nicio etapă
  // înainte de pasul 2.
  let classification: TwoStepReplyKind = step2Sent
    ? classifyTwoStepSecondReply(reply)
    : classifyTwoStepFirstReply(reply);
  if (classification !== "refusal" && isClearRefusal(reply)) {
    classification = "refusal";
  }

  const correctedZone = extractOwnerZoneCorrection(reply);
  const conflict = ownerZoneConflict(input.attempted?.text, correctedZone);

  let nextAction: SimulatorNextAction;
  if (input.doNotContact) {
    nextAction = "stop_no_send";
  } else if (input.agency) {
    nextAction = "manual_review";
  } else if (classification === "refusal") {
    nextAction = "send_refusal_closing_and_dnc";
  } else if (step2Sent && classification === "consent") {
    nextAction = "publish_after_consent";
  } else if (input.callRequested) {
    nextAction = "manual_handoff";
  } else {
    // Confirmare, întrebare sau salut după pasul 1: singura continuare
    // automată aprobată este pasul 2 complet, cu butoane.
    nextAction = "send_step2_approved";
  }

  let attemptedDecision: OwnerReplySimulation["attemptedDecision"] = null;
  if (input.attempted) {
    if (input.doNotContact || input.agency) {
      attemptedDecision = {
        allowed: false,
        reason: input.doNotContact ? "dnc" : "agency_excluded",
      };
    } else if (conflict.conflict) {
      attemptedDecision = {
        allowed: false,
        reason: `zone_correction_ignored:${conflict.mentionedZone}`,
      };
    } else {
      attemptedDecision = twoStepOutboundDecision(
        { inTwoStepFlow: true, step2Sent },
        input.attempted,
      );
    }
  }

  const stateAfter = deriveOwnerState({
    step1Sent: true,
    step2Sent: step2Sent || nextAction === "send_step2_approved",
    lastReplyKind: classification,
    doNotContact: !!input.doNotContact || classification === "refusal",
    manualHandoff: nextAction === "manual_handoff" ||
      nextAction === "manual_review",
    published: nextAction === "publish_after_consent",
  });

  return {
    classification,
    nextAction,
    attemptedDecision,
    stateAfter,
    correctedZone,
    zoneConflict: conflict.conflict,
    sendsNothing: true,
  };
}
