// Trierea automată a cozii de moderare: completele întâi, agențiile și
// duplicatele jos, cu motivul vizibil pe card și în raportul zilnic.
// Modul pur (fără Deno/Supabase), folosit de panoul Admin, de digestul de
// moderare și de teste. Nu trimite nimic și nu schimbă starea anunțurilor:
// doar ordonează și explică. Trimiterea spre proprietari rămâne manuală,
// cu aprobarea lui Adrian.
import {
  AGENCY_BLOCK_THRESHOLD, BLOCKED_AGENCY_STATUS, OUTREACH_MIN_SCORE,
  isAgencyProspect, validOutreachMobile,
} from "./ownerOutreachEligibility.ts";

export type ModerationQueueRow = {
  id?: string;
  title?: string | null;
  source_platform?: string | null;
  zone?: string | null;
  rooms?: number | null;
  size?: number | null;
  price?: number | null;
  contact_phone?: string | null;
  phone_normalized?: string | null;
  images?: string[] | null;
  is_active?: boolean | null;
  duplicate_of?: string | null;
  dismissed_at?: string | null;
  agency_marked_at?: string | null;
  seller_type?: string | null;
  prospect_type?: string | null;
  contact_name?: string | null;
  tags?: string[] | null;
  lead_score?: number | null;
  agency_suspicion_score?: number | null;
  outreach_status?: string | null;
  lifecycle_status?: string | null;
  scraped_at?: string | null;
  created_at?: string | null;
  last_seen_at?: string | null;
};

const filled = (v: unknown) => v != null && String(v).trim() !== "";
export const hasPhone = (r: ModerationQueueRow) => filled(r.phone_normalized) || filled(r.contact_phone);

/** Câmpurile care contează pentru lucru, cu eticheta afișată când lipsesc. */
const FIELDS: Array<[keyof ModerationQueueRow, string, number]> = [
  ["phone_normalized", "telefonul", 30],
  ["price", "prețul", 20],
  ["size", "suprafața", 15],
  ["zone", "zona", 15],
  ["rooms", "camerele", 10],
  ["images", "fotografiile", 10],
];

/** Ce lipsește, în română: „telefonul, suprafața”. Telefonul se caută în ambele câmpuri. */
export function missingFields(r: ModerationQueueRow): string[] {
  return FIELDS.filter(([key]) =>
    key === "phone_normalized" ? !hasPhone(r)
    : key === "images" ? !(Array.isArray(r.images) && r.images.length)
    : !filled(r[key]),
  ).map(([, label]) => label);
}

/** Completitudinea 0–100: telefonul contează cel mai mult, apoi prețul. */
export function completenessScore(r: ModerationQueueRow): number {
  const missing = new Set(missingFields(r));
  return FIELDS.reduce((sum, [, label, w]) => sum + (missing.has(label) ? 0 : w), 0);
}

/** Complet = preț, suprafață, zonă și telefon (aceeași definiție ca digestul). */
export const isComplete = (r: ModerationQueueRow) =>
  filled(r.price) && filled(r.size) && filled(r.zone) && hasPhone(r);

/** Agenție blocată: marcaj manual, stare blocked_agency sau clasificare (prag 85). */
export const isBlockedAgency = (r: ModerationQueueRow) =>
  !!r.agency_marked_at || r.outreach_status === BLOCKED_AGENCY_STATUS || isAgencyProspect(r);

/** De contactat acum: proprietar confirmat, scor peste 60, mobil valid, activ, necontactat. */
export const isToContact = (r: ModerationQueueRow) =>
  !isBlockedAgency(r) && !r.duplicate_of && !r.dismissed_at && r.is_active !== false
  && r.seller_type === "privat" && Number(r.lead_score ?? 0) > OUTREACH_MIN_SCORE
  && !!validOutreachMobile(r.phone_normalized || r.contact_phone)
  && !r.outreach_status;

/**
 * Treapta în coadă (mai mic = mai sus):
 * 0 complet și de contactat · 1 complet de verificat · 2 aproape complet cu
 * telefon · 3 incomplet · 4 jos (agenție, duplicat, indisponibil, inactiv).
 */
export function queueTier(r: ModerationQueueRow, opts: { isDuplicateVariant?: boolean } = {}): number {
  if (isBlockedAgency(r) || r.duplicate_of || opts.isDuplicateVariant || r.dismissed_at || r.is_active === false) return 4;
  if (isComplete(r)) return isToContact(r) ? 0 : 1;
  if (hasPhone(r) && completenessScore(r) >= 70) return 2;
  return 3;
}

const collectedMs = (r: ModerationQueueRow) => {
  for (const v of [r.scraped_at, r.created_at, r.last_seen_at]) {
    const t = Date.parse(v ?? "");
    if (Number.isFinite(t)) return t;
  }
  return 0;
};

