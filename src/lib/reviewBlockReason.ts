/**
 * Definiția unică a blocării în lista „Proprietari de verificat”.
 *
 * Un anunț de verificat nu e o decizie reală de confirmare dacă numărul lui
 * e deja cunoscut ca agenție, e do-not-call, a fost deja contactat vreodată
 * (regula „o dată per proprietar, vreodată”) sau ciclul lui e închis
 * (publicat/convertit/expirat/respins). Astfel de anunțuri rămân în listă —
 * numărul din antet rămâne egal cu lista deschisă — dar cu motivul blocării
 * afișat și confirmarea dezactivată, ca lista să arate doar decizii reale.
 *
 * Fără număr nu există blocare pe număr: anunțul rămâne decizie reală (ruta
 * „Necesită telefon”). Scorul sub pragul de contact nu e blocare de
 * confirmare. `blocked_agency` pe propriul rând nu inventează o blocare —
 * dovada de agenție vine din lista de agenții sau din alt anunț pe același
 * număr.
 */
export type ReviewBlockCode = "agency_phone" | "do_not_call" | "already_contacted" | "closed_cycle";

export interface ReviewBlock {
  code: ReviewBlockCode;
  label: string;
}

export interface ReviewBlockEvidence {
  /** Numărul normalizat al anunțului; null = fără număr, fără blocare pe număr. */
  phone: string | null;
  /** Numărul e în lista de agenții sau alt anunț pe același număr e agenție. */
  agencyPhone?: boolean;
  /** Do-not-call pe anunț sau pe alt anunț cu același număr. */
  doNotCall?: boolean;
  /** Istoric de contact pe anunț/număr sau stare de contactare pe anunț. */
  alreadyContacted?: boolean;
  /** Ciclu închis: publicat, convertit, expirat sau respins. */
  closedCycle?: boolean;
}

const LABELS: Record<ReviewBlockCode, string> = {
  agency_phone: "Blocat: numărul e deja agenție — confirmarea nu îl face proprietar",
  do_not_call: "Blocat: număr do-not-call — nu se contactează",
  already_contacted: "Blocat: proprietarul a fost deja contactat — o dată per proprietar, vreodată",
  closed_cycle: "Blocat: ciclu închis (publicat/convertit/expirat/respins)",
};

/** Prioritate: agenție > do-not-call > deja contactat > ciclu închis. */
export function reviewBlockReason(evidence: ReviewBlockEvidence): ReviewBlock | null {
  if (evidence.phone && evidence.agencyPhone) return { code: "agency_phone", label: LABELS.agency_phone };
  if (evidence.phone && evidence.doNotCall) return { code: "do_not_call", label: LABELS.do_not_call };
  if (evidence.phone && evidence.alreadyContacted) return { code: "already_contacted", label: LABELS.already_contacted };
  if (evidence.closedCycle) return { code: "closed_cycle", label: LABELS.closed_cycle };
  return null;
}

/** Stări de contactare pe anunț care dovedesc un contact deja făcut. */
export const CONTACTED_OUTREACH_STATUSES = new Set([
  "sent",
  "whatsapp_sent",
  "whatsapp_delivered",
  "replied",
  "interested",
  "unsubscribed",
]);

/** Stări de ciclu închis pe anunț. */
export const CLOSED_LIFECYCLE_STATUSES = new Set(["posted", "converted", "expired", "rejected"]);

export function isClosedCycle(row: { lifecycle_status?: string | null; published_at?: string | null }): boolean {
  // `published_at` pe prospect_listings e data postării pe portal, extrasă
  // la colectare — nu publicarea noastră. Un anunț de verificat cu dată de
  // portal rămâne decizie reală; ciclul închis vine doar din lifecycle.
  return CLOSED_LIFECYCLE_STATUSES.has(row.lifecycle_status ?? "");
}

/** Deciziile reale primele, blocatele la urmă; ordinea din grup se păstrează. */
export function sortReviewRows<T extends { review_block_code?: ReviewBlockCode | null }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => Number(!!a.review_block_code) - Number(!!b.review_block_code));
}
