/**
 * Garda de agenție la escaladarea vocală (decizie Adrian, 18 dec 2026):
 * Andrei sună doar după răspunsul proprietarului pe WhatsApp, niciodată o
 * agenție. Blocăm când toate anunțurile cunoscute ale numărului sunt de
 * agenție (marcate sau scor de agenție de la pragul 85) ori do_not_call și
 * numărul nu e un lead cunoscut. Proprietarul confirmat privat trece.
 */
export interface VoiceProspectLike {
  seller_type?: string | null;
  agency_suspicion_score?: number | null;
  private_confirmed_at?: string | null;
  do_not_call?: boolean | null;
}

export const VOICE_AGENCY_SCORE_THRESHOLD = 85;

export function isAgencyProspect(p: VoiceProspectLike): boolean {
  if (p.private_confirmed_at) return false;
  const seller = String(p.seller_type ?? "");
  if (seller === "privat") return false;
  if (seller === "agentie" || seller === "agency") return true;
  return Number(p.agency_suspicion_score ?? 0) >= VOICE_AGENCY_SCORE_THRESHOLD;
}

export function voiceCallBlockedReason(
  prospects: VoiceProspectLike[],
  hasLead: boolean,
): string | null {
  if (prospects.some((p) => p.do_not_call)) return "do_not_call";
  if (hasLead) return null;
  if (prospects.length > 0 && prospects.every(isAgencyProspect)) return "agency";
  return null;
}
