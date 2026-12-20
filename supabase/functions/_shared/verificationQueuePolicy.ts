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
  if (limit <= 0) return [];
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

/**
 * Anunț individual (nu pagină de categorie) pe orice portal colectat.
 * Diagnostic 19 dec 2026 seara: regexul local din lot excludea
 * imobiliare.ro și Homezz, deci 11 anunțuri imobiliare.ro fără telefon
 * nu erau încercate niciodată, deși recuperarea mergea pe alte surse.
 * Diagnostic 20 dec 2026: forma adăugată atunci pentru imobiliare.ro
 * cerea un segment „/<id>”, dar URL-urile reale sunt
 * „/oferta/<slug>-<id>” (396 din 559 în bază, toate cele 11 fără
 * telefon) — filtrul le scotea înainte de rang și de rezerva pe
 * portal, deci rezerva nu avea ce selecta. Garda trebuie să folosească
 * formele reale de URL, nu inventate; paginile de categorie
 * („/vanzare-apartamente/…/locuinte-noi”) rămân afară.
 */
const INDIVIDUAL_LISTING_URL =
  /olx\.ro\/d\/oferta\/|storia\.ro\/ro\/oferta\/|publi24\.ro\/anunturi\/.+\/anunt\/|anuntul\.ro\/anunt|imobiliare\.ro\/oferta\/[^/?#]+-\d{6,}(?:[/?#]|$)|homezz\.ro\/.+\d{4,}|bursaimobiliara\.ro\/.+\d{5,}/i;

export function isIndividualListingUrl(
  sourceUrl: string | null | undefined,
): boolean {
  return !!sourceUrl && INDIVIDUAL_LISTING_URL.test(sourceUrl);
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
  // Ambele căi de recuperare contează ca încercare: lotul automat
  // ([recover-phone …]) și forțarea cu reluări ([fetch-phone …]).
  // Altfel comutarea lotului pe calea puternică ar reseta plafonul.
  // Marcajele identice (același minut, același text) sunt o singură
  // încercare scrisă de două ori — cele 11 imobiliare.ro aveau nota
  // duplicată din 13 dec și ar fi epuizat plafonul după o singură
  // încercare reală în plus.
  const seenMarks = new Set<string>();
  const marks = [
    ...(adminNotes ?? "").matchAll(
      /\[(?:recover|fetch)-phone (\d{4}-\d{2}-\d{2}T\d{2}:\d{2})\]([^\n]*)/g,
    ),
  ].filter((m) => {
    if (/recuperat:/i.test(m[2])) return false;
    const key = `${m[1]}${m[2]}`;
    if (seenMarks.has(key)) return false;
    seenMarks.add(key);
    return true;
  });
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
  const retryHours = /eroare|ultima eroare/i.test(last[2])
    ? PHONE_RECOVERY_ERROR_RETRY_HOURS
    : PHONE_RECOVERY_NOT_FOUND_RETRY_HOURS;
  const due = nowMs - lastMs >= retryHours * 3_600_000;
  return {
    eligible: due,
    attempts,
    reason: due ? "retry_due" : "too_soon",
  };
}

/** Pragul de agenție al lui Adrian (19 dec 2026: sub 85 nu se blochează). */
export const AGENCY_SCORE_THRESHOLD = 85;

/**
 * Agenție deja cunoscută: recuperarea telefonului și verificarea automată
 * nu își mai consumă lotul pe ea. Excluderea agențiilor nu se slăbește —
 * dimpotrivă, numărul unei agenții cunoscute nu mai e căutat deloc.
 */
export function isKnownAgency(input: {
  seller_type?: string | null;
  agency_suspicion_score?: number | null;
}): boolean {
  return (
    input.seller_type === "agentie" ||
    (input.agency_suspicion_score ?? -1) >= AGENCY_SCORE_THRESHOLD
  );
}

/**
 * Lotul de clasificare cu rezervă pentru anunțurile fără telefon: cel
 * puțin o treime din lot le revine când există, ca un val de anunțuri cu
 * telefon să nu le înfometeze din nou (blocajul celor 143, 19 dec 2026).
 * Restul lotului: cu telefon primele, apoi fără telefon, fără duplicate.
 */
export function mergeClassifyCandidatesWithReserve<T extends { id: string }>(
  withPhone: T[],
  withoutPhone: T[],
  limit: number,
): T[] {
  if (limit <= 0) return [];
  const reserve = Math.min(
    withoutPhone.length,
    Math.max(Math.ceil(limit / 3), limit - withPhone.length),
  );
  const head = mergeClassifyCandidates(
    withPhone,
    withoutPhone.slice(reserve),
    limit - reserve,
  );
  const seen = new Set(head.map((r) => r.id));
  const merged = [...head];
  for (const row of withoutPhone.slice(0, reserve)) {
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    merged.push(row);
  }
  // Rezerva poate lăsa locuri libere dacă erau duplicate: umplem din rest.
  for (const row of [...withPhone, ...withoutPhone]) {
    if (merged.length >= limit) break;
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    merged.push(row);
  }
  return merged.slice(0, limit);
}

export type PhoneRecoveryCandidate = {
  id: string;
  admin_notes?: string | null;
  seller_type?: string | null;
  agency_suspicion_score?: number | null;
  price?: number | null;
  size?: number | null;
  rooms?: number | string | null;
  lead_score?: number | null;
  created_at?: string | null;
  source_platform?: string | null;
  source_url?: string | null;
};

/**
 * Cheia de portal pentru rezerva de lot, din valoarea stocată la ingest
 * („Publi24”, „imobiliare.ro”, …) sau, la lipsa ei, din gazda URL-ului.
 */
export function phoneRecoveryPortalKey(
  row: Pick<PhoneRecoveryCandidate, "source_platform" | "source_url">,
): string {
  const platform = (row.source_platform ?? "").toLowerCase();
  for (const pattern of AUTO_VERIFY_PLATFORM_PATTERNS) {
    if (platform.includes(pattern)) return pattern;
  }
  const host = (row.source_url ?? "")
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .split("/")[0];
  for (const pattern of AUTO_VERIFY_PLATFORM_PATTERNS) {
    if (host.includes(pattern)) return pattern;
  }
  return host || "necunoscut";
}

/**
 * Neclasificat, dar aproape de fereastra de 30 de zile: clasificarea a
 * avut timp să îl proceseze, deci recuperarea nu îl mai amână.
 */
export const PHONE_RECOVERY_UNCLASSIFIED_URGENT_DAYS = 25;

/**
 * Ordinea recuperării telefonului (lot mic, scump per apel).
 *
 * Diagnostic 19 dec 2026 seara: prima rulare pe calea puternică a
 * recuperat 8 din 8 telefoane, dar 6 erau agenții — lotul fusese umplut
 * de anunțuri complete încă neclasificate de pe un singur portal
 * (Publi24), iar cele 11 imobiliare.ro fără telefon nu intraseră deloc.
 * De aceea:
 *  - clasificare înaintea recuperării: anunțurile clasificate sub pragul
 *    de 85 trec primele; cele neclasificate doar umplu locurile rămase
 *    (clasificarea rulează la 20 de minute, recuperarea la 2 ore), cu
 *    excepția celor aproape de fereastra de 30 de zile, care nu mai
 *    așteaptă;
 *  - rezervă de lot pe portal: cel mai bun candidat al fiecărui portal
 *    primește un loc, până la jumătate din lot, ca un portal dominant
 *    să nu înfometeze restul; portalurile al căror cel mai bun candidat
 *    e deja clasificat sub 85 își păstrează locul chiar peste jumătate
 *    (20 dec 2026: cu 6 portaluri și plafon 4 din 8, portalul cu cel
 *    mai bun candidat incomplet — imobiliare.ro, fără preț/suprafață —
 *    ieșea sistematic din rezervă, deși clasificat);
 *  - agențiile cunoscute ies complet, ca înainte — excluderea nu se
 *    slăbește, numărul unei agenții cunoscute nu e căutat deloc.
 * În interiorul unui grup: complete (preț + suprafață + camere —
 * singurele contactabile după recuperare) întâi, scor de lead mai mare,
 * cele mai vechi întâi la egalitate, ca restanța să se golească.
 */
export function rankPhoneRecoveryCandidates<T extends PhoneRecoveryCandidate>(
  rows: T[],
  limit: number,
  nowMs: number,
): T[] {
  if (limit <= 0) return [];
  const complete = (r: T) =>
    r.price != null && r.size != null && r.rooms != null && r.rooms !== "";
  const group = (r: T): number => {
    if (r.agency_suspicion_score != null) return 0;
    const createdMs = Date.parse(r.created_at ?? "");
    const urgent =
      Number.isFinite(createdMs) &&
      nowMs - createdMs >=
        PHONE_RECOVERY_UNCLASSIFIED_URGENT_DAYS * 86_400_000;
    return urgent ? 1 : 2;
  };
  const ranked = rows
    .filter(
      (r) =>
        !isKnownAgency(r) && phoneRecoveryDecision(r.admin_notes, nowMs).eligible,
    )
    .sort((a, b) => {
      const byGroup = group(a) - group(b);
      if (byGroup) return byGroup;
      const byComplete = Number(complete(b)) - Number(complete(a));
      if (byComplete) return byComplete;
      const byLead = (b.lead_score ?? -1) - (a.lead_score ?? -1);
      if (byLead) return byLead;
      return String(a.created_at ?? "").localeCompare(String(b.created_at ?? ""));
    });
  // Rezerva pe portal: un loc pentru cel mai bun candidat al fiecărui
  // portal, cel mult jumătate din lot — dar fiecare portal cu cel mai
  // bun candidat clasificat sub prag își păstrează locul peste plafon,
  // altfel portalul incomplet e înfometat sistematic de cele complete.
  // Restul locurilor merg pe rang.
  const bestByPortal = new Map<string, T>();
  for (const row of ranked) {
    const portal = phoneRecoveryPortalKey(row);
    if (!bestByPortal.has(portal)) bestByPortal.set(portal, row);
  }
  const classifiedPortals = [...bestByPortal.values()].filter(
    (r) => r.agency_suspicion_score != null,
  ).length;
  const reserveCap = Math.min(
    limit,
    Math.max(Math.ceil(limit / 2), classifiedPortals),
  );
  const selected: T[] = [];
  const selectedIds = new Set<string>();
  const reservedPortals = new Set<string>();
  for (const row of ranked) {
    if (selected.length >= reserveCap) break;
    const portal = phoneRecoveryPortalKey(row);
    if (reservedPortals.has(portal)) continue;
    reservedPortals.add(portal);
    selected.push(row);
    selectedIds.add(row.id);
  }
  for (const row of ranked) {
    if (selected.length >= limit) break;
    if (selectedIds.has(row.id)) continue;
    selected.push(row);
    selectedIds.add(row.id);
  }
  const rankIndex = new Map(ranked.map((r, i) => [r.id, i]));
  return selected.sort(
    (a, b) => (rankIndex.get(a.id) ?? 0) - (rankIndex.get(b.id) ?? 0),
  );
}

export type AutoVerifyCandidate = {
  id: string;
  seller_type?: string | null;
  agency_suspicion_score?: number | null;
  contact_phone?: string | null;
  phone_normalized?: string | null;
  ai_scored_at?: string | null;
  lead_score?: number | null;
  quality_score?: number | null;
  auto_verify_attempts?: number | null;
  created_at?: string | null;
};

/** Plafonul de încercări al verificării automate per anunț. */
export const AUTO_VERIFY_MAX_ATTEMPTS = 4;
/** Pragul de contactare al lui Adrian: scor de lead strict peste 60. */
export const OWNER_CONTACT_SCORE_THRESHOLD = 60;
/**
 * Momentul de la care scorurile folosesc criteriile rebalansate la
 * sumă 100 (PR #122, live 20 dec 2026 ~09:54 EET). Scorurile de
 * dinainte au fost date pe criteriile cu plafon 75, pe care un
 * proprietar verificat cu telefon se oprea la exact 60 fără urgență.
 */
export const RESCORE_SCORED_BEFORE = "2026-12-20T07:55:00Z";

const hasPhone = (r: AutoVerifyCandidate) =>
  !!(r.phone_normalized || r.contact_phone);

/**
 * Proprietar verificat, cu telefon, blocat sub pragul de contactare
 * de un scor vechi (criteriile cu plafon 75): se rescorează o singură
 * dată pe criteriile noi. După rescorare `ai_scored_at` e proaspăt,
 * deci nu intră în buclă nici dacă scorul rămâne ≤60. Pragurile lui
 * Adrian nu se schimbă: contactare >60, agenție 85 (agențiile
 * cunoscute ies oricum din lot).
 */
export function needsOwnerRescore(r: AutoVerifyCandidate): boolean {
  if (r.seller_type !== "privat" || !hasPhone(r) || !r.ai_scored_at) {
    return false;
  }
  if ((r.lead_score ?? 0) > OWNER_CONTACT_SCORE_THRESHOLD) return false;
  const scoredMs = Date.parse(r.ai_scored_at);
  return (
    Number.isFinite(scoredMs) &&
    scoredMs < Date.parse(RESCORE_SCORED_BEFORE)
  );
}

/** Scorul AI lipsește sau e vechiul scor sub prag, de rescorat. */
export function needsAiScore(r: AutoVerifyCandidate): boolean {
  return !r.ai_scored_at || needsOwnerRescore(r);
}

/**
 * Lotul verificării automate, rangat pe nevoie.
 *
 * Diagnostic 19 dec 2026 seara: 33 de anunțuri active nescorate
 * (`ai_scored_at` null, scor vechi moștenit), deși cronul orar rula cu
 * lot 6 — în ziua aceea doar 6 anunțuri atinse și 7 scorate. Cauzele:
 * citirea era limitată la cele mai vechi 60 de rânduri (19 nescorate
 * rămâneau dincolo de fereastra citită), „pending” amesteca lipsa
 * telefonului cu lipsa scorului, iar pasul scump de căutare a
 * telefonului rula înaintea scorului Ember (ieftin, secunde) și
 * consuma bugetul de 110 s al rulării, arzând încercarea fără scor.
 * De aceea:
 *  - nescoratele primele (proprietarii `privat` cu telefon întâi —
 *    ei sunt cei blocați sub pragul de contactare fără un scor
 *    proaspăt — apoi clasificații sub 85, apoi restul);
 *  - rescorarea proprietarilor cu scor vechi ≤60 imediat după
 *    nescoratul proprietar (20 dec 2026: 23 de proprietari cu telefon
 *    la ≤60 pe criteriile vechi, 8 cu încercările de verificare deja
 *    epuizate — plafonul de încercări nu îi mai poate bloca, altfel
 *    rescorarea decisă nu ar ajunge niciodată la ei; plafonul rămâne
 *    pentru restul nevoilor, ca un anunț lent să nu fie reluat la
 *    nesfârșit);
 *  - apoi cele cărora le lipsește doar telefonul, apoi doar pozele;
 *  - agențiile cunoscute ies complet, ca înainte; pragurile lui
 *    Adrian (scor >60 la contactare, agenție 85) nu se schimbă.
 * În interiorul unui grup: cele mai vechi întâi, ca restanța să se
 * golească înainte de fereastra de 30 de zile.
 */
export function rankAutoVerifyCandidates<T extends AutoVerifyCandidate>(
  rows: T[],
  limit: number,
): T[] {
  if (limit <= 0) return [];
  const group = (r: T): number => {
    if (!r.ai_scored_at) {
      if (r.seller_type === "privat" && hasPhone(r)) return 0;
      if (r.agency_suspicion_score != null) return 2;
      return 3;
    }
    if (needsOwnerRescore(r)) return 1;
    if (!hasPhone(r)) return 4;
    return 5;
  };
  return rows
    .filter(
      (r) =>
        !isKnownAgency(r) &&
        (needsAiScore(r) || !hasPhone(r) || r.quality_score === null) &&
        ((r.auto_verify_attempts ?? 0) < AUTO_VERIFY_MAX_ATTEMPTS ||
          needsOwnerRescore(r)),
    )
    .sort((a, b) => {
      const byGroup = group(a) - group(b);
      if (byGroup) return byGroup;
      return String(a.created_at ?? "").localeCompare(String(b.created_at ?? ""));
    })
    .slice(0, limit);
}
