// Închiderea ieșirilor WhatsApp care ocoleau garda (Adrian, 24 dec 2026).
//
// Inventarul rutelor a găsit ieșiri directe fără poarta comună
// (`waAutoSendGuard.checkAutoSend`): bridge-ul Make (`agent_reply` doar cu
// DNC, `relay_lead` fără DNC/gardă, `client_inbound` duplicat al webhook-ului
// Meta fără clasificarea doi pași), flagul `manual: true` din cerere care
// sărea toată garda fără dovadă de om, închiderea de refuz doi pași care nu
// pleca niciodată (DNC scris înainte de trimitere, eticheta
// `owner_two_step_optout` nerecunoscută ca excepție) și contorul comun de
// prim contact care nu verifica luni–sâmbătă. Funcțiile pure de aici sunt
// regula unică, testată; funcțiile server le aplică la fiecare ieșire.
import {
  OWNER_LISTING_CLOSED_ACK,
  TWO_STEP_OPT_OUT_CLOSING,
} from "./waOwnerOutreachTemplate.ts";

/**
 * Textele exacte aprobate ale închiderilor de refuz/retragere. Excepția de
 * la DNC există DOAR pentru aceste perechi (etichetă + text exact), o
 * singură dată — eticheta singură, cu alt text, nu mai deschide poarta.
 * `quick_no`/`quick_stop` și `publish_revoke` reproduc textele din
 * `waAutoReply.ts` (testul de gardă verifică egalitatea cu `PUBLISH_REVOKE_ACK`).
 */
export const APPROVED_REFUSAL_CLOSINGS: Readonly<Record<string, string>> = {
  owner_two_step_optout: TWO_STEP_OPT_OUT_CLOSING,
  quick_no: "Am înțeles. Nu vă mai contactăm. O zi frumoasă!",
  quick_stop: "Am înțeles. Nu vă mai contactăm. O zi frumoasă!",
  publish_revoke: "Anunțul dumneavoastră a fost eliminat definitiv de pe realtrust.ro.",
  owner_listing_closed: OWNER_LISTING_CLOSED_ACK,
};

/**
 * Confirmarea retragerii când anunțul nu era publicat: nu spunem „eliminat”
 * despre ceva ce nu a fost pe site. Definiția unică — webhook-ul o folosește
 * ca atare, nu o rescrie inline.
 */
export const QUICK_NO_ACK =
  "Am înțeles. Nu vă mai deranjăm. Dacă vă pot ajuta altădată, îmi scrieți aici. O zi frumoasă!";
export const QUICK_STOP_ACK =
  "Am înțeles. Nu vă mai trimitem mesaje. Dacă aveți nevoie de noi, ne puteți scrie oricând aici.";
export const PUBLISH_REVOKE_NOT_PUBLISHED_ACK =
  "Am înțeles. Nu vă mai deranjăm și nu vă publicăm anunțul. O zi frumoasă!";

/**
 * Toate textele exacte aprobate per etichetă. Retragerea are trei căi cu
 * aceeași etichetă de refuz (RETRAG / „Nu” simplu / STOP) și două stări ale
 * anunțului (eliminat de pe site / nepublicat): fiecare pereche etichetă +
 * text produsă de webhook trebuie să fie aici, altfel excepția de la DNC
 * nu se deschide și proprietarul nu primește confirmarea (alerta Lovable
 * 26 dec 2026). Testul de gardă verifică egalitatea cu `PUBLISH_REVOKE_ACK`.
 */
export const APPROVED_REFUSAL_CLOSING_TEXTS: Readonly<Record<string, readonly string[]>> = {
  owner_two_step_optout: [TWO_STEP_OPT_OUT_CLOSING],
  quick_no: [
    APPROVED_REFUSAL_CLOSINGS.quick_no,
    QUICK_NO_ACK,
    APPROVED_REFUSAL_CLOSINGS.publish_revoke,
    PUBLISH_REVOKE_NOT_PUBLISHED_ACK,
  ],
  quick_stop: [
    APPROVED_REFUSAL_CLOSINGS.quick_stop,
    QUICK_STOP_ACK,
    APPROVED_REFUSAL_CLOSINGS.publish_revoke,
    PUBLISH_REVOKE_NOT_PUBLISHED_ACK,
  ],
  publish_revoke: [
    APPROVED_REFUSAL_CLOSINGS.publish_revoke,
    PUBLISH_REVOKE_NOT_PUBLISHED_ACK,
  ],
  owner_listing_closed: [OWNER_LISTING_CLOSED_ACK],
};

export function isRefusalClosingKind(kind?: string | null): boolean {
  return !!kind && kind in APPROVED_REFUSAL_CLOSINGS;
}

/** true doar pentru închiderea de refuz aprobată, cu textul exact aprobat. */
export function isApprovedRefusalClosing(
  kind?: string | null,
  text?: string | null,
): boolean {
  if (!kind) return false;
  const approved = APPROVED_REFUSAL_CLOSING_TEXTS[kind];
  return !!approved && approved.includes(String(text ?? "").trim());
}

/**
 * Manual adevărat = om autentificat ca Admin, verificat server-side.
 * Flagul `manual: true` din cerere, singur, nu mai sare garda/DNC: apelurile
 * interne (secret intern / service role, userId zero sau lipsă) rămân
 * automate chiar dacă trimit flagul. Un Admin uman autentificat rămâne
 * stăpân pe conversația lui, cu sau fără flag.
 */
export function isVerifiedAdminManual(opts: {
  manualFlag?: boolean;
  adminUserId?: string | null;
}): boolean {
  const uid = String(opts.adminUserId ?? "").trim();
  return !!uid && uid !== "00000000-0000-0000-0000-000000000000";
}

export type MakeBridgeDisposition = "disabled" | "guarded" | "unchanged";

/**
 * Politica bridge-ului Make: `client_inbound` e dezactivat (webhook-ul Meta
 * e sursa unică a mesajelor primite; duplicatul prin Make răspundea fără
 * clasificarea doi pași), iar ieșirile către prospect trec prin poarta
 * comună înainte de orice trimitere sau relay către Make.
 */
export function makeBridgeDisposition(action: string): MakeBridgeDisposition {
  if (action === "client_inbound") return "disabled";
  if (
    action === "agent_reply" || action === "property_offer" ||
    action === "relay_lead" || action === "offer_followup"
  ) return "guarded";
  return "unchanged";
}

export type FirstContactWindowDecision =
  | { allowed: true }
  | { allowed: false; reason: "outside_sunday" | "outside_window" };

/**
 * Fereastra primului contact (regula lui Adrian): luni–sâmbătă,
 * 09:00–19:00 Europe/Bucharest. Duminica e respinsă explicit, separat de
 * afara orelor. Contorul SQL aplică aceeași regulă atomic
 * (`claim_owner_first_contact`, migrarea 20261224220000); funcția aceasta e
 * oglinda testabilă a regulii.
 */
export function firstContactWindowDecision(at: Date): FirstContactWindowDecision {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Bucharest",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(at);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  if (get("weekday") === "Sun") return { allowed: false, reason: "outside_sunday" };
  const minutes = Number(get("hour")) * 60 + Number(get("minute"));
  if (minutes < 9 * 60 || minutes >= 19 * 60) {
    return { allowed: false, reason: "outside_window" };
  }
  return { allowed: true };
}
