// Politica pură a cozii WhatsApp (Adrian, 24 dec 2026): închiderea rutelor
// rămase care puteau ocoli fluxul în doi pași.
//
// Reguli, fără excepții noi:
//  1. Primul contact pleacă DOAR pe șablonul pasului 1
//     (`outreach_disponibilitate_v1`), prin contorul comun 10/zi,
//     luni–sâmbătă 09:00–19:00, o dată per proprietar.
//  2. Continuările își păstrează șablonul propriu; NICIODATĂ nu cad pe un
//     șablon intro. Șablon lipsă sau intro = rândul se anulează, cu motiv
//     în română — proprietarul nu primește de două ori prezentarea.
//  3. Sursă necunoscută = rând anulat, nu mesaj intro.
//  4. În fluxul în doi pași, înainte de pasul 2, follow-up-ul (24h/72h),
//     follow-up-ul Andrei după apel, reminderul de acord și cererea de
//     acord se anulează în worker: singura continuare aprobată după
//     răspunsul proprietarului este pasul 2 cu butoane.
//  5. Cererea de acord la rece (fără pasul 2 trimis) e blocată; după
//     pasul 2 e continuare legitimă, doar pe șablonul dedicat aprobat,
//     fără contorul de prim contact și fără blocajul „o dată per
//     proprietar”.
//  6. Follow-up-ul nu mai e exceptat de verificarea răspunsului: dacă
//     proprietarul răspunde după punerea în coadă, reminderul se anulează
//     (verificarea propriu-zisă rămâne în worker).
//
// Excepții neschimbate, în afara acestui PR: reluarea la 30 de zile
// (`owner_recontact`) și follow-up-ul după deschiderea estimării
// (`estimate_followup`) își păstrează politicile lor.
//
// Fișier pur (fără Deno/Supabase), folosit de worker și de teste.
import {
  PUBLISH_RECONFIRMATION_SOURCE,
  PUBLISH_RECONFIRMATION_TEMPLATE,
} from "./publishReconfirmation.ts";
import { isTakeoverTestTemplate } from "./ownerTakeoverTestPolicy.ts";

export const QUEUE_STEP1_TEMPLATE = "outreach_disponibilitate_v1";

/** Șablonul de reamintire aprobat: NU are nicio variabilă la Meta. */
export const QUEUE_FOLLOWUP_TEMPLATE = "andrei_followup_ro";

/**
 * Parametrii efectivi ai unui rând din coadă. `andrei_followup_ro` așteaptă
 * 0 parametri; rândurile vechi au moștenit parametrul mesajului inițial
 * (zona) și Meta le-a refuzat (25 dec 2026). Normalizarea la trimitere
 * repară și rândurile deja în coadă, indiferent cine le-a produs.
 */
export function queueTemplateParams(
  templateName: string | null | undefined,
  params: unknown,
): unknown[] {
  if (String(templateName ?? "").trim() === QUEUE_FOLLOWUP_TEMPLATE) return [];
  return Array.isArray(params) ? params : [];
}

/** Șabloanele dedicate de acord aprobate (vezi waPublishConsentTemplate). */
export const QUEUE_CONSENT_TEMPLATES = [
  "acord_publicare_proprietar_v5",
  "acord_publicare_proprietar_v3",
] as const;

export const QUEUE_FIRST_CONTACT_SOURCES = [
  "owner_outreach_auto",
  "scraper",
  "auto_import",
  "auto_score",
] as const;

export const QUEUE_CONTINUATION_SOURCES = [
  "followup",
  "followup2",
  "andrei_followup",
  "publish_consent_request",
  "publish_consent_reminder",
  PUBLISH_RECONFIRMATION_SOURCE,
] as const;

/** Excepții existente, cu politici proprii, neschimbate de acest PR. */
export const QUEUE_EXCEPTION_SOURCES = [
  "owner_recontact",
  "estimate_followup",
] as const;

/** Continuări anulate în fluxul în doi pași înainte de pasul 2. */
const TWO_STEP_BLOCKED_SOURCES = new Set<string>([
  "followup",
  "followup2",
  "andrei_followup",
  "publish_consent_request",
  "publish_consent_reminder",
  PUBLISH_RECONFIRMATION_SOURCE,
]);

const INTRO_RE = /intro/i;

export function isIntroTemplateName(name?: string | null): boolean {
  return INTRO_RE.test(String(name ?? ""));
}

