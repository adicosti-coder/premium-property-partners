// Politica pură a notificării WhatsApp post-apel prin Make.
//
// Scenariile Make sunt oprite din octombrie 2026 și reactivarea lor e
// decizia lui Adrian („Fac mai tarziu"). Până atunci notificarea nu poate
// ajunge pe WhatsApp: evenimentul trece prin relay-ul Make cu circuit
// breaker și DLQ (nu se pierde tăcut), iar sumarul ajunge pe email.
// Comutatorul din Admin e etichetat cinstit ca inactiv până la reactivare.

export const POST_CALL_WHATSAPP_LABEL =
  "WhatsApp cu rezumat scurt — inactiv până la reactivarea scenariilor Make";

export const POST_CALL_WHATSAPP_HINT =
  "Scenariile Make sunt oprite din octombrie 2026, deci rezumatul nu ajunge acum pe WhatsApp. " +
  "Vine pe email, iar evenimentul se păstrează în coada Make, fără pierdere. " +
  "Comutatorul rămâne preferința pentru reactivare.";

export type PostCallWhatsAppDecision =
  | { send: true; reason: "enabled" }
  | { send: false; reason: "disabled" | "not_explicitly_enabled" };

/**
 * Trimite doar la comutator pornit explicit. Înainte, condiția era
 * `!== false`, deci și setările lipsă trimiteau spre webhook-ul mort,
 * direct, ocolind circuit breaker-ul și DLQ-ul din makeRelay.
 */
export function postCallWhatsAppDecision(
  notifyWhatsappEnabled: boolean | null | undefined,
): PostCallWhatsAppDecision {
  if (notifyWhatsappEnabled === true) return { send: true, reason: "enabled" };
  if (notifyWhatsappEnabled === false) return { send: false, reason: "disabled" };
  return { send: false, reason: "not_explicitly_enabled" };
}
