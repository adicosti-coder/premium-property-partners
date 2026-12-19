// Politica unică pentru coada de verificare a anunțurilor colectate.
//
// Diagnostic 19 dec 2026: 143 de anunțuri fără telefon rămâneau
// „de_verificat” la nesfârșit, deși toate joburile rulau cu succes:
//  - clasificarea agențiilor cerea telefon, deși intrarea Ember e
//    anonimizată și nu folosește numărul;
//  - verificarea automată filtra platformele după „publi24.ro”/„olx.ro”,
//    valori care nu se potrivesc cu „Publi24”/„OLX” stocate la ingest;
//  - recuperarea telefonului marca o singură încercare în admin_notes și
//    nu mai relua niciodată anunțul, nici după erori tranzitorii
//    (pauză Firecrawl), iar fereastra de 7 zile abandona restul;
//  - ferestrele de 14 zile abandonau anunțurile înainte de limita de
//    30 de zile a primului contact.
// Regulile de mai jos țin cele trei căi aliniate. Pragul de agenție (85)
// și excluderea agențiilor nu se schimbă: scorul ≥85 marchează agenția
// prin trigger și fără telefon, iar „privat” apare abia când numărul
// există și scorul e sub prag.

/** Fereastra de clasificare, aliniată cu vârsta maximă de prim contact. */
export const CLASSIFY_WINDOW_DAYS = 30;
/** Fereastra verificării automate (telefon + scor + poze). */
export const AUTO_VERIFY_WINDOW_DAYS = 30;
/** Fereastra recuperării telefonului. */
export const PHONE_RECOVERY_WINDOW_DAYS = 30;

/**
 * Fragmente de platformă pentru verificarea automată, potrivite cu
 * valorile stocate la ingest („Publi24”, „OLX”, „Storia.ro”, …).
 * Nu adăuga sufixul „.ro”: „Publi24” și „OLX” nu îl au.
 */
export const AUTO_VERIFY_PLATFORM_PATTERNS = [
  "publi24",
  "olx",
  "storia",
  "homezz",
  "anuntul",
  "imobiliare",
] as const;

export function matchesAutoVerifyPlatform(
  sourcePlatform: string | null | undefined,
): boolean {
  const value = (sourcePlatform ?? "").toLowerCase();
  return AUTO_VERIFY_PLATFORM_PATTERNS.some((p) => value.includes(p));
}

/** Propunerea de blacklist are sens doar când există un număr de blocat. */
export function shouldCreateBlacklistApproval(input: {
  score: number;
  threshold: number;
  suspicious: boolean;
  hasPhone: boolean;
}): boolean {
  return !input.suspicious && input.hasPhone && input.score >= input.threshold;
}

/**
 * Lotul de clasificare: anunțurile cu telefon primele (contactabile),
 * apoi cele fără telefon umplu lotul, ca agențiile fără număr să iasă
 * din coadă și proprietarii să fie deja clasificați când apare numărul.
 */
export function mergeClassifyCandidates<T extends { id: string }>(
  withPhone: T[],
  withoutPhone: T[],
  limit: number,
): T[] {
  const seen = new Set<string>();
  const merged: T[] = [];
  for (const row of [...withPhone, ...withoutPhone]) {
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    merged.push(row);
    if (merged.length >= limit) break;
  }
  return merged;
}

export const PHONE_RECOVERY_MAX_ATTEMPTS = 3;
/** După o eroare tranzitorie (ex. pauză Firecrawl) reluăm repede. */
export const PHONE_RECOVERY_ERROR_RETRY_HOURS = 6;
/** După „niciun telefon găsit” reluăm rar: pagina se poate schimba. */
export const PHONE_RECOVERY_NOT_FOUND_RETRY_HOURS = 48;

export type PhoneRecoveryDecision = {
  eligible: boolean;
  attempts: number;
  reason: "never_tried" | "retry_due" | "too_soon" | "attempts_exhausted";
};

/**
 * Decide reluarea recuperării telefonului din marcajele
 * `[recover-phone AAAA-LL-ZZT HH:MM] …` din admin_notes. O singură
 * încercare eșuată nu mai condamnă anunțul definitiv.
 */
export function phoneRecoveryDecision(
  adminNotes: string | null | undefined,
  nowMs: number,
): PhoneRecoveryDecision {
  const marks = [
    ...(adminNotes ?? "").matchAll(
      /\[recover-phone (\d{4}-\d{2}-\d{2}T\d{2}:\d{2})\]([^\n]*)/g,
    ),
  ].filter((m) => !/recuperat:/i.test(m[2]));
  const attempts = marks.length;
  if (attempts === 0) return { eligible: true, attempts, reason: "never_tried" };
  if (attempts >= PHONE_RECOVERY_MAX_ATTEMPTS) {
    return { eligible: false, attempts, reason: "attempts_exhausted" };
  }
  const last = marks[marks.length - 1];
  const lastMs = Date.parse(`${last[1]}:00Z`);
  if (!Number.isFinite(lastMs)) {
    return { eligible: true, attempts, reason: "retry_due" };
  }
  const retryHours = /eroare/i.test(last[2])
    ? PHONE_RECOVERY_ERROR_RETRY_HOURS
    : PHONE_RECOVERY_NOT_FOUND_RETRY_HOURS;
  const due = nowMs - lastMs >= retryHours * 3_600_000;
  return {
    eligible: due,
    attempts,
    reason: due ? "retry_due" : "too_soon",
  };
}
