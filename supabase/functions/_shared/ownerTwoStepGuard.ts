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
import {
  TAKEOVER_TEST_STEP2_BUTTONS, isTakeoverTestTemplate, takeoverTestTextClean,
} from "./ownerTakeoverTestPolicy.ts";

/** Starea proprietarului în fluxul în doi pași, din dovezile din bază. */
export interface TwoStepFlowState {
  /** Pasul 1 a fost trimis acestui număr (consimțământ, coadă sau mesaj). */
  inTwoStepFlow: boolean;
  /** Pasul 2 aprobat a plecat deja (`owner_two_step2` în wa_messages). */
  step2Sent: boolean;
  /** Anunțul conversației: rândul pasului 1 (coadă/consimțământ), nu cel
   * mai nou anunț de pe număr (Laurentiu, 26 dec 2026). */
  prospectListingId?: string | null;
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
  const text = String(out.text ?? "");
  const expected = TWO_STEP_BUTTONS.map((b) => b.title);
  if (titles.length === expected.length && titles.every((t, i) => t === expected[i])) {
    return STEP2_TEXT_MARKERS.every((m) => text.includes(m));
  }
  // Pasul 2 curat al testului 14 zile: previzualizare + publicare, fără
  // hotelier/randament (deciziile lui Adrian, 29 dec 2026 seara).
  const testTitles = TAKEOVER_TEST_STEP2_BUTTONS.map((b) => b.title);
  if (titles.length === testTitles.length && titles.every((t, i) => t === testTitles[i])) {
    return text.includes("publicăm gratuit pe realtrust.ro")
      && text.includes("filtrăm cererile")
      && /realtrust\.ro\/(e\/|analiza-anunt)/.test(text)
      && takeoverTestTextClean(text);
  }
  return false;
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
  if (out.template === WA_OWNER_TWO_STEP_TEMPLATE || isTakeoverTestTemplate(out.template)) return { allowed: true };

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

// ── Previzualizarea pasului 2 = anunțul conversației (Laurentiu, 26 dec 2026) ──
//
// Proprietarul avea două anunțuri pe același număr: garsonieră de vânzare
// în Steaua (anunțul pasului 1) și închiriere în Unirii (mai nouă).
// Pasul 2 a luat `short_code` de la cel mai nou anunț de pe număr, deci
// linkul ducea spre alt anunț. Regula: previzualizarea se ia NUMAI din
// anunțul legat de conversație (rândul pasului 1 din coadă/consimțământ),
// niciodată „cel mai nou anunț de pe număr”; dacă codul din link nu e
// codul acelui anunț, trimiterea se blochează la poarta comună.

/** Eticheta corecției aprobate de Adrian (text exact aprobat în chat). */
export const OWNER_CORRECTION_KIND = "owner_correction_approved";

/** Eticheta mesajului cu text exact aprobat de Adrian în chat (27 dec 2026,
 * Valentina Petrica: continuarea aprobată a fost blocată de ritm). */
export const OWNER_APPROVED_MESSAGE_KIND = "owner_message_approved";

/**
 * Mesajul aprobat de Adrian: text liber exact, fără butoane/șablon.
 * Eticheta singură nu trece — textul trebuie să existe; unicitatea
 * (același text o singură dată) o verifică poarta comună. Exceptat DOAR
 * de la limita de ritm: DNC, refuzul, zona corectată, garda doi pași și
 * intro-ul deja trimis rămân blocante.
 */
export function isApprovedOwnerMessage(out: TwoStepOutbound): boolean {
  if (out.kind !== OWNER_APPROVED_MESSAGE_KIND) return false;
  if ((out.buttons ?? []).length > 0) return false;
  const text = String(out.text ?? "").trim();
  return text.length > 0 && text.length <= 1500;
}

/** Codurile de previzualizare `realtrust.ro/e/<cod>` dintr-un text. */
export function previewCodesInText(text: string | null | undefined): string[] {
  const codes: string[] = [];
  for (const m of String(text ?? "").matchAll(/realtrust\.ro\/e\/([a-z0-9]{7,8})\b/gi)) {
    codes.push(m[1].toLowerCase());
  }
  return codes;
}

/**
 * Decizia de previzualizare pentru pasul 2 / corecție: linkul trebuie să
 * fie exact codul anunțului conversației. Fără anunț dovedit sau cu alt
 * cod (alt anunț al aceluiași număr) → blocat, cu motiv distinct în jurnal.
 * Anunț fără cod scurt: linkul de rezervă `/analiza-anunt` e acceptat doar
 * fără niciun cod `/e/` în text (un cod ar fi al altui anunț).
 */
export function step2PreviewDecision(input: {
  text?: string | null;
  /** Codul scurt al anunțului conversației; null = anunț fără cod. */
  listingShortCode?: string | null;
  /** false = anunțul conversației nu a putut fi dovedit deloc. */
  listingProven: boolean;
}): TwoStepDecision {
  if (!input.listingProven) {
    return { allowed: false, reason: "step2_preview_unverified" };
  }
  const codes = previewCodesInText(input.text);
  const expected = String(input.listingShortCode ?? "").trim().toLowerCase();
  if (expected) {
    if (codes.length === 1 && codes[0] === expected) return { allowed: true };
    return { allowed: false, reason: "step2_preview_mismatch" };
  }
  if (codes.length > 0) return { allowed: false, reason: "step2_preview_mismatch" };
  return { allowed: true };
}

/**
 * Corecția aprobată de Adrian: clasă deterministă, ca închiderea de refuz.
 * Eticheta singură nu trece — trebuie forma de corecție-continuare
 * („Revin cu o corecție…”, nu repetarea pitch-ului), linkul corect al
 * anunțului conversației (unicul cod din text) și butoanele exacte ale
 * pasului 2, ca răspunsul să se lege de anunțul corect. Doar această clasă
 * e exceptată de la limita de ritm (un singur mesaj automat per inbound):
 * corecția repară o greșeală a noastră, aprobată exact de Adrian, și nu
 * poate deveni rută de spam — poarta comună o lasă o singură dată, după
 * pasul 2, iar DNC/refuzul rămân blocante.
 */
export function isApprovedCorrectionMessage(
  out: TwoStepOutbound,
  listingShortCode?: string | null,
): boolean {
  if (out.kind !== OWNER_CORRECTION_KIND) return false;
  const titles = (out.buttons ?? []).map((b) => String(b?.title ?? ""));
  const expectedTitles = TWO_STEP_BUTTONS.map((b) => b.title);
  if (titles.length !== expectedTitles.length
    || titles.some((t, i) => t !== expectedTitles[i])) return false;
  const text = String(out.text ?? "").trim();
  if (!/^Revin cu o corecție\b/.test(text)) return false;
  return step2PreviewDecision({
    text, listingShortCode, listingProven: true,
  }).allowed;
}
