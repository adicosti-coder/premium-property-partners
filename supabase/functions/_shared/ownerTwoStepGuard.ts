// Garda deterministă a abordării în 2 pași (Adrian, 24 dec 2026).
//
// Problema repetată: după confirmarea disponibilității de către proprietar
// pleca varianta greșită — evaluare de chirie/vânzare + vizionare
// (`owner_collab_yes`), link de estimare + „DA” în text
// (`publish_consent_request`), salut cu estimare (`friendly_greeting`) sau
// text liber de la LLM (`ai_reply`) — în loc de pasul 2 aprobat de preluare
// gratuită, cu butoanele „DA, publicați / Am o întrebare / Nu doresc”.
// Cazuri: Bran Adrian (24 dec, 09:01, estimare fără butoane) și Artmix
// Studio (24 dec, 15:33, evaluare de chirie fără butoane). PR #170 a reparat
// clasificarea frazei, dar nu a închis rutele: orice rută care nu trecea
// prin clasificarea corectă putea trimite în continuare varianta greșită.
//
// Regula, fără excepții pentru mesajele AUTOMATE: cât timp proprietarul e în
// fluxul în doi pași și pasul 2 nu a plecat încă, singurele mesaje automate
// posibile sunt:
//   1. pasul 1 însuși (șablonul `outreach_disponibilitate_v1`, primul contact);
//   2. pasul 2 aprobat, cu textul aprobat ȘI butoanele aprobate;
//   3. închiderea de refuz (`owner_two_step_optout` / `quick_no` / `quick_stop`).
// Orice altceva — evaluare, vizionare, estimare, obiecții, salut, cerere de
// acord, reminder, follow-up, recontactare, text LLM — este blocat la poarta
// unică de trimitere (`waAutoSendGuard.checkAutoSend`, folosit de
// `wa-andrei-send`, `wa-andrei-reply`, `make-agent-bridge` și
// `wa-reengage-abandoned`), indiferent de ruta care a produs mesajul.
// Mesajele manuale ale unui om autentificat ca Admin, verificat server-side
// (`waExitGuard.isVerifiedAdminManual`), nu trec prin gardă: Adrian rămâne
// stăpân pe conversația lui. Flagul `manual: true` din cerere, singur, nu
// mai e dovadă de om și nu sare garda (24 dec 2026).
import {
  TWO_STEP_BUTTONS,
  WA_OWNER_TWO_STEP_TEMPLATE,
} from "./waOwnerOutreachTemplate.ts";
import { isApprovedRefusalClosing } from "./waExitGuard.ts";

/** Starea proprietarului în fluxul în doi pași, din dovezile din bază. */
export interface TwoStepFlowState {
  /** Pasul 1 a fost trimis acestui număr (consimțământ, coadă sau mesaj). */
  inTwoStepFlow: boolean;
  /** Pasul 2 aprobat a plecat deja (`owner_two_step2` în wa_messages). */
  step2Sent: boolean;
}

export interface TwoStepOutbound {
  kind?: string | null;
  template?: string | null;
  text?: string | null;
  buttons?: readonly { id?: string; title?: string }[] | null;
  /** Om autentificat ca Admin, verificat server-side — exceptat de la gardă. */
  manual?: boolean;
}

export type TwoStepDecision =
  | { allowed: true }
  | { allowed: false; reason: string };

// Închiderea de refuz trece doar cu textul exact aprobat
// (`waExitGuard.APPROVED_REFUSAL_CLOSINGS`), nu doar cu eticheta.

/** Marcajele textului aprobat al pasului 2 (preluare gratuită, 25+ ani). */
const STEP2_TEXT_MARKERS = [
  "preluăm gratuit",
  "peste 25 de ani",
  "realtrust.ro",
  "Retragerea se face oricând",
];

/**
 * true doar pentru pasul 2 aprobat complet: kind-ul corect, butoanele exacte
 * și textul aprobat. Un „pas 2” fără butoane sau cu alt text (estimare,
 * evaluare) nu trece — exact greșeala din cazurile Bran/Artmix.
 */
export function isApprovedStep2Message(out: TwoStepOutbound): boolean {
  if (out.kind !== "owner_two_step2") return false;
  const titles = (out.buttons ?? []).map((b) => String(b?.title ?? ""));
  const expected = TWO_STEP_BUTTONS.map((b) => b.title);
  if (titles.length !== expected.length || titles.some((t, i) => t !== expected[i])) {
    return false;
  }
  const text = String(out.text ?? "");
  return STEP2_TEXT_MARKERS.every((m) => text.includes(m));
}

/**
 * Decizia deterministă pentru un mesaj automat către un proprietar.
 * În afara fluxului sau după pasul 2, garda nu se aplică (rămân celelalte
 * reguli anti-spam/DNC). În flux, înainte de pasul 2, doar pasul 1, pasul 2
 * aprobat și închiderea de refuz pot pleca automat.
 */
export function twoStepOutboundDecision(
  state: TwoStepFlowState,
  out: TwoStepOutbound,
): TwoStepDecision {
  if (out.manual === true) return { allowed: true };
  if (!state.inTwoStepFlow || state.step2Sent) return { allowed: true };

  // Pasul 1 însuși (primul contact) poate pleca.
  if (out.template === WA_OWNER_TWO_STEP_TEMPLATE) return { allowed: true };

  // Închiderea politicoasă la refuz, cu textul exact aprobat, poate pleca
  // oricând (o singură dată — poarta comună verifică duplicatul).
  if (isApprovedRefusalClosing(out.kind, out.text)) return { allowed: true };

  // Pasul 2 aprobat, complet (text + butoane), este singurul mesaj de
  // continuare posibil după răspunsul proprietarului.
  if (isApprovedStep2Message(out)) return { allowed: true };
  if (out.kind === "owner_two_step2") {
    return { allowed: false, reason: "two_step_step2_incomplete" };
  }

  return {
    allowed: false,
    reason: `two_step_step2_only:${out.kind || out.template || "unknown"}`,
  };
}
