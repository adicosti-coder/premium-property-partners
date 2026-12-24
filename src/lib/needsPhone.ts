import { AUTO_OUTREACH_MAX_AGE_DAYS, validOutreachMobile } from "../../supabase/functions/_shared/ownerOutreachEligibility";

export interface NeedsPhoneCandidate {
  phone_normalized?: string | null;
  contact_phone?: string | null;
  lifecycle_status?: string | null;
  outreach_status?: string | null;
  expiry_check_status?: string | null;
  auto_blacklisted_at?: string | null;
  published_at?: string | null;
  created_at?: string | null;
}

const CLOSED_LIFECYCLE = new Set(["rejected", "expired", "failed", "posted"]);

/**
 * „Necesită telefon pentru contactare” — aceeași definiție pentru numărul
 * din card și pentru lista deschisă de buton (24 decembrie 2026: cardul
 * număra 70 de rânduri deschise fără telefon normalizat, inclusiv inactive,
 * agenții și anunțuri vechi, iar butonul deschidea lista nefiltrată de
 * verificare, cu 14 rânduri, multe cu telefon).
 *
 * Aici rămân doar anunțurile acționabile: fără mobil românesc valid, ciclu
 * de viață deschis, neblocate ca agenție, încă active la sursă și în limita
 * de vechime aprobată pentru primul contact (30 de zile). Filtrarea de bază
 * (activ, neagenție, rezidențial, anunț individual) o face activeCandidates.
 */
export function needsPhoneForContact(row: NeedsPhoneCandidate, now = new Date()): boolean {
  if (validOutreachMobile(row.phone_normalized || row.contact_phone)) return false;
  if (CLOSED_LIFECYCLE.has(String(row.lifecycle_status ?? ""))) return false;
  if (row.outreach_status === "blocked_agency") return false;
  if (row.auto_blacklisted_at) return false;
  if (["inactiv_sursa", "expired"].includes(String(row.expiry_check_status ?? ""))) return false;
  const ref = Date.parse(String(row.published_at || row.created_at || ""));
  if (!Number.isFinite(ref)) return false;
  return now.getTime() - ref <= AUTO_OUTREACH_MAX_AGE_DAYS * 86400000;
}
