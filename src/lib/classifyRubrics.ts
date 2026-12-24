import {
  autoFirstMessageSkip,
  OUTREACH_MIN_SCORE,
  validOutreachMobile,
} from "../../supabase/functions/_shared/ownerOutreachEligibility";

/**
 * Rubricile cardului „Clasificare automată agenții” — aceeași definiție
 * pentru numărul din card și pentru lista deschisă de buton.
 *
 * 24 decembrie 2026, seara: „Necesită telefon” număra 70 de rânduri largi
 * din RPC, iar butonul deschidea lista nefiltrată de verificare (reparat în
 * PR #176). Aceeași boală la celelalte trei rubrici: „Eligibili 42” și
 * „Gata de primul mesaj 4” deschideau lista manuală Contactează (5 rânduri,
 * altă definiție), iar „De clasificat 0” deschidea Verifică nefiltrat.
 * Acum fiecare număr vine din aceeași interogare ca lista lui, iar
 * definițiile de mai jos sunt singura sursă pentru ambele.
 *
 * Filtrarea de bază (activ, neagenție, rezidențial, anunț individual,
 * preț plauzibil) o face `activeCandidates` din ownerFlowData.
 */
export interface ClassifyRubricRow {
  seller_type?: string | null;
  lead_score?: number | null;
  phone_normalized?: string | null;
  contact_phone?: string | null;
  lifecycle_status?: string | null;
  outreach_status?: string | null;
  expiry_check_status?: string | null;
  auto_blacklisted_at?: string | null;
  do_not_call?: boolean | null;
  agency_classified_at?: string | null;
  published_at?: string | null;
  created_at?: string | null;
  price?: number | null;
  size?: number | null;
  rooms?: number | null;
}

const CLOSED_LIFECYCLE = new Set(["rejected", "expired", "failed", "posted"]);

const openAndActiveOnSource = (row: ClassifyRubricRow) =>
  !CLOSED_LIFECYCLE.has(String(row.lifecycle_status ?? ""))
  && !["inactiv_sursa", "expired"].includes(String(row.expiry_check_status ?? ""))
  && !row.auto_blacklisted_at
  && !row.do_not_call;

/**
 * „Eligibili (privat, scor > 60, telefon valid)”: proprietar privat
 * confirmat, peste pragul de contact, cu mobil românesc valid, ciclu
 * deschis și încă activ la sursă. Include și proprietari deja contactați
 * sau mai vechi de limita primului mesaj — de aceea lista deschisă e de
 * consultare, fără trimitere manuală.
 */
export function isEligibleOwner(row: ClassifyRubricRow): boolean {
  return row.seller_type === "privat"
    && (row.lead_score ?? 0) > OUTREACH_MIN_SCORE
    && !!validOutreachMobile(row.phone_normalized || row.contact_phone)
    && row.outreach_status !== "blocked_agency"
    && openAndActiveOnSource(row);
}

/**
 * „Gata de primul mesaj (≤ 30 de zile, necontactați)”: exact poarta
 * primului mesaj automat — regulile din `autoFirstMessageSkip` (privat,
 * scor > 60, mobil valid, niciodată contactat după `outreach_status`,
 * fără excluderi, ciclu deschis, activ la sursă, în limita aprobată de
 * 30 de zile) plus completitudinea anunțului (preț, suprafață, camere),
 * aceeași ca `automationSkip`/`isCompleteListing` din baleierea automată.
 * Eticheta veche spunea „≤ 14 zile”, prag moștenit, contrazis de limita
 * aprobată de 30 de zile. Istoricul de contact pe număr (mesaje/conversații)
 * îl exclude separat `fetchOwnerReadyFirstMessage`, ca în lista manuală.
 */
export function isReadyFirstMessage(row: ClassifyRubricRow, now = new Date()): boolean {
  if (autoFirstMessageSkip(row, now)) return false;
  return Number(row.price ?? 0) > 0
    && Number(row.size ?? 0) > 0
    && Number(row.rooms ?? 0) > 0;
}

/**
 * „De clasificat (noi, cu telefon)”: încă neclasificat ca agenție/proprietar,
 * cu telefon prezent, intrat în ultimele 14 zile, ciclu deschis și activ
 * la sursă. Clasificarea automată rulează la 20 de minute, deci lista
 * arată ce așteaptă următoarea rulare.
 */
export function isPendingClassification(row: ClassifyRubricRow, now = new Date()): boolean {
  if (row.agency_classified_at) return false;
  if (row.seller_type === "agentie") return false;
  if (!String(row.phone_normalized || row.contact_phone || "").trim()) return false;
  if (!openAndActiveOnSource(row)) return false;
  const ref = Date.parse(String(row.created_at || ""));
  if (!Number.isFinite(ref)) return false;
  return now.getTime() - ref <= 14 * 86400000;
}