export function isQueueConsentTemplate(name?: string | null): boolean {
  return (QUEUE_CONSENT_TEMPLATES as readonly string[]).includes(String(name ?? ""));
}

export type QueueSourceCategory =
  | "first_contact"
  | "continuation"
  | "exception"
  | "unknown";

export function queueSourceCategory(source: unknown): QueueSourceCategory {
  const s = String(source ?? "");
  if ((QUEUE_FIRST_CONTACT_SOURCES as readonly string[]).includes(s)) return "first_contact";
  if ((QUEUE_CONTINUATION_SOURCES as readonly string[]).includes(s)) return "continuation";
  if ((QUEUE_EXCEPTION_SOURCES as readonly string[]).includes(s)) return "exception";
  return "unknown";
}

/** Eticheta `auto_kind` pentru poarta comună și jurnalul de decizii. */
export function queueAutoKind(source: unknown): string {
  switch (String(source ?? "")) {
    case "followup": return "owner_followup";
    case "followup2": return "owner_followup2";
    case "andrei_followup": return "andrei_followup";
    case "publish_consent_request": return "publish_consent_request";
    case "publish_consent_reminder": return "publish_consent_reminder";
    case PUBLISH_RECONFIRMATION_SOURCE: return PUBLISH_RECONFIRMATION_SOURCE;
    case "owner_recontact": return "owner_recontact";
    case "estimate_followup": return "estimate_followup";
    default: return "owner_two_step1";
  }
}

export interface QueueTwoStepState {
  inTwoStepFlow: boolean;
  step2Sent: boolean;
}

export type QueueGuardDecision =
  | {
      action: "allow";
      category: Exclude<QueueSourceCategory, "unknown">;
      isFirstContact: boolean;
      autoKind: string;
      /** true doar pentru cererea de acord după pasul 2: răspunsul
       * proprietarului e chiar condiția trimiterii, nu motiv de anulare. */
      replyCheckExempt: boolean;
      /** true = nici conversația închisă/dezabonată nu blochează (doar
       * cererea de acord după pasul 2, comportamentul existent). La
       * reconfirmare răspunsul anterior e acordul însuși, dar STOP-ul
       * rămâne blocant. */
      stoppedCheckExempt: boolean;
      /** Continuările nu sunt prim contact: dedup-ul „o dată per
       * proprietar” nu li se aplică (rezervarea per număr rămâne). */
      dedupExempt: boolean;
    }
  | {
      action: "cancel";
      category: QueueSourceCategory;
      status: string;
      /** Motivul anulării, în română, scris pe rând (`last_error`). */
      reasonRo: string;
      autoKind: string;
    };

/**
 * Decizia pentru un rând din coadă, ÎNAINTE de revendicarea contorului
 * comun și de rezervarea numărului. `templateName` e șablonul efectiv
 * ales pentru trimitere (pasul 1 la prim contact, șablonul dedicat de
 * acord la cerere/reminder, șablonul propriu al rândului la celelalte
 * continuări) — politica nu alege alt șablon, doar permite sau anulează.
 */
