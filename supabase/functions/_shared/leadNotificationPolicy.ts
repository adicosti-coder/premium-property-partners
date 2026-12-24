// Starea conversației în doi pași pe lead-ul creat din răspunsul proprietarului.
// Notificarea „Lead nou” și reminderul de necontactat citesc aceeași stare:
// când pasul 2 pleacă automat sau proprietarul refuză, lead-ul NU mai e
// „Nou / Necontactat” și nimeni nu trebuie să-l contacteze manual.
export interface OwnerTwoStepLeadState {
  first_reply: "confirm" | "refusal";
  step2_queued: boolean;
  refusal: boolean;
  at: string;
}

/** Starea de stampilat pe lead, din răspunsul automat care pleacă în aceeași cerere. */
export function ownerTwoStepLeadState(
  quickKind: string | null | undefined,
  at: string,
): OwnerTwoStepLeadState | null {
  if (quickKind === "owner_two_step2") {
    return { first_reply: "confirm", step2_queued: true, refusal: false, at };
  }
  if (quickKind === "owner_two_step_optout") {
    return { first_reply: "refusal", step2_queued: false, refusal: true, at };
  }
  return null;
}

export interface LeadNotificationState {
  /** Automatizarea a preluat conversația — fără cerere de contactare manuală. */
  handled: boolean;
  heading: string;
  subline: string;
  subjectPrefix: string;
  crmStatus: "nou_necontactat" | "contactat" | "pierdut";
  crmStatusLabel: string;
}

const STANDARD: LeadNotificationState = {
  handled: false,
  heading: "Lead nou — Nou / Necontactat",
  subline: "Contactează-l în primele 5 minute pentru rata maximă de conversie.",
  subjectPrefix: "Lead nou: ",
  crmStatus: "nou_necontactat",
  crmStatusLabel: "Nou / Necontactat",
};

/** Starea reală a lead-ului, din `simulation_data.owner_two_step` (dacă există). */
export function leadNotificationState(
  simulationData: Record<string, unknown> | null | undefined,
): LeadNotificationState {
  const twoStep = (simulationData?.owner_two_step ?? null) as
    | Partial<OwnerTwoStepLeadState>
    | null;
  if (twoStep?.refusal === true) {
    return {
      handled: true,
      heading: "Proprietar a refuzat — oprit definitiv",
      subline: "Nu îl contacta: refuz înregistrat, do-not-contact, închiderea politicoasă a plecat automat.",
      subjectPrefix: "Proprietar a refuzat: ",
      crmStatus: "pierdut",
      crmStatusLabel: "Pierdut — refuz proprietar",
    };
  }
  if (twoStep?.step2_queued === true) {
    return {
      handled: true,
      heading: "Proprietar a confirmat — pasul 2 pleacă automat",
      subline: "Nu trebuie contactat acum: așteptăm răspunsul la butoane (DA, publicați / Am o întrebare / Nu doresc).",
      subjectPrefix: "Proprietar a confirmat, pasul 2 trimis: ",
      crmStatus: "contactat",
      crmStatusLabel: "Contactat — pasul 2 trimis automat",
    };
  }
  return STANDARD;
}

/** Reminderul de necontactat nu are ce căuta la o conversație preluată automat. */
export function isLeadHandledByAutomation(
  simulationData: Record<string, unknown> | null | undefined,
): boolean {
  return leadNotificationState(simulationData).handled;
}

/**
 * Reminderul de necontactat e fals dacă un mesaj outbound a plecat după
 * răspunsul proprietarului (lead-ul se creează la primirea răspunsului, iar
 * răspunsul automat pleacă secunde mai târziu — cazul Artmix Studio,
 * 24 dec 2026). Outbound-ul de dinainte (șablonul de prim contact) nu contează.
 */
export function hasOutboundAfterLeadCreated(
  outboundTimes: readonly (string | null | undefined)[],
  leadCreatedAt: string | null | undefined,
): boolean {
  const created = Date.parse(String(leadCreatedAt ?? ""));
  if (!Number.isFinite(created)) return false;
  return outboundTimes.some((at) => {
    const sent = Date.parse(String(at ?? ""));
    return Number.isFinite(sent) && sent >= created;
  });
}