/** Ordinea cozii: treaptă, completitudine, scor de lead, prospețime. */
export function compareQueueRows(
  a: ModerationQueueRow, b: ModerationQueueRow,
  opts: { aVariant?: boolean; bVariant?: boolean } = {},
): number {
  return queueTier(a, { isDuplicateVariant: opts.aVariant }) - queueTier(b, { isDuplicateVariant: opts.bVariant })
    || completenessScore(b) - completenessScore(a)
    || Number(b.lead_score ?? 0) - Number(a.lead_score ?? 0)
    || collectedMs(b) - collectedMs(a);
}

export const sortQueueRows = <T extends ModerationQueueRow>(rows: T[]): T[] =>
  [...rows].sort((a, b) => compareQueueRows(a, b));

/** Motivul vizibil al poziției în coadă, afișat pe card. */
export function queueReason(r: ModerationQueueRow, opts: { isDuplicateVariant?: boolean } = {}): string {
  if (r.dismissed_at) return "Jos: indisponibil / renunțat";
  if (r.duplicate_of || opts.isDuplicateVariant) return "Jos: duplicat al anunțului principal";
  if (isBlockedAgency(r)) {
    const score = Number(r.agency_suspicion_score ?? 0);
    return score >= AGENCY_BLOCK_THRESHOLD
      ? `Jos: agenție blocată (scor ${score} ≥ ${AGENCY_BLOCK_THRESHOLD})`
      : "Jos: agenție blocată";
  }
  if (r.is_active === false) return "Jos: inactiv";
  const score = Math.round(Number(r.lead_score ?? 0));
  if (isComplete(r) && isToContact(r)) return `Complet · de contactat · scor ${score}`;
  if (isComplete(r)) {
    if (r.seller_type !== "privat") return "Complet · proprietar de verificat";
    // Motivul exact, fără afirmații false: scorul poate fi deja peste prag,
    // iar blocajul poate fi starea de contactare sau telefonul nemobil.
    if (score <= OUTREACH_MIN_SCORE) return `Complet · scor ${score} (trebuie peste ${OUTREACH_MIN_SCORE} pentru contactare)`;
    if (r.outreach_status) return `Complet · scor ${score} · stare contactare: ${r.outreach_status}`;
    return `Complet · scor ${score} · telefonul nu e mobil valid pentru contactare`;
  }
  const missing = missingFields(r);
  return `Incomplet (${completenessScore(r)}/100): ${missing.length > 1 ? "lipsesc" : "lipsește"} ${missing.join(", ")}`;
}

export const OLD_INCOMPLETE_DAYS = 7;

export interface DailyQueueReport {
  queueTotal: number;
  completeNew24h: number;
  toContact: number;
  /** Primele anunțuri de contactat, în ordinea cozii (titlu + zonă). */
  toContactTop: string[];
  oldIncomplete: number;
  withoutPhone: number;
  bottomAgencyOrDuplicate: number;
}

/** Raportul zilnic scurt: complete noi, de contactat, incomplete vechi. */
export function dailyQueueReport(rows: ModerationQueueRow[], now = new Date()): DailyQueueReport {
  const dayAgo = now.getTime() - 86_400_000;
  const oldBefore = now.getTime() - OLD_INCOMPLETE_DAYS * 86_400_000;
  const sorted = sortQueueRows(rows);
  const toContact = sorted.filter(isToContact);
  return {
    queueTotal: rows.length,
    completeNew24h: rows.filter((r) => isComplete(r) && queueTier(r) < 4 && collectedMs(r) >= dayAgo).length,
    toContact: toContact.length,
    toContactTop: toContact.slice(0, 5).map((r) =>
      [r.title?.trim() || "(fără titlu)", r.zone?.trim()].filter(Boolean).join(" · ")),
    oldIncomplete: rows.filter((r) => !isComplete(r) && collectedMs(r) > 0 && collectedMs(r) < oldBefore).length,
    withoutPhone: rows.filter((r) => !hasPhone(r)).length,
    bottomAgencyOrDuplicate: rows.filter((r) => queueTier(r) === 4).length,
  };
}

/** Textul raportului zilnic, gata pentru e-mailul de dimineață. */
export function dailyQueueReportText(rep: DailyQueueReport): string {
  const lines = [
    `Coadă de moderare: ${rep.queueTotal} anunțuri`,
    `Complete noi (24h): ${rep.completeNew24h}`,
    `De contactat acum: ${rep.toContact}`,
    ...rep.toContactTop.map((t) => `  • ${t}`),
    `Incomplete vechi (peste ${OLD_INCOMPLETE_DAYS} zile): ${rep.oldIncomplete}`,
    `Fără telefon: ${rep.withoutPhone}`,
    `Jos în coadă (agenții/duplicate/indisponibile): ${rep.bottomAgencyOrDuplicate}`,
    "Niciun mesaj nu pleacă spre proprietari fără aprobarea ta.",
  ];
  return lines.join("\n");
}