export function queueGuardDecision(input: {
  source: unknown;
  templateName?: string | null;
  twoStep: QueueTwoStepState;
}): QueueGuardDecision {
  const source = String(input.source ?? "");
  const category = queueSourceCategory(source);
  const autoKind = queueAutoKind(source);
  const template = String(input.templateName ?? "").trim();
  const cancel = (status: string, reasonRo: string): QueueGuardDecision => ({
    action: "cancel", category, status, reasonRo, autoKind,
  });

  if (category === "unknown") {
    return cancel(
      "blocked_unknown_source",
      `anulat: sursă necunoscută în coadă (${source || "lipsă"}) — nu se trimite mesaj intro`,
    );
  }

  if (category === "first_contact") {
    if (template !== QUEUE_STEP1_TEMPLATE && !isTakeoverTestTemplate(template)) {
      return cancel(
        "blocked_first_contact_template",
        "anulat: primul contact pleacă doar pe șablonul pasului 1 aprobat",
      );
    }
    return {
      action: "allow", category, isFirstContact: true, autoKind,
      replyCheckExempt: false, stoppedCheckExempt: false, dedupExempt: false,
    };
  }

  // Continuări și excepții: șablon propriu, niciodată intro, niciodată lipsă.
  if (!template) {
    return cancel(
      "blocked_missing_template",
      "anulat: continuarea nu are șablon propriu — nu se trimite mesaj intro",
    );
  }
  if (isIntroTemplateName(template)) {
    return cancel(
      "blocked_intro_template",
      "anulat: continuarea ar pleca pe șablon intro — proprietarul nu primește de două ori prezentarea",
    );
  }

  if (category === "exception") {
    // Politicile lor (30 de zile / deschidere estimare) rămân neschimbate;
    // poarta comună din wa-andrei-send decide mai departe.
    return {
      action: "allow", category, isFirstContact: false, autoKind,
      replyCheckExempt: false, stoppedCheckExempt: false, dedupExempt: source === "estimate_followup",
    };
  }

  // Cererea de acord: la rece e blocată; după pasul 2, doar pe șablonul
  // dedicat aprobat, fără contor de prim contact.
  if (source === "publish_consent_request") {
    if (!input.twoStep.step2Sent) {
      return cancel(
        "blocked_two_step_first_contact",
        "anulat: cererea de acord nu pleacă înainte de pasul 2 aprobat",
      );
    }
    if (!isQueueConsentTemplate(template)) {
      return cancel(
        "blocked_consent_template_not_approved",
        "anulat: șablonul dedicat de acord nu e aprobat — nu se trimite mesaj intro",
      );
    }
    return {
      action: "allow", category, isFirstContact: false, autoKind,
      replyCheckExempt: true, stoppedCheckExempt: true, dedupExempt: true,
    };
  }

  if (source === "publish_consent_reminder" && !isQueueConsentTemplate(template)) {
    return cancel(
      "blocked_consent_template_not_approved",
      "anulat: reminderul de acord nu are șablon dedicat aprobat — nu se trimite mesaj intro",
    );
  }

  // Reconfirmarea publicării: doar pe șablonul aprobat exact, niciodată
  // înlocuit cu șablonul de acord sau cu intro. Acordul, numărul din
  // acord, anunțul ascuns, agenția/DNC și trimiterea unică se verifică
  // în worker (publishReconfirmation.ts) înainte de rezervare.
  if (source === PUBLISH_RECONFIRMATION_SOURCE) {
    if (template !== PUBLISH_RECONFIRMATION_TEMPLATE) {
      return cancel(
        "blocked_reconfirmation_template",
        "anulat: reconfirmarea pleacă doar pe șablonul aprobat de reconfirmare",
      );
    }
    if (input.twoStep.inTwoStepFlow && !input.twoStep.step2Sent) {
      return cancel(
        "blocked_two_step_step2_only",
        "anulat: în fluxul în doi pași, înainte de pasul 2, nu pleacă reconfirmare",
      );
    }
    return {
      action: "allow", category, isFirstContact: false, autoKind,
      // Răspunsul anterior e acordul reconfirmat, nu motiv de anulare;
      // conversația închisă/dezabonată rămâne blocantă. Dedup-ul generic
      // de prim contact nu se aplică: unicitatea reconfirmării se
      // verifică dedicat, o singură dată per proprietar, vreodată.
      replyCheckExempt: true, stoppedCheckExempt: false, dedupExempt: true,
    };
  }

  // În fluxul în doi pași, înainte de pasul 2, nicio continuare automată:
  // după răspunsul proprietarului pleacă doar pasul 2 aprobat cu butoane.
  if (
    input.twoStep.inTwoStepFlow && !input.twoStep.step2Sent &&
    TWO_STEP_BLOCKED_SOURCES.has(source)
  ) {
    return cancel(
      "blocked_two_step_step2_only",
      "anulat: în fluxul în doi pași, înainte de pasul 2, nu pleacă follow-up sau reminder",
    );
  }

  return {
    action: "allow", category, isFirstContact: false, autoKind,
    // Follow-up-ul nu mai e exceptat: răspunsul proprietarului după
    // punerea în coadă anulează reminderul (verificat în worker).
    replyCheckExempt: false, stoppedCheckExempt: false, dedupExempt: true,
  };
}

/**
 * Cererea de acord din afara cozii (`wa-request-publish-consent`):
 * fără pasul 2 trimis e prim contact la rece și se blochează înainte de
 * orice scriere; după pasul 2 e continuare legitimă.
 */
export function publishConsentRequestDecision(
  twoStep: QueueTwoStepState,
): { allowed: true } | { allowed: false; status: "blocked_two_step_first_contact" } {
  return twoStep.step2Sent
    ? { allowed: true }
    : { allowed: false, status: "blocked_two_step_first_contact" };
}
